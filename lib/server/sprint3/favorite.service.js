import {
  Sprint3ServiceError,
  SPRINT3_ERROR,
  assertSprint3NoError,
} from "../sprint3/errors.js";
import {
  isPlainObject,
  requiredEnum,
  requiredUuid,
} from "../catalog/validation.js";

function requireBodyObject(body) {
  if (!isPlainObject(body)) {
    throw new Sprint3ServiceError("Body request harus berupa object", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return body;
}

function mapFavoriteTargets(favorite, restaurants, products) {
  const restaurantAvailable = favorite.restaurant_id
    ? restaurants.get(favorite.restaurant_id) ?? null
    : null;
  const productAvailable = favorite.product_id
    ? products.get(favorite.product_id) ?? null
    : null;

  if (favorite.restaurant_id) {
    return {
      id: favorite.id,
      type: "restaurant",
      createdAt: favorite.created_at ?? null,
      isAvailable: Boolean(restaurantAvailable),
      unavailableReason: restaurantAvailable
        ? null
        : "RESTAURANT_UNAVAILABLE",
      restaurantId: favorite.restaurant_id,
      productId: null,
      restaurantName:
        restaurantAvailable?.name ?? favorite.restaurant_name,
      productName: null,
      restaurantSlug: restaurantAvailable?.slug ?? null,
    };
  }

  const productRestaurant = productAvailable
    ? restaurants.get(productAvailable.restaurant_id) ?? null
    : null;

  let reason = null;

  if (!productAvailable) {
    reason = "PRODUCT_UNAVAILABLE";
  } else if (!productRestaurant) {
    reason = "RESTAURANT_UNAVAILABLE";
  }

  return {
    id: favorite.id,
    type: "product",
    createdAt: favorite.created_at ?? null,
    isAvailable: Boolean(productAvailable && productRestaurant),
    unavailableReason: reason,
    restaurantId: productAvailable?.restaurant_id ?? null,
    productId: favorite.product_id,
    restaurantName:
      productRestaurant?.name ??
      productAvailable?.restaurants?.name ??
      favorite.restaurant_name,
    productName: productAvailable?.name ?? favorite.product_name,
    restaurantSlug:
      productRestaurant?.slug ??
      productAvailable?.restaurants?.slug ??
      null,
  };
}

async function fetchActiveRestaurants(supabaseClient, ids) {
  const uniqueIds = [...new Set(ids.filter(Boolean))];

  if (uniqueIds.length === 0) {
    return new Map();
  }

  const { data, error } = await supabaseClient
    .from("restaurants")
    .select("id,slug,name,is_active")
    .in("id", uniqueIds)
    .eq("is_active", true);

  assertSprint3NoError(error, {
    message: "Gagal membaca data restoran favorit",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return new Map((data ?? []).map((row) => [row.id, row]));
}

async function fetchActiveProducts(supabaseClient, ids) {
  const uniqueIds = [...new Set(ids.filter(Boolean))];

  if (uniqueIds.length === 0) {
    return new Map();
  }

  const { data, error } = await supabaseClient
    .from("products")
    .select("id,restaurant_id,name,is_active")
    .in("id", uniqueIds)
    .eq("is_active", true);

  assertSprint3NoError(error, {
    message: "Gagal membaca data produk favorit",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return new Map((data ?? []).map((row) => [row.id, row]));
}

async function loadTarget(supabaseClient, type, targetId) {
  if (type === "restaurant") {
    const { data, error } = await supabaseClient
      .from("restaurants")
      .select("id,slug,name,is_active")
      .eq("id", targetId)
      .eq("is_active", true)
      .maybeSingle();

    assertSprint3NoError(error, {
      message: "Gagal membaca restoran",
      code: SPRINT3_ERROR.FETCH_FAILED,
    });

    if (!data) {
      throw new Sprint3ServiceError("Restoran tidak ditemukan", {
        code: SPRINT3_ERROR.TARGET_NOT_FOUND,
        status: 404,
      });
    }

    return {
      restaurantId: data.id,
      productId: null,
      restaurantName: data.name,
      productName: null,
    };
  }

  const { data: product, error: productError } = await supabaseClient
    .from("products")
    .select("id,restaurant_id,name,is_active")
    .eq("id", targetId)
    .eq("is_active", true)
    .maybeSingle();

  assertSprint3NoError(productError, {
    message: "Gagal membaca produk",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  if (!product) {
    throw new Sprint3ServiceError("Produk tidak ditemukan", {
      code: SPRINT3_ERROR.TARGET_NOT_FOUND,
      status: 404,
    });
  }

  const { data: restaurant, error: restaurantError } = await supabaseClient
    .from("restaurants")
    .select("id,slug,name,is_active")
    .eq("id", product.restaurant_id)
    .eq("is_active", true)
    .maybeSingle();

  assertSprint3NoError(restaurantError, {
    message: "Gagal membaca restoran produk",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  if (!restaurant) {
    throw new Sprint3ServiceError("Restoran produk tidak ditemukan", {
      code: SPRINT3_ERROR.TARGET_NOT_FOUND,
      status: 404,
    });
  }

  return {
    restaurantId: null,
    productId: product.id,
    restaurantName: restaurant.name,
    productName: product.name,
  };
}

export async function listFavorites({ supabaseClient, userId }) {
  const { data, error } = await supabaseClient
    .from("user_favorites")
    .select(
      "id,user_id,restaurant_id,product_id,restaurant_name,product_name,created_at"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  assertSprint3NoError(error, {
    message: "Gagal membaca daftar favorit",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  const rows = data ?? [];
  const restaurantIds = rows.map((row) => row.restaurant_id);
  const products = await fetchActiveProducts(
    supabaseClient,
    rows.map((row) => row.product_id)
  );

  for (const product of products.values()) {
    restaurantIds.push(product.restaurant_id);
  }

  const activeRestaurants = await fetchActiveRestaurants(
    supabaseClient,
    restaurantIds
  );

  return rows.map((row) =>
    mapFavoriteTargets(row, activeRestaurants, products)
  );
}

export async function addFavorite({ supabaseClient, userId, body }) {
  const payload = requireBodyObject(body);
  const type = requiredEnum(payload.type, "type", [
    "restaurant",
    "product",
  ]);

  const targetId = requiredUuid(
    type === "restaurant" ? payload.restaurantId : payload.productId,
    type === "restaurant" ? "restaurantId" : "productId"
  );

  const target = await loadTarget(supabaseClient, type, targetId);
  const existingQuery = supabaseClient
    .from("user_favorites")
    .select(
      "id,user_id,restaurant_id,product_id,restaurant_name,product_name,created_at"
    )
    .eq("user_id", userId);

  const { data: existing, error: existingError } =
    type === "restaurant"
      ? await existingQuery.eq("restaurant_id", targetId).maybeSingle()
      : await existingQuery.eq("product_id", targetId).maybeSingle();

  assertSprint3NoError(existingError, {
    message: "Gagal memeriksa favorit",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  if (existing) {
    const restaurants = await fetchActiveRestaurants(supabaseClient, [
      existing.restaurant_id,
    ]);
    const products = await fetchActiveProducts(supabaseClient, [
      existing.product_id,
    ]);
    const productRestaurantIds = [...products.values()].map(
      (product) => product.restaurant_id
    );
    const productRestaurants = await fetchActiveRestaurants(
      supabaseClient,
      productRestaurantIds
    );

    return mapFavoriteTargets(
      existing,
      new Map([...restaurants, ...productRestaurants]),
      products
    );
  }

  const { data, error } = await supabaseClient
    .from("user_favorites")
    .insert({
      user_id: userId,
      restaurant_id: target.restaurantId,
      product_id: target.productId,
      restaurant_name: target.restaurantName,
      product_name: target.productName,
    })
    .select(
      "id,user_id,restaurant_id,product_id,restaurant_name,product_name,created_at"
    )
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal menambahkan favorit",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  const restaurants = await fetchActiveRestaurants(supabaseClient, [
    target.restaurantId,
  ]);
  const products = await fetchActiveProducts(supabaseClient, [
    target.productId,
  ]);
  const productRestaurants = await fetchActiveRestaurants(
    supabaseClient,
    [...products.values()].map((product) => product.restaurant_id)
  );

  return mapFavoriteTargets(
    data,
    new Map([...restaurants, ...productRestaurants]),
    products
  );
}

export async function deleteFavorite({
  supabaseClient,
  userId,
  favoriteId,
}) {
  const { data, error } = await supabaseClient
    .from("user_favorites")
    .delete()
    .eq("id", requiredUuid(favoriteId, "id"))
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal menghapus favorit",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  if (!data) {
    throw new Sprint3ServiceError("Favorit tidak ditemukan", {
      code: SPRINT3_ERROR.FAVORITE_NOT_FOUND,
      status: 404,
    });
  }

  return { deletedId: data.id };
}
