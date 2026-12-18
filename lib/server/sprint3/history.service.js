import {
  Sprint3ServiceError,
  SPRINT3_ERROR,
  assertSprint3NoError,
} from "../sprint3/errors.js";
import {
  isPlainObject,
  requiredEnum,
  requiredString,
  requiredUuid,
} from "../catalog/validation.js";

const HISTORY_TYPES = [
  "search",
  "restaurant_view",
  "product_view",
  "comparison",
];

function requireBodyObject(body) {
  if (!isPlainObject(body)) {
    throw new Sprint3ServiceError("Body request harus berupa object", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return body;
}

function mapHistoryRow(row) {
  return {
    id: row.id,
    activityType: row.activity_type,
    queryText: row.query_text ?? null,
    restaurantId: row.restaurant_id ?? null,
    productId: row.product_id ?? null,
    restaurantName: row.restaurant_name ?? null,
    productName: row.product_name ?? null,
    createdAt: row.created_at ?? null,
  };
}

export async function recordActivity({ supabaseClient, userId, body }) {
  const payload = requireBodyObject(body);
  const activityType = requiredEnum(
    payload.activityType,
    "activityType",
    HISTORY_TYPES
  );

  const record = {
    user_id: userId,
    activity_type: activityType,
    query_text: null,
    restaurant_id: null,
    product_id: null,
    restaurant_name: null,
    product_name: null,
  };

  if (activityType === "search") {
    record.query_text = requiredString(payload.query, "query", {
      maxLength: 200,
    });
  }

  if (activityType === "restaurant_view") {
    const restaurantId = requiredUuid(
      payload.restaurantId,
      "restaurantId"
    );

    const { data, error } = await supabaseClient
      .from("restaurants")
      .select("id,name,is_active")
      .eq("id", restaurantId)
      .eq("is_active", true)
      .maybeSingle();

    assertSprint3NoError(error, {
      message: "Gagal membaca restoran untuk riwayat",
      code: SPRINT3_ERROR.FETCH_FAILED,
    });

    if (!data) {
      throw new Sprint3ServiceError("Restoran tidak ditemukan", {
        code: SPRINT3_ERROR.TARGET_NOT_FOUND,
        status: 404,
      });
    }

    record.restaurant_id = data.id;
    record.restaurant_name = data.name;
  }

  if (activityType === "product_view" || activityType === "comparison") {
    const productId = requiredUuid(payload.productId, "productId");

    const { data: product, error: productError } = await supabaseClient
      .from("products")
      .select("id,restaurant_id,name,is_active")
      .eq("id", productId)
      .eq("is_active", true)
      .maybeSingle();

    assertSprint3NoError(productError, {
      message: "Gagal membaca produk untuk riwayat",
      code: SPRINT3_ERROR.FETCH_FAILED,
    });

    if (!product) {
      throw new Sprint3ServiceError("Produk tidak ditemukan", {
        code: SPRINT3_ERROR.TARGET_NOT_FOUND,
        status: 404,
      });
    }

    const { data: restaurant, error: restaurantError } =
      await supabaseClient
        .from("restaurants")
        .select("id,name,is_active")
        .eq("id", product.restaurant_id)
        .eq("is_active", true)
        .maybeSingle();

    assertSprint3NoError(restaurantError, {
      message: "Gagal membaca restoran produk untuk riwayat",
      code: SPRINT3_ERROR.FETCH_FAILED,
    });

    if (!restaurant) {
      throw new Sprint3ServiceError("Restoran produk tidak ditemukan", {
        code: SPRINT3_ERROR.TARGET_NOT_FOUND,
        status: 404,
      });
    }

    record.product_id = product.id;
    record.product_name = product.name;
    record.restaurant_id = restaurant.id;
    record.restaurant_name = restaurant.name;
  }

  const { data, error } = await supabaseClient
    .from("user_activity_history")
    .insert(record)
    .select(
      "id,activity_type,query_text,restaurant_id,product_id,restaurant_name,product_name,created_at"
    )
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal menyimpan riwayat aktivitas",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  return mapHistoryRow(data);
}

export async function listActivityHistory({
  supabaseClient,
  userId,
  page,
  pageSize,
  from,
  to,
  activityType,
}) {
  let query = supabaseClient
    .from("user_activity_history")
    .select(
      "id,activity_type,query_text,restaurant_id,product_id,restaurant_name,product_name,created_at",
      { count: "exact" }
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (activityType) {
    query = query.eq("activity_type", activityType);
  }

  const { data, error, count } = await query.range(from, to);

  assertSprint3NoError(error, {
    message: "Gagal membaca riwayat aktivitas",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return {
    items: (data ?? []).map(mapHistoryRow),
    pagination: {
      page,
      pageSize,
      total: count ?? 0,
    },
  };
}
