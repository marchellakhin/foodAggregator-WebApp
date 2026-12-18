import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";
import { summarizeOfferAvailability } from "./availability.js";
import {
  buildProductPlatformSummary,
  mapCategoryRow,
  mapOfferRow,
  mapProductRow,
  mapRestaurantRow,
  mapVariantGroup,
} from "./mappers.js";
import { resolvePlatform } from "./platforms.js";
import { isUuid, sanitizeSearchTerm } from "./validation.js";

const RESTAURANT_SORTS = ["name_asc", "name_desc", "newest", "oldest", "updated"];
const PRODUCT_SORTS = ["name_asc", "name_desc", "newest", "oldest", "updated"];

const RESTAURANT_COLUMNS_WITH_SLUG = [
  "id",
  "slug",
  "name",
  "description",
  "address",
  "image_url",
  "rating",
  "opening_hours",
  "is_active",
  "created_at",
  "updated_at",
].join(",");

const RESTAURANT_COLUMNS_WITHOUT_SLUG = [
  "id",
  "name",
  "description",
  "address",
  "image_url",
  "rating",
  "opening_hours",
  "is_active",
  "created_at",
  "updated_at",
].join(",");

const PRODUCT_COLUMNS = [
  "id",
  "restaurant_id",
  "category_id",
  "name",
  "description",
  "image_url",
  "is_active",
  "created_at",
  "updated_at",
].join(",");

const OFFER_DETAIL_SELECT = [
  "id",
  "product_id",
  "platform_id",
  "external_product_id",
  "product_url",
  "is_active",
  "platforms(id,code,name)",
  "platform_offer_prices(id,price,currency,source_type,source_reference,recorded_at)",
  "platform_offer_availability(id,status,source_type,recorded_at)",
].join(",");

function assertClient(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw new CatalogServiceError("Supabase client tidak tersedia", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
    });
  }
}

function isUndefinedColumn(error) {
  return error?.code === "42703";
}

function assertNoError(error, message) {
  if (error) {
    throw new CatalogServiceError(message, {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
      cause: error,
    });
  }
}

function paginationResult(page, pageSize, total) {
  return { page, pageSize, total };
}

function emptyList(filters) {
  return {
    items: [],
    pagination: paginationResult(filters.page, filters.pageSize, 0),
  };
}

async function fetchRestaurantVerificationStatuses(supabaseClient, restaurantRows) {
  const restaurantIds = [
    ...new Set((restaurantRows ?? []).map((row) => row?.id).filter(Boolean)),
  ];

  if (restaurantIds.length === 0) {
    return new Map();
  }

  if (typeof supabaseClient.rpc !== "function") {
    throw new CatalogServiceError(
      "Fungsi status verifikasi restoran tidak tersedia",
      {
        code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
        status: 500,
      }
    );
  }

  const { data, error } = await supabaseClient.rpc(
    "get_restaurant_verification_statuses",
    { p_restaurant_ids: restaurantIds }
  );

  if (error) {
    throw new CatalogServiceError(
      "Gagal membaca status verifikasi restoran",
      {
        code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
        status: 500,
        cause: error,
      }
    );
  }

  if (!Array.isArray(data)) {
    throw new CatalogServiceError(
      "Database mengembalikan status verifikasi restoran yang tidak valid",
      {
        code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
        status: 500,
      }
    );
  }

  const statuses = new Map(
    data
      .filter((row) => row && typeof row.restaurant_id === "string")
      .map((row) => [row.restaurant_id, row.is_verified === true])
  );

  if (restaurantIds.some((id) => !statuses.has(id))) {
    throw new CatalogServiceError(
      "Status verifikasi satu atau lebih restoran tidak berhasil dimuat",
      {
        code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
        status: 500,
      }
    );
  }

  return statuses;
}

async function mapPublicRestaurantRows(supabaseClient, rows) {
  const statuses = await fetchRestaurantVerificationStatuses(
    supabaseClient,
    rows
  );

  return (rows ?? []).map((row) =>
    mapRestaurantRow({
      ...row,
      is_verified: statuses.get(row.id),
    })
  );
}

function applyRestaurantSort(query, sort) {
  switch (sort) {
    case "name_desc":
      return query.order("name", { ascending: false });
    case "newest":
      return query.order("created_at", { ascending: false });
    case "oldest":
      return query.order("created_at", { ascending: true });
    case "updated":
      return query.order("updated_at", { ascending: false });
    case "name_asc":
    default:
      return query.order("name", { ascending: true });
  }
}

function applyProductSort(query, sort) {
  switch (sort) {
    case "name_desc":
      return query.order("name", { ascending: false });
    case "newest":
      return query.order("created_at", { ascending: false });
    case "oldest":
      return query.order("created_at", { ascending: true });
    case "updated":
      return query.order("updated_at", { ascending: false });
    case "name_asc":
    default:
      return query.order("name", { ascending: true });
  }
}

async function resolveRestaurantIdsForCategory(supabaseClient, categoryId) {
  const { data, error } = await supabaseClient
    .from("products")
    .select("restaurant_id")
    .eq("category_id", categoryId)
    .eq("is_active", true);

  assertNoError(error, "Gagal membaca relasi kategori produk");

  return [
    ...new Set((data ?? []).map((row) => row.restaurant_id).filter(Boolean)),
  ];
}

async function resolveRestaurantIdsForPlatform(supabaseClient, platformIdentifier) {
  const platform = await resolvePlatform(supabaseClient, platformIdentifier);

  if (!platform) {
    throw new CatalogServiceError("Platform tidak ditemukan", {
      code: CATALOG_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }

  const { data: offers, error: offerError } = await supabaseClient
    .from("platform_offers")
    .select("product_id")
    .eq("platform_id", platform.id)
    .eq("is_active", true);

  assertNoError(offerError, "Gagal membaca penawaran platform");

  const productIds = [
    ...new Set((offers ?? []).map((row) => row.product_id).filter(Boolean)),
  ];

  if (productIds.length === 0) {
    return [];
  }

  const { data: products, error: productError } = await supabaseClient
    .from("products")
    .select("restaurant_id")
    .in("id", productIds)
    .eq("is_active", true);

  assertNoError(productError, "Gagal membaca produk untuk filter platform");

  return [
    ...new Set((products ?? []).map((row) => row.restaurant_id).filter(Boolean)),
  ];
}

function intersectIds(current, next) {
  if (current === null) {
    return next;
  }

  const nextSet = new Set(next);
  return current.filter((id) => nextSet.has(id));
}

async function buildRestaurantListQuery(
  supabaseClient,
  filters,
  columns
) {
  let query = supabaseClient
    .from("restaurants")
    .select(columns, { count: "exact" })
    .eq("is_active", true);

  const keyword = sanitizeSearchTerm(filters.keyword);

  if (keyword) {
    const term = `%${keyword}%`;
    query = query.or(
      `name.ilike.${term},description.ilike.${term},address.ilike.${term}`
    );
  }

  let allowedIds = null;

  if (filters.categoryId) {
    const categoryIds = await resolveRestaurantIdsForCategory(
      supabaseClient,
      filters.categoryId
    );
    allowedIds = intersectIds(allowedIds, categoryIds);
  }

  if (filters.platform) {
    const platformIds = await resolveRestaurantIdsForPlatform(
      supabaseClient,
      filters.platform
    );
    allowedIds = intersectIds(allowedIds, platformIds);
  }

  if (allowedIds !== null) {
    if (allowedIds.length === 0) {
      return null;
    }

    query = query.in("id", allowedIds);
  }

  query = applyRestaurantSort(query, filters.sort);
  return query.range(filters.from, filters.to);
}

export async function listCategories({ supabaseClient }) {
  assertClient(supabaseClient);

  let { data, error } = await supabaseClient
    .from("categories")
    .select("id,name,description,is_active")
    .order("name", { ascending: true });

  if (error && isUndefinedColumn(error)) {
    const fallback = await supabaseClient
      .from("categories")
      .select("id,name,description")
      .order("name", { ascending: true });

    data = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membaca kategori");

  const items = (data ?? [])
    .filter((row) => row.is_active === undefined || row.is_active)
    .map(mapCategoryRow);

  return { items };
}

export async function listRestaurants({
  supabaseClient,
  page,
  pageSize,
  from,
  to,
  keyword,
  categoryId,
  platform,
  sort = "name_asc",
}) {
  assertClient(supabaseClient);

  if (!RESTAURANT_SORTS.includes(sort)) {
    throw new CatalogServiceError("Parameter sort restoran tidak valid", {
      code: CATALOG_ERROR.INVALID_SORT,
      status: 400,
    });
  }

  const filters = {
    page,
    pageSize,
    from,
    to,
    keyword,
    categoryId,
    platform,
    sort,
  };

  let result = await buildRestaurantListQuery(
    supabaseClient,
    filters,
    RESTAURANT_COLUMNS_WITH_SLUG
  );

  if (result?.error && isUndefinedColumn(result.error)) {
    result = await buildRestaurantListQuery(
      supabaseClient,
      filters,
      RESTAURANT_COLUMNS_WITHOUT_SLUG
    );
  }

  if (!result) {
    return emptyList(filters);
  }

  assertNoError(result.error, "Gagal membaca daftar restoran");

  return {
    items: await mapPublicRestaurantRows(supabaseClient, result.data ?? []),
    pagination: paginationResult(page, pageSize, result.count ?? 0),
  };
}

async function fetchRestaurantRow(supabaseClient, identifier, { requireActive }) {
  const trimmed = String(identifier ?? "").trim();

  if (!trimmed) {
    return null;
  }

  const filterColumn = isUuid(trimmed) ? "id" : "slug";

  const run = (columns) => {
    let query = supabaseClient
      .from("restaurants")
      .select(columns)
      .eq(filterColumn, trimmed);

    if (requireActive) {
      query = query.eq("is_active", true);
    }

    return query.maybeSingle();
  };

  let { data, error } = await run(RESTAURANT_COLUMNS_WITH_SLUG);

  if (error && isUndefinedColumn(error)) {
    if (filterColumn === "slug") {
      return null;
    }

    const fallback = await run(RESTAURANT_COLUMNS_WITHOUT_SLUG);
    data = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membaca restoran");

  return data ?? null;
}

export async function getRestaurantByIdentifier({
  supabaseClient,
  identifier,
}) {
  assertClient(supabaseClient);

  const restaurant = await fetchRestaurantRow(supabaseClient, identifier, {
    requireActive: true,
  });

  if (!restaurant) {
    throw new CatalogServiceError("Restoran tidak ditemukan", {
      code: CATALOG_ERROR.RESTAURANT_NOT_FOUND,
      status: 404,
    });
  }

  const { data: productRows, error: productError } = await supabaseClient
    .from("products")
    .select("id,name,category_id,is_active,categories(id,name)")
    .eq("restaurant_id", restaurant.id)
    .eq("is_active", true)
    .order("name", { ascending: true });

  assertNoError(productError, "Gagal membaca produk restoran");

  const products = (productRows ?? []).map((row) => {
    const category = Array.isArray(row.categories)
      ? row.categories[0] ?? null
      : row.categories ?? null;

    return {
      id: row.id,
      name: row.name,
      categoryId: row.category_id ?? null,
      category: category
        ? { id: category.id, name: category.name }
        : null,
      isActive: Boolean(row.is_active),
    };
  });

  const [mappedRestaurant] = await mapPublicRestaurantRows(
    supabaseClient,
    [restaurant]
  );

  return {
    ...mappedRestaurant,
    products,
  };
}

async function fetchProductOffers(supabaseClient, productIds, { activeOnly }) {
  if (productIds.length === 0) {
    return new Map();
  }

  let query = supabaseClient
    .from("platform_offers")
    .select(OFFER_DETAIL_SELECT)
    .in("product_id", productIds);

  if (activeOnly) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  assertNoError(error, "Gagal membaca penawaran platform produk");

  const byProduct = new Map();

  for (const row of data ?? []) {
    if (!byProduct.has(row.product_id)) {
      byProduct.set(row.product_id, []);
    }

    byProduct.get(row.product_id).push(row);
  }

  return byProduct;
}

async function fetchCategoriesByIds(supabaseClient, categoryIds) {
  if (categoryIds.length === 0) {
    return new Map();
  }

  const { data, error } = await supabaseClient
    .from("categories")
    .select("id,name,description,is_active")
    .in("id", categoryIds);

  if (error && isUndefinedColumn(error)) {
    const fallback = await supabaseClient
      .from("categories")
      .select("id,name,description")
      .in("id", categoryIds);

    assertNoError(fallback.error, "Gagal membaca kategori produk");

    return new Map((fallback.data ?? []).map((row) => [row.id, row]));
  }

  assertNoError(error, "Gagal membaca kategori produk");
  return new Map((data ?? []).map((row) => [row.id, row]));
}

export async function listRestaurantProducts({
  supabaseClient,
  identifier,
  page,
  pageSize,
  from,
  to,
  keyword,
  categoryId,
  platform,
  sort = "name_asc",
}) {
  assertClient(supabaseClient);

  if (!PRODUCT_SORTS.includes(sort)) {
    throw new CatalogServiceError("Parameter sort produk tidak valid", {
      code: CATALOG_ERROR.INVALID_SORT,
      status: 400,
    });
  }

  const restaurant = await fetchRestaurantRow(supabaseClient, identifier, {
    requireActive: true,
  });

  if (!restaurant) {
    throw new CatalogServiceError("Restoran tidak ditemukan", {
      code: CATALOG_ERROR.RESTAURANT_NOT_FOUND,
      status: 404,
    });
  }

  let query = supabaseClient
    .from("products")
    .select(PRODUCT_COLUMNS, { count: "exact" })
    .eq("restaurant_id", restaurant.id)
    .eq("is_active", true);

  const term = sanitizeSearchTerm(keyword);
  if (term) {
    const like = `%${term}%`;
    query = query.or(`name.ilike.${like},description.ilike.${like}`);
  }

  if (categoryId) {
    query = query.eq("category_id", categoryId);
  }

  if (platform) {
    const platformRow = await resolvePlatform(supabaseClient, platform);

    if (!platformRow) {
      throw new CatalogServiceError("Platform tidak ditemukan", {
        code: CATALOG_ERROR.INVALID_REFERENCE,
        status: 400,
      });
    }

    const { data: offerRows, error: offerError } = await supabaseClient
      .from("platform_offers")
      .select("product_id")
      .eq("platform_id", platformRow.id)
      .eq("is_active", true);

    assertNoError(offerError, "Gagal membaca filter platform");

    const productIds = [
      ...new Set((offerRows ?? []).map((row) => row.product_id).filter(Boolean)),
    ];

    if (productIds.length === 0) {
      return {
        items: [],
        pagination: paginationResult(page, pageSize, 0),
      };
    }

    query = query.in("id", productIds);
  }

  query = applyProductSort(query, sort).range(from, to);

  const { data, error, count } = await query;
  assertNoError(error, "Gagal membaca produk restoran");

  const productRows = data ?? [];

  if (productRows.length === 0) {
    return {
      items: [],
      pagination: paginationResult(page, pageSize, count ?? 0),
    };
  }

  const productIds = productRows.map((row) => row.id);
  const categoryIds = [
    ...new Set(productRows.map((row) => row.category_id).filter(Boolean)),
  ];

  const [categoriesById, offersByProduct] = await Promise.all([
    fetchCategoriesByIds(supabaseClient, categoryIds),
    fetchProductOffers(supabaseClient, productIds, { activeOnly: true }),
  ]);

  const items = productRows.map((row) => {
    const category = row.category_id
      ? categoriesById.get(row.category_id) ?? null
      : null;
    const offers = offersByProduct.get(row.id) ?? [];
    const availability = summarizeOfferAvailability(offers);

    return {
      ...mapProductRow(row),
      category: category
        ? { id: category.id, name: category.name }
        : null,
      platforms: buildProductPlatformSummary(offers),
      isVisible: availability.isVisible,
      availability,
    };
  });

  return {
    items,
    pagination: paginationResult(page, pageSize, count ?? 0),
  };
}

async function fetchVariantGroups(supabaseClient, productId) {
  const run = (columns) =>
    supabaseClient
      .from("variant_groups")
      .select(columns)
      .eq("product_id", productId)
      .order("created_at", { ascending: true });

  const withActive = "id,product_id,name,is_required,min_select,max_select,is_active,created_at";
  const withoutActive = "id,product_id,name,is_required,min_select,max_select,created_at";

  let { data, error } = await run(withActive);

  if (error && isUndefinedColumn(error)) {
    const fallback = await run(withoutActive);
    data = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membaca kelompok varian");

  return (data ?? []).filter(
    (row) => row.is_active === undefined || row.is_active
  );
}

async function fetchVariantOptions(supabaseClient, groupIds) {
  if (groupIds.length === 0) {
    return new Map();
  }

  const run = (columns) =>
    supabaseClient
      .from("variant_options")
      .select(columns)
      .in("variant_group_id", groupIds)
      .order("created_at", { ascending: true });

  const withActive = "id,variant_group_id,name,additional_price,is_active,created_at";
  const withoutActive = "id,variant_group_id,name,additional_price,created_at";

  let { data, error } = await run(withActive);

  if (error && isUndefinedColumn(error)) {
    const fallback = await run(withoutActive);
    data = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membaca opsi varian");

  const byGroup = new Map();

  for (const row of data ?? []) {
    if (row.is_active !== undefined && !row.is_active) {
      continue;
    }

    if (!byGroup.has(row.variant_group_id)) {
      byGroup.set(row.variant_group_id, []);
    }

    byGroup.get(row.variant_group_id).push(row);
  }

  return byGroup;
}

export async function getProductById({ supabaseClient, productId }) {
  assertClient(supabaseClient);

  const runProduct = (restaurantColumns) =>
    supabaseClient
      .from("products")
      .select(
        [
          "id",
          "restaurant_id",
          "category_id",
          "name",
          "description",
          "image_url",
          "is_active",
          "created_at",
          "updated_at",
          `restaurants!inner(${restaurantColumns})`,
          "categories(id,name)",
        ].join(",")
      )
      .eq("id", productId)
      .maybeSingle();

  let { data: product, error } = await runProduct(
    "id,slug,name,is_active"
  );

  if (error && isUndefinedColumn(error)) {
    const fallback = await runProduct("id,name,is_active");
    product = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membaca produk");

  const restaurant = Array.isArray(product?.restaurants)
    ? product.restaurants[0] ?? null
    : product?.restaurants ?? null;

  if (!product || !product.is_active || !restaurant || !restaurant.is_active) {
    throw new CatalogServiceError("Produk tidak ditemukan", {
      code: CATALOG_ERROR.PRODUCT_NOT_FOUND,
      status: 404,
    });
  }

  const category = Array.isArray(product.categories)
    ? product.categories[0] ?? null
    : product.categories ?? null;

  const [groupRows, offerResult] = await Promise.all([
    fetchVariantGroups(supabaseClient, product.id),
    fetchProductOffers(supabaseClient, [product.id], { activeOnly: true }),
  ]);

  const optionsByGroup = await fetchVariantOptions(
    supabaseClient,
    groupRows.map((row) => row.id)
  );
  const offerRows = offerResult.get(product.id) ?? [];
  const availability = summarizeOfferAvailability(offerRows);

  return {
    id: product.id,
    restaurantId: product.restaurant_id,
    restaurantName: restaurant.name,
    restaurantSlug: restaurant.slug ?? null,
    categoryId: product.category_id ?? null,
    category: category
      ? { id: category.id, name: category.name }
      : null,
    name: product.name,
    description: product.description ?? null,
    imageUrl: product.image_url ?? null,
    isActive: Boolean(product.is_active),
    isVisible: availability.isVisible,
    availability,
    variantGroups: groupRows.map((row) =>
      mapVariantGroup(row, optionsByGroup.get(row.id) ?? [])
    ),
    platformOffers: offerRows.map((row) => mapOfferRow(row)),
  };
}
