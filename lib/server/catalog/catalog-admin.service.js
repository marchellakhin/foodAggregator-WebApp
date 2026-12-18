import {
  ServiceRoleConfigError,
  createServiceRoleClient,
} from "../../supabase/service.js";
import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";
import {
  isSchemaOutdatedError,
  recordManualOfferUpdate,
} from "./sync/sync.service.js";
import {
  mapCategoryRow,
  mapOfferRow,
  mapProductRow,
  mapRestaurantRow,
  toNumber,
} from "./mappers.js";
import { resolvePlatform } from "./platforms.js";
import {
  ensureSlugAvailable,
  generateUniqueRestaurantSlug,
  isUndefinedColumnError,
} from "./slug.js";
import {
  isPlainObject,
  optionalBoolean,
  optionalInteger,
  optionalString,
  optionalUrl,
  requiredEnum,
  requiredInteger,
  requiredNumber,
  requiredString,
  requiredUuid,
  sanitizeSearchTerm,
} from "./validation.js";

const RESTAURANT_ADMIN_COLUMNS = [
  "id",
  "slug",
  "name",
  "description",
  "address",
  "image_url",
  "is_active",
  "created_at",
  "updated_at",
].join(",");

const RESTAURANT_ADMIN_COLUMNS_NO_SLUG = [
  "id",
  "name",
  "description",
  "address",
  "image_url",
  "is_active",
  "created_at",
  "updated_at",
].join(",");

const OFFER_SELECT = [
  "id",
  "product_id",
  "platform_id",
  "external_product_id",
  "product_url",
  "is_active",
  "created_at",
  "updated_at",
  "platforms(id,code,name)",
  "platform_offer_prices(id,price,currency,source_type,source_reference,recorded_at)",
  "platform_offer_availability(id,status,source_type,recorded_at)",
].join(",");

const AVAILABILITY_STATUSES = ["available", "unavailable", "unknown"];

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object ?? {}, key);
}

function assertClient(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw new CatalogServiceError("Supabase client tidak tersedia", {
      code: CATALOG_ERROR.CATALOG_WRITE_FAILED,
      status: 500,
    });
  }
}

function mapWriteError(error, fallbackMessage) {
  const code = error?.code;

  if (code === "42501" || code === "28000") {
    return new CatalogServiceError("Akses khusus Admin", {
      code: "FORBIDDEN",
      status: 403,
      cause: error,
    });
  }

  if (code === "23503") {
    return new CatalogServiceError("Referensi data tidak ditemukan", {
      code: CATALOG_ERROR.INVALID_REFERENCE,
      status: 400,
      cause: error,
    });
  }

  if (code === "23514") {
    return new CatalogServiceError("Data tidak memenuhi ketentuan database", {
      code: CATALOG_ERROR.INVALID_INPUT,
      status: 400,
      cause: error,
    });
  }

  if (code === "22P02") {
    return new CatalogServiceError("Format data tidak valid", {
      code: CATALOG_ERROR.INVALID_INPUT,
      status: 400,
      cause: error,
    });
  }

  if (code === "42P01" || code === "42703") {
    return new CatalogServiceError(
      "Schema katalog belum diperbarui. Terapkan migration terbaru.",
      {
        code: CATALOG_ERROR.CATALOG_SCHEMA_OUTDATED,
        status: 503,
        cause: error,
      }
    );
  }

  if (code === "23505") {
    return new CatalogServiceError("Data dengan nilai unik tersebut sudah ada", {
      code: "DUPLICATE_DATA",
      status: 409,
      cause: error,
    });
  }

  return new CatalogServiceError(fallbackMessage, {
    code: CATALOG_ERROR.CATALOG_WRITE_FAILED,
    status: 500,
    cause: error,
  });
}

function assertNoError(error, message) {
  if (error) {
    throw mapWriteError(error, message);
  }
}

function requireBodyObject(body) {
  if (!isPlainObject(body)) {
    throw new CatalogServiceError("Body request harus berupa object", {
      code: CATALOG_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return body;
}

function ensureNonEmptyPatch(patch, message = "Tidak ada perubahan yang dikirim") {
  if (Object.keys(patch).length === 0) {
    throw new CatalogServiceError(message, {
      code: CATALOG_ERROR.INVALID_INPUT,
      status: 400,
    });
  }
}

function nowIso() {
  return new Date().toISOString();
}

// ============================================================
// RESTAURANTS
// ============================================================

export async function listAdminRestaurants({
  supabaseClient,
  page,
  pageSize,
  from,
  to,
  keyword,
  isActive,
  sort = "name_asc",
}) {
  assertClient(supabaseClient);

  const run = async (columns) => {
    let query = supabaseClient
      .from("restaurants")
      .select(columns, { count: "exact" });

    if (typeof isActive === "boolean") {
      query = query.eq("is_active", isActive);
    }

    const keywordTerm = sanitizeSearchTerm(keyword);

    if (keywordTerm) {
      const like = `%${keywordTerm}%`;
      query = query.or(
        `name.ilike.${like},description.ilike.${like},address.ilike.${like}`
      );
    }

    switch (sort) {
      case "name_desc":
        query = query.order("name", { ascending: false });
        break;
      case "newest":
        query = query.order("created_at", { ascending: false });
        break;
      case "oldest":
        query = query.order("created_at", { ascending: true });
        break;
      case "updated":
        query = query.order("updated_at", { ascending: false });
        break;
      case "name_asc":
      default:
        query = query.order("name", { ascending: true });
        break;
    }

    return query.range(from, to);
  };

  let result = await run(RESTAURANT_ADMIN_COLUMNS);

  if (result.error && isUndefinedColumnError(result.error)) {
    result = await run(RESTAURANT_ADMIN_COLUMNS_NO_SLUG);
  }

  assertNoError(result.error, "Gagal membaca daftar restoran");

  return {
    items: (result.data ?? []).map((row) =>
      mapRestaurantRow(row, { includeTimestamps: true })
    ),
    pagination: { page, pageSize, total: result.count ?? 0 },
  };
}

export async function getAdminRestaurant({ supabaseClient, restaurantId }) {
  assertClient(supabaseClient);
  const id = requiredUuid(restaurantId, "restaurantId");

  const run = (columns) =>
    supabaseClient.from("restaurants").select(columns).eq("id", id).maybeSingle();

  let { data: result, error: readError } = await run(RESTAURANT_ADMIN_COLUMNS);

  if (readError && isUndefinedColumnError(readError)) {
    const fallback = await run(RESTAURANT_ADMIN_COLUMNS_NO_SLUG);
    result = fallback.data;
    readError = fallback.error;
  }

  assertNoError(readError, "Gagal membaca restoran");

  if (!result) {
    throw new CatalogServiceError("Restoran tidak ditemukan", {
      code: CATALOG_ERROR.RESTAURANT_NOT_FOUND,
      status: 404,
    });
  }

  const { data: products, error } = await supabaseClient
    .from("products")
    .select("id,name,category_id,is_active,categories(id,name)")
    .eq("restaurant_id", id)
    .order("name", { ascending: true });

  assertNoError(error, "Gagal membaca produk restoran");

  return {
    ...mapRestaurantRow(result, { includeTimestamps: true }),
    products: (products ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      categoryId: row.category_id ?? null,
      category: Array.isArray(row.categories)
        ? row.categories[0] ?? null
        : row.categories ?? null,
      isActive: Boolean(row.is_active),
    })),
  };
}

function buildRestaurantInsert(body) {
  return {
    name: requiredString(body.name, "name", { maxLength: 200 }),
    description: optionalString(body.description, "description"),
    address: optionalString(body.address, "address", { maxLength: 1000 }),
    image_url: optionalUrl(body.imageUrl, "imageUrl"),
    is_active:
      optionalBoolean(body.isActive, "isActive") === undefined
        ? true
        : optionalBoolean(body.isActive, "isActive"),
  };
}

export async function createRestaurant({ supabaseClient, body }) {
  assertClient(supabaseClient);
  const input = requireBodyObject(body);

  const row = buildRestaurantInsert(input);

  let slug = null;

  if (input.slug !== undefined && input.slug !== null && input.slug !== "") {
    const desired = requiredString(input.slug, "slug", { maxLength: 120 })
      .toLowerCase();
    const availability = await ensureSlugAvailable(supabaseClient, desired);

    if (availability.supported) {
      slug = desired;
    }
  } else {
    slug = await generateUniqueRestaurantSlug(supabaseClient, row.name);
  }

  if (slug) {
    row.slug = slug;
  }

  let { data, error } = await supabaseClient
    .from("restaurants")
    .insert(row)
    .select(RESTAURANT_ADMIN_COLUMNS)
    .single();

  if (error && isUndefinedColumnError(error) && slug) {
    delete row.slug;
    const fallback = await supabaseClient
      .from("restaurants")
      .insert(row)
      .select(RESTAURANT_ADMIN_COLUMNS_NO_SLUG)
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error && error.code === "23505" && slug) {
    row.slug = `${slug}-${Date.now()}`;
    const retry = await supabaseClient
      .from("restaurants")
      .insert(row)
      .select(RESTAURANT_ADMIN_COLUMNS)
      .single();
    data = retry.data;
    error = retry.error;
  }

  assertNoError(error, "Gagal membuat restoran");

  return mapRestaurantRow(data, { includeTimestamps: true });
}

export async function updateRestaurant({
  supabaseClient,
  restaurantId,
  body,
}) {
  assertClient(supabaseClient);
  const id = requiredUuid(restaurantId, "restaurantId");
  const input = requireBodyObject(body);
  const patch = {};

  if (hasOwn(input, "name")) {
    patch.name = requiredString(input.name, "name", { maxLength: 200 });
  }

  if (hasOwn(input, "description")) {
    patch.description = optionalString(input.description, "description");
  }

  if (hasOwn(input, "address")) {
    patch.address = optionalString(input.address, "address", { maxLength: 1000 });
  }

  if (hasOwn(input, "imageUrl")) {
    patch.image_url = optionalUrl(input.imageUrl, "imageUrl");
  }

  if (hasOwn(input, "isActive")) {
    patch.is_active = optionalBoolean(input.isActive, "isActive");
  }

  if (hasOwn(input, "slug")) {
    const desired = requiredString(input.slug, "slug", { maxLength: 120 })
      .toLowerCase();
    await ensureSlugAvailable(supabaseClient, desired, { excludeId: id });
    patch.slug = desired;
  }

  ensureNonEmptyPatch(patch);
  patch.updated_at = nowIso();

  let { data, error } = await supabaseClient
    .from("restaurants")
    .update(patch)
    .eq("id", id)
    .select(RESTAURANT_ADMIN_COLUMNS)
    .maybeSingle();

  if (error && isUndefinedColumnError(error) && patch.slug) {
    throw new CatalogServiceError(
      "Kolom slug restoran belum tersedia. Terapkan migration 005.",
      { code: CATALOG_ERROR.CATALOG_SCHEMA_OUTDATED, status: 503 }
    );
  }

  assertNoError(error, "Gagal memperbarui restoran");

  if (!data) {
    throw new CatalogServiceError("Restoran tidak ditemukan", {
      code: CATALOG_ERROR.RESTAURANT_NOT_FOUND,
      status: 404,
    });
  }

  return mapRestaurantRow(data, { includeTimestamps: true });
}

export async function deleteRestaurant({ supabaseClient, restaurantId }) {
  return updateRestaurant({
    supabaseClient,
    restaurantId,
    body: { isActive: false },
  });
}

// ============================================================
// CATEGORIES
// ============================================================

async function selectCategories(supabaseClient, queryBuilder) {
  let { data, error } = await queryBuilder("id,name,description,is_active");

  if (error && isUndefinedColumnError(error)) {
    const fallback = await queryBuilder("id,name,description");
    data = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membaca kategori");
  return data ?? [];
}

export async function listAdminCategories({ supabaseClient }) {
  assertClient(supabaseClient);

  const rows = await selectCategories(supabaseClient, (columns) =>
    supabaseClient
      .from("categories")
      .select(columns)
      .order("name", { ascending: true })
  );

  return {
    items: rows.map((row) => mapCategoryRow(row)),
  };
}

export async function getAdminCategory({ supabaseClient, categoryId }) {
  assertClient(supabaseClient);
  const id = requiredUuid(categoryId, "categoryId");

  const rows = await selectCategories(supabaseClient, (columns) =>
    supabaseClient.from("categories").select(columns).eq("id", id)
  );

  const category = rows[0] ?? null;

  if (!category) {
    throw new CatalogServiceError("Kategori tidak ditemukan", {
      code: CATALOG_ERROR.CATEGORY_NOT_FOUND,
      status: 404,
    });
  }

  return mapCategoryRow(category);
}

export async function createCategory({ supabaseClient, body }) {
  assertClient(supabaseClient);
  const input = requireBodyObject(body);

  const row = {
    name: requiredString(input.name, "name", { maxLength: 120 }),
    description: optionalString(input.description, "description"),
  };

  const isActive = optionalBoolean(input.isActive, "isActive");

  if (isActive !== undefined) {
    row.is_active = isActive;
  }

  let { data, error } = await supabaseClient
    .from("categories")
    .insert(row)
    .select("id,name,description,is_active")
    .single();

  if (error && isUndefinedColumnError(error)) {
    delete row.is_active;
    const fallback = await supabaseClient
      .from("categories")
      .insert(row)
      .select("id,name,description")
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error && error.code === "23505") {
    throw new CatalogServiceError("Nama kategori sudah digunakan", {
      code: CATALOG_ERROR.CATEGORY_EXISTS,
      status: 409,
      cause: error,
    });
  }

  assertNoError(error, "Gagal membuat kategori");

  return mapCategoryRow(data);
}

export async function updateCategory({ supabaseClient, categoryId, body }) {
  assertClient(supabaseClient);
  const id = requiredUuid(categoryId, "categoryId");
  const input = requireBodyObject(body);
  const patch = {};

  if (hasOwn(input, "name")) {
    patch.name = requiredString(input.name, "name", { maxLength: 120 });
  }

  if (hasOwn(input, "description")) {
    patch.description = optionalString(input.description, "description");
  }

  if (hasOwn(input, "isActive")) {
    patch.is_active = optionalBoolean(input.isActive, "isActive");
  }

  ensureNonEmptyPatch(patch);

  const { data, error } = await supabaseClient
    .from("categories")
    .update(patch)
    .eq("id", id)
    .select("id,name,description,is_active")
    .maybeSingle();

  if (error && isUndefinedColumnError(error) && hasOwn(patch, "is_active")) {
    throw new CatalogServiceError(
      "Kolom is_active kategori belum tersedia. Terapkan migration 006.",
      { code: CATALOG_ERROR.CATALOG_SCHEMA_OUTDATED, status: 503 }
    );
  }

  if (error && error.code === "23505") {
    throw new CatalogServiceError("Nama kategori sudah digunakan", {
      code: CATALOG_ERROR.CATEGORY_EXISTS,
      status: 409,
      cause: error,
    });
  }

  assertNoError(error, "Gagal memperbarui kategori");

  if (!data) {
    throw new CatalogServiceError("Kategori tidak ditemukan", {
      code: CATALOG_ERROR.CATEGORY_NOT_FOUND,
      status: 404,
    });
  }

  return mapCategoryRow(data);
}

export async function deleteCategory({ supabaseClient, categoryId }) {
  return updateCategory({
    supabaseClient,
    categoryId,
    body: { isActive: false },
  });
}

// ============================================================
// PRODUCTS
// ============================================================

async function assertRestaurantExists(supabaseClient, restaurantId) {
  const { data, error } = await supabaseClient
    .from("restaurants")
    .select("id")
    .eq("id", restaurantId)
    .maybeSingle();

  assertNoError(error, "Gagal memeriksa restoran");

  if (!data) {
    throw new CatalogServiceError("Restoran tidak ditemukan", {
      code: CATALOG_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }
}

async function assertCategoryExists(supabaseClient, categoryId) {
  const { data, error } = await supabaseClient
    .from("categories")
    .select("id")
    .eq("id", categoryId)
    .maybeSingle();

  assertNoError(error, "Gagal memeriksa kategori");

  if (!data) {
    throw new CatalogServiceError("Kategori tidak ditemukan", {
      code: CATALOG_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }
}

export async function listAdminProducts({
  supabaseClient,
  page,
  pageSize,
  from,
  to,
  keyword,
  restaurantId,
  categoryId,
  isActive,
  sort = "name_asc",
}) {
  assertClient(supabaseClient);

  let query = supabaseClient
    .from("products")
    .select(
      "id,restaurant_id,category_id,name,description,image_url,is_active,created_at,updated_at,categories(id,name)",
      { count: "exact" }
    );

  if (restaurantId) {
    query = query.eq("restaurant_id", restaurantId);
  }

  if (categoryId) {
    query = query.eq("category_id", categoryId);
  }

  if (typeof isActive === "boolean") {
    query = query.eq("is_active", isActive);
  }

  const keywordTerm = sanitizeSearchTerm(keyword);

  if (keywordTerm) {
    const like = `%${keywordTerm}%`;
    query = query.or(`name.ilike.${like},description.ilike.${like}`);
  }

  switch (sort) {
    case "name_desc":
      query = query.order("name", { ascending: false });
      break;
    case "newest":
      query = query.order("created_at", { ascending: false });
      break;
    case "oldest":
      query = query.order("created_at", { ascending: true });
      break;
    case "updated":
      query = query.order("updated_at", { ascending: false });
      break;
    case "name_asc":
    default:
      query = query.order("name", { ascending: true });
      break;
  }

  const { data, error, count } = await query.range(from, to);
  assertNoError(error, "Gagal membaca daftar produk");

  return {
    items: (data ?? []).map((row) => ({
      ...mapProductRow(row, { includeTimestamps: true }),
      category: Array.isArray(row.categories)
        ? row.categories[0] ?? null
        : row.categories ?? null,
    })),
    pagination: { page, pageSize, total: count ?? 0 },
  };
}

export async function getAdminProduct({ supabaseClient, productId }) {
  assertClient(supabaseClient);
  const id = requiredUuid(productId, "productId");

  const run = (restaurantColumns) =>
    supabaseClient
      .from("products")
      .select(
        `id,restaurant_id,category_id,name,description,image_url,is_active,created_at,updated_at,restaurants(${restaurantColumns}),categories(id,name)`
      )
      .eq("id", id)
      .maybeSingle();

  let { data: product, error } = await run("id,slug,name");

  if (error && isUndefinedColumnError(error)) {
    const fallback = await run("id,name");
    product = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membaca produk");

  if (!product) {
    throw new CatalogServiceError("Produk tidak ditemukan", {
      code: CATALOG_ERROR.PRODUCT_NOT_FOUND,
      status: 404,
    });
  }

  const [groups, offers] = await Promise.all([
    listAdminVariantGroups({ supabaseClient, productId: id }),
    listAdminProductOffers({ supabaseClient, productId: id }),
  ]);

  const options = await fetchOptionsForGroups(
    supabaseClient,
    groups.map((group) => group.id)
  );

  return {
    ...mapProductRow(product, { includeTimestamps: true }),
    restaurant: Array.isArray(product.restaurants)
      ? product.restaurants[0] ?? null
      : product.restaurants ?? null,
    category: Array.isArray(product.categories)
      ? product.categories[0] ?? null
      : product.categories ?? null,
    variantGroups: groups.map((group) => ({
      ...group,
      options: options.get(group.id) ?? [],
    })),
    platformOffers: offers.items,
  };
}

export async function createProduct({ supabaseClient, body }) {
  assertClient(supabaseClient);
  const input = requireBodyObject(body);

  const restaurantId = requiredUuid(input.restaurantId, "restaurantId");
  await assertRestaurantExists(supabaseClient, restaurantId);

  let categoryId = null;

  if (input.categoryId !== undefined && input.categoryId !== null && input.categoryId !== "") {
    categoryId = requiredUuid(input.categoryId, "categoryId");
    await assertCategoryExists(supabaseClient, categoryId);
  }

  const isActive = optionalBoolean(input.isActive, "isActive");

  const row = {
    restaurant_id: restaurantId,
    category_id: categoryId,
    name: requiredString(input.name, "name", { maxLength: 200 }),
    description: optionalString(input.description, "description"),
    image_url: optionalUrl(input.imageUrl, "imageUrl"),
    is_active: isActive === undefined ? true : isActive,
  };

  const { data, error } = await supabaseClient
    .from("products")
    .insert(row)
    .select("id,restaurant_id,category_id,name,description,image_url,is_active,created_at,updated_at")
    .single();

  assertNoError(error, "Gagal membuat produk");

  return mapProductRow(data, { includeTimestamps: true });
}

export async function updateProduct({ supabaseClient, productId, body }) {
  assertClient(supabaseClient);
  const id = requiredUuid(productId, "productId");
  const input = requireBodyObject(body);
  const patch = {};

  if (hasOwn(input, "restaurantId")) {
    const restaurantId = requiredUuid(input.restaurantId, "restaurantId");
    await assertRestaurantExists(supabaseClient, restaurantId);
    patch.restaurant_id = restaurantId;
  }

  if (hasOwn(input, "categoryId")) {
    if (input.categoryId === null || input.categoryId === "") {
      patch.category_id = null;
    } else {
      const categoryId = requiredUuid(input.categoryId, "categoryId");
      await assertCategoryExists(supabaseClient, categoryId);
      patch.category_id = categoryId;
    }
  }

  if (hasOwn(input, "name")) {
    patch.name = requiredString(input.name, "name", { maxLength: 200 });
  }

  if (hasOwn(input, "description")) {
    patch.description = optionalString(input.description, "description");
  }

  if (hasOwn(input, "imageUrl")) {
    patch.image_url = optionalUrl(input.imageUrl, "imageUrl");
  }

  if (hasOwn(input, "isActive")) {
    patch.is_active = optionalBoolean(input.isActive, "isActive");
  }

  ensureNonEmptyPatch(patch);
  patch.updated_at = nowIso();

  const { data, error } = await supabaseClient
    .from("products")
    .update(patch)
    .eq("id", id)
    .select("id,restaurant_id,category_id,name,description,image_url,is_active,created_at,updated_at")
    .maybeSingle();

  assertNoError(error, "Gagal memperbarui produk");

  if (!data) {
    throw new CatalogServiceError("Produk tidak ditemukan", {
      code: CATALOG_ERROR.PRODUCT_NOT_FOUND,
      status: 404,
    });
  }

  return mapProductRow(data, { includeTimestamps: true });
}

export async function deleteProduct({ supabaseClient, productId }) {
  return updateProduct({
    supabaseClient,
    productId,
    body: { isActive: false },
  });
}

// ============================================================
// VARIANT GROUPS & OPTIONS
// ============================================================

async function assertProductExists(supabaseClient, productId) {
  const { data, error } = await supabaseClient
    .from("products")
    .select("id")
    .eq("id", productId)
    .maybeSingle();

  assertNoError(error, "Gagal memeriksa produk");

  if (!data) {
    throw new CatalogServiceError("Produk tidak ditemukan", {
      code: CATALOG_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }
}

async function assertVariantGroupExists(supabaseClient, groupId) {
  const { data, error } = await supabaseClient
    .from("variant_groups")
    .select("id,product_id")
    .eq("id", groupId)
    .maybeSingle();

  assertNoError(error, "Gagal memeriksa kelompok varian");

  if (!data) {
    throw new CatalogServiceError("Kelompok varian tidak ditemukan", {
      code: CATALOG_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }

  return data;
}

async function selectVariantGroupsAdmin(supabaseClient, productId) {
  const run = (columns) =>
    supabaseClient
      .from("variant_groups")
      .select(columns)
      .eq("product_id", productId)
      .order("created_at", { ascending: true });

  let { data, error } = await run(
    "id,product_id,name,is_required,min_select,max_select,is_active,created_at"
  );

  if (error && isUndefinedColumnError(error)) {
    const fallback = await run(
      "id,product_id,name,is_required,min_select,max_select,created_at"
    );
    data = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membaca kelompok varian");

  return (data ?? []).map((row) => ({
    id: row.id,
    productId: row.product_id,
    name: row.name,
    isRequired: Boolean(row.is_required),
    minSelect: row.min_select,
    maxSelect: row.max_select,
    isActive: row.is_active === undefined ? true : Boolean(row.is_active),
  }));
}

async function fetchOptionsForGroups(supabaseClient, groupIds) {
  if (groupIds.length === 0) {
    return new Map();
  }

  const run = (columns) =>
    supabaseClient
      .from("variant_options")
      .select(columns)
      .in("variant_group_id", groupIds)
      .order("created_at", { ascending: true });

  let { data, error } = await run(
    "id,variant_group_id,name,additional_price,is_active,created_at"
  );

  if (error && isUndefinedColumnError(error)) {
    const fallback = await run(
      "id,variant_group_id,name,additional_price,created_at"
    );
    data = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membaca opsi varian");

  const byGroup = new Map();

  for (const row of data ?? []) {
    if (!byGroup.has(row.variant_group_id)) {
      byGroup.set(row.variant_group_id, []);
    }

    byGroup.get(row.variant_group_id).push({
      id: row.id,
      variantGroupId: row.variant_group_id,
      name: row.name,
      additionalPrice: toNumber(row.additional_price, 0),
      isActive: row.is_active === undefined ? true : Boolean(row.is_active),
    });
  }

  return byGroup;
}

export async function listAdminVariantGroups({ supabaseClient, productId }) {
  assertClient(supabaseClient);
  const id = requiredUuid(productId, "productId");
  await assertProductExists(supabaseClient, id);
  return selectVariantGroupsAdmin(supabaseClient, id);
}

export async function createVariantGroup({ supabaseClient, productId, body }) {
  assertClient(supabaseClient);
  const id = requiredUuid(productId, "productId");
  await assertProductExists(supabaseClient, id);
  const input = requireBodyObject(body);

  const isRequired =
    optionalBoolean(input.isRequired, "isRequired") === undefined
      ? false
      : optionalBoolean(input.isRequired, "isRequired");

  let minSelect =
    optionalInteger(input.minSelect, "minSelect", { min: 0, max: 100 }) ?? 0;

  if (isRequired && minSelect < 1) {
    minSelect = 1;
  }

  const maxSelect =
    optionalInteger(input.maxSelect, "maxSelect", { min: 1, max: 100 }) ?? 1;

  if (maxSelect < minSelect) {
    throw new CatalogServiceError(
      "maxSelect tidak boleh lebih kecil dari minSelect",
      { code: CATALOG_ERROR.INVALID_INPUT, status: 400 }
    );
  }

  const row = {
    product_id: id,
    name: requiredString(input.name, "name", { maxLength: 120 }),
    is_required: isRequired,
    min_select: minSelect,
    max_select: maxSelect,
  };

  const isActive = optionalBoolean(input.isActive, "isActive");
  if (isActive !== undefined) {
    row.is_active = isActive;
  }

  let { data, error } = await supabaseClient
    .from("variant_groups")
    .insert(row)
    .select("id,product_id,name,is_required,min_select,max_select,is_active,created_at")
    .single();

  if (error && isUndefinedColumnError(error)) {
    delete row.is_active;
    const fallback = await supabaseClient
      .from("variant_groups")
      .insert(row)
      .select("id,product_id,name,is_required,min_select,max_select,created_at")
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membuat kelompok varian");

  return {
    id: data.id,
    productId: data.product_id,
    name: data.name,
    isRequired: Boolean(data.is_required),
    minSelect: data.min_select,
    maxSelect: data.max_select,
    isActive: data.is_active === undefined ? true : Boolean(data.is_active),
    options: [],
  };
}

export async function updateVariantGroup({
  supabaseClient,
  groupId,
  body,
}) {
  assertClient(supabaseClient);
  const id = requiredUuid(groupId, "variantGroupId");
  const input = requireBodyObject(body);

  const { data: existing, error: fetchError } = await supabaseClient
    .from("variant_groups")
    .select("id,is_required,min_select,max_select")
    .eq("id", id)
    .maybeSingle();

  assertNoError(fetchError, "Gagal membaca kelompok varian");

  if (!existing) {
    throw new CatalogServiceError("Kelompok varian tidak ditemukan", {
      code: CATALOG_ERROR.VARIANT_GROUP_NOT_FOUND,
      status: 404,
    });
  }

  const patch = {};

  if (hasOwn(input, "name")) {
    patch.name = requiredString(input.name, "name", { maxLength: 120 });
  }

  if (hasOwn(input, "isRequired")) {
    patch.is_required = optionalBoolean(input.isRequired, "isRequired");
  }

  if (hasOwn(input, "minSelect")) {
    patch.min_select = requiredInteger(input.minSelect, "minSelect", {
      min: 0,
      max: 100,
    });
  }

  if (hasOwn(input, "maxSelect")) {
    patch.max_select = requiredInteger(input.maxSelect, "maxSelect", {
      min: 1,
      max: 100,
    });
  }

  if (hasOwn(input, "isActive")) {
    patch.is_active = optionalBoolean(input.isActive, "isActive");
  }

  ensureNonEmptyPatch(patch);

  const finalMin = patch.min_select ?? existing.min_select;
  const finalMax = patch.max_select ?? existing.max_select;
  const finalRequired = patch.is_required ?? existing.is_required;

  if (finalRequired && finalMin < 1) {
    patch.min_select = 1;
  }

  if (finalMax < Math.max(finalMin, patch.min_select ?? finalMin)) {
    throw new CatalogServiceError(
      "maxSelect tidak boleh lebih kecil dari minSelect",
      { code: CATALOG_ERROR.INVALID_INPUT, status: 400 }
    );
  }

  const { data, error } = await supabaseClient
    .from("variant_groups")
    .update(patch)
    .eq("id", id)
    .select("id,product_id,name,is_required,min_select,max_select,is_active,created_at")
    .maybeSingle();

  if (error && isUndefinedColumnError(error) && hasOwn(patch, "is_active")) {
    throw new CatalogServiceError(
      "Kolom is_active variant group belum tersedia. Terapkan migration 006.",
      { code: CATALOG_ERROR.CATALOG_SCHEMA_OUTDATED, status: 503 }
    );
  }

  assertNoError(error, "Gagal memperbarui kelompok varian");

  if (!data) {
    throw new CatalogServiceError("Kelompok varian tidak ditemukan", {
      code: CATALOG_ERROR.VARIANT_GROUP_NOT_FOUND,
      status: 404,
    });
  }

  return {
    id: data.id,
    productId: data.product_id,
    name: data.name,
    isRequired: Boolean(data.is_required),
    minSelect: data.min_select,
    maxSelect: data.max_select,
    isActive: data.is_active === undefined ? true : Boolean(data.is_active),
  };
}

export async function deleteVariantGroup({ supabaseClient, groupId }) {
  return updateVariantGroup({
    supabaseClient,
    groupId,
    body: { isActive: false },
  });
}

export async function listAdminVariantOptions({ supabaseClient, groupId }) {
  assertClient(supabaseClient);
  const id = requiredUuid(groupId, "variantGroupId");
  await assertVariantGroupExists(supabaseClient, id);
  const byGroup = await fetchOptionsForGroups(supabaseClient, [id]);
  return byGroup.get(id) ?? [];
}

export async function createVariantOption({ supabaseClient, groupId, body }) {
  assertClient(supabaseClient);
  const id = requiredUuid(groupId, "variantGroupId");
  await assertVariantGroupExists(supabaseClient, id);
  const input = requireBodyObject(body);

  const row = {
    variant_group_id: id,
    name: requiredString(input.name, "name", { maxLength: 120 }),
    additional_price: requiredNumber(input.additionalPrice ?? 0, "additionalPrice", {
      min: 0,
      max: 1_000_000_000,
    }),
  };

  const isActive = optionalBoolean(input.isActive, "isActive");
  if (isActive !== undefined) {
    row.is_active = isActive;
  }

  let { data, error } = await supabaseClient
    .from("variant_options")
    .insert(row)
    .select("id,variant_group_id,name,additional_price,is_active,created_at")
    .single();

  if (error && isUndefinedColumnError(error)) {
    delete row.is_active;
    const fallback = await supabaseClient
      .from("variant_options")
      .insert(row)
      .select("id,variant_group_id,name,additional_price,created_at")
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  assertNoError(error, "Gagal membuat opsi varian");

  return {
    id: data.id,
    variantGroupId: data.variant_group_id,
    name: data.name,
    additionalPrice: toNumber(data.additional_price, 0),
    isActive: data.is_active === undefined ? true : Boolean(data.is_active),
  };
}

export async function updateVariantOption({
  supabaseClient,
  optionId,
  body,
}) {
  assertClient(supabaseClient);
  const id = requiredUuid(optionId, "variantOptionId");
  const input = requireBodyObject(body);
  const patch = {};

  if (hasOwn(input, "name")) {
    patch.name = requiredString(input.name, "name", { maxLength: 120 });
  }

  if (hasOwn(input, "additionalPrice")) {
    patch.additional_price = requiredNumber(
      input.additionalPrice,
      "additionalPrice",
      { min: 0, max: 1_000_000_000 }
    );
  }

  if (hasOwn(input, "isActive")) {
    patch.is_active = optionalBoolean(input.isActive, "isActive");
  }

  ensureNonEmptyPatch(patch);

  const { data, error } = await supabaseClient
    .from("variant_options")
    .update(patch)
    .eq("id", id)
    .select("id,variant_group_id,name,additional_price,is_active,created_at")
    .maybeSingle();

  if (error && isUndefinedColumnError(error) && hasOwn(patch, "is_active")) {
    throw new CatalogServiceError(
      "Kolom is_active variant option belum tersedia. Terapkan migration 006.",
      { code: CATALOG_ERROR.CATALOG_SCHEMA_OUTDATED, status: 503 }
    );
  }

  assertNoError(error, "Gagal memperbarui opsi varian");

  if (!data) {
    throw new CatalogServiceError("Opsi varian tidak ditemukan", {
      code: CATALOG_ERROR.VARIANT_OPTION_NOT_FOUND,
      status: 404,
    });
  }

  return {
    id: data.id,
    variantGroupId: data.variant_group_id,
    name: data.name,
    additionalPrice: toNumber(data.additional_price, 0),
    isActive: data.is_active === undefined ? true : Boolean(data.is_active),
  };
}

export async function deleteVariantOption({ supabaseClient, optionId }) {
  return updateVariantOption({
    supabaseClient,
    optionId,
    body: { isActive: false },
  });
}

// ============================================================
// PLATFORM OFFERS, PRICES, AVAILABILITY
// ============================================================

export async function listAdminProductOffers({
  supabaseClient,
  productId,
}) {
  assertClient(supabaseClient);
  const id = requiredUuid(productId, "productId");
  await assertProductExists(supabaseClient, id);

  const { data, error } = await supabaseClient
    .from("platform_offers")
    .select(OFFER_SELECT)
    .eq("product_id", id)
    .order("created_at", { ascending: true });

  assertNoError(error, "Gagal membaca penawaran platform");

  return {
    items: (data ?? []).map((row) =>
      mapOfferRow(row, { includeHistory: true })
    ),
  };
}

export async function getAdminOffer({ supabaseClient, offerId }) {
  assertClient(supabaseClient);
  const id = requiredUuid(offerId, "offerId");

  const { data, error } = await supabaseClient
    .from("platform_offers")
    .select(OFFER_SELECT)
    .eq("id", id)
    .maybeSingle();

  assertNoError(error, "Gagal membaca penawaran platform");

  if (!data) {
    throw new CatalogServiceError("Penawaran platform tidak ditemukan", {
      code: CATALOG_ERROR.OFFER_NOT_FOUND,
      status: 404,
    });
  }

  return mapOfferRow(data, { includeHistory: true });
}

export async function createOffer({ supabaseClient, productId, body }) {
  assertClient(supabaseClient);
  const id = requiredUuid(productId, "productId");
  await assertProductExists(supabaseClient, id);
  const input = requireBodyObject(body);

  const platform = await resolvePlatform(
    supabaseClient,
    input.platformCode ?? input.platformId
  );

  if (!platform) {
    throw new CatalogServiceError("Platform tidak ditemukan", {
      code: CATALOG_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }

  const isActive = optionalBoolean(input.isActive, "isActive");
  const sourceType = hasOwn(input, "sourceType")
    ? normalizeSourceType(input.sourceType)
    : undefined;

  const row = {
    product_id: id,
    platform_id: platform.id,
    external_product_id: optionalString(
      input.externalProductId,
      "externalProductId",
      { maxLength: 200 }
    ),
    product_url: optionalUrl(input.productUrl, "productUrl"),
    is_active: isActive === undefined ? true : isActive,
  };

  const { data, error } = await supabaseClient
    .from("platform_offers")
    .insert(row)
    .select(OFFER_SELECT)
    .single();

  if (error && error.code === "23505") {
    throw new CatalogServiceError(
      "Produk sudah memiliki penawaran pada platform ini",
      { code: CATALOG_ERROR.OFFER_EXISTS, status: 409, cause: error }
    );
  }

  assertNoError(error, "Gagal membuat penawaran platform");

  if (hasOwn(input, "price")) {
    await appendOfferPrice({
      supabaseClient,
      offerId: data.id,
      body: {
        price: input.price,
        currency: input.currency,
        sourceType: sourceType ?? "manual",
        sourceReference: input.sourceReference,
        recordedAt: input.recordedAt,
      },
    });
  }

  if (hasOwn(input, "availability")) {
    await appendOfferAvailability({
      supabaseClient,
      offerId: data.id,
      body: {
        status: input.availability,
        sourceType: sourceType ?? "manual",
        recordedAt: input.recordedAt,
      },
    });
  }

  return getAdminOffer({ supabaseClient, offerId: data.id });
}

export async function updateOffer({ supabaseClient, offerId, body }) {
  assertClient(supabaseClient);
  const id = requiredUuid(offerId, "offerId");
  const input = requireBodyObject(body);
  const patch = {};

  if (hasOwn(input, "externalProductId")) {
    patch.external_product_id = optionalString(
      input.externalProductId,
      "externalProductId",
      { maxLength: 200 }
    );
  }

  if (hasOwn(input, "productUrl")) {
    patch.product_url = optionalUrl(input.productUrl, "productUrl");
  }

  if (hasOwn(input, "isActive")) {
    patch.is_active = optionalBoolean(input.isActive, "isActive");
  }

  ensureNonEmptyPatch(patch);
  patch.updated_at = nowIso();

  const { data, error } = await supabaseClient
    .from("platform_offers")
    .update(patch)
    .eq("id", id)
    .select(OFFER_SELECT)
    .maybeSingle();

  assertNoError(error, "Gagal memperbarui penawaran platform");

  if (!data) {
    throw new CatalogServiceError("Penawaran platform tidak ditemukan", {
      code: CATALOG_ERROR.OFFER_NOT_FOUND,
      status: 404,
    });
  }

  return mapOfferRow(data, { includeHistory: true });
}

export async function deleteOffer({ supabaseClient, offerId }) {
  return updateOffer({
    supabaseClient,
    offerId,
    body: { isActive: false },
  });
}

const MANUAL_SOURCE_TYPES = Object.freeze(["manual", "demo"]);

function normalizeSourceType(value) {
  if (value === undefined || value === null || value === "") {
    return "manual";
  }

  const normalized = requiredString(value, "sourceType", { maxLength: 50 })
    .trim()
    .toLowerCase();

  if (!MANUAL_SOURCE_TYPES.includes(normalized)) {
    throw new CatalogServiceError(
      `sourceType harus salah satu dari: ${MANUAL_SOURCE_TYPES.join(", ")}`,
      {
        code: CATALOG_ERROR.INVALID_INPUT,
        status: 400,
        details: { allowed: MANUAL_SOURCE_TYPES },
      }
    );
  }

  return normalized;
}

function normalizeRecordedAt(value) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    throw new CatalogServiceError("recordedAt tidak valid", {
      code: CATALOG_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return parsed.toISOString();
}

async function assertOfferExists(supabaseClient, offerId) {
  const id = requiredUuid(offerId, "offerId");
  const { data, error } = await supabaseClient
    .from("platform_offers")
    .select("id")
    .eq("id", id)
    .maybeSingle();

  assertNoError(error, "Gagal memeriksa penawaran platform");

  if (!data) {
    throw new CatalogServiceError("Penawaran platform tidak ditemukan", {
      code: CATALOG_ERROR.OFFER_NOT_FOUND,
      status: 404,
    });
  }

  return id;
}

function errorMessage(error) {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Unknown sync side effect failure";
}

function syncSideEffectFailure(reason, error = null) {
  return {
    applied: false,
    reason,
    error: error === null ? null : errorMessage(error),
  };
}

async function applyManualSyncSideEffect({
  supabaseClient,
  serviceRoleClient = null,
  offerId,
  field,
  recordedAt,
  sourceType,
}) {
  let syncClient = serviceRoleClient;

  if (!syncClient) {
    try {
      syncClient = createServiceRoleClient();
    } catch (error) {
      if (error instanceof ServiceRoleConfigError && supabaseClient) {
        syncClient = supabaseClient;
      } else if (error instanceof ServiceRoleConfigError) {
        return syncSideEffectFailure("service_role_unavailable", error);
      } else {
        console.error("P2 manual sync side effect client failed", error);
        return syncSideEffectFailure("sync_client_failed", error);
      }
    }
  }

  try {
    const { data, error } = await syncClient
      .from("platform_offers")
      .select("platform_id")
      .eq("id", offerId)
      .maybeSingle();

    if (error) {
      if (isSchemaOutdatedError(error)) {
        return syncSideEffectFailure("schema_outdated");
      }

      console.error("P2 manual sync side effect lookup failed", error);
      return syncSideEffectFailure("offer_lookup_failed", error);
    }

    if (!data?.platform_id) {
      return syncSideEffectFailure("offer_platform_missing");
    }

    const result = await recordManualOfferUpdate({
      supabaseClient: syncClient,
      offerId,
      platformId: data.platform_id,
      field,
      recordedAt,
      sourceType,
    });

    return {
      applied: true,
      reason: null,
      error: null,
      action: result?.action ?? "none",
    };
  } catch (error) {
    if (isSchemaOutdatedError(error)) {
      return syncSideEffectFailure("schema_outdated");
    }

    console.error("P2 manual sync side effect failed", error);
    return syncSideEffectFailure("side_effect_failed", error);
  }
}

export async function listOfferPrices({
  supabaseClient,
  offerId,
  page = 1,
  pageSize = 50,
  from = 0,
  to = 49,
}) {
  assertClient(supabaseClient);
  const id = await assertOfferExists(supabaseClient, offerId);

  const { data, error, count } = await supabaseClient
    .from("platform_offer_prices")
    .select(
      "id,offer_id,price,currency,source_type,source_reference,recorded_at",
      { count: "exact" }
    )
    .eq("offer_id", id)
    .order("recorded_at", { ascending: false })
    .range(from, to);

  assertNoError(error, "Gagal membaca riwayat harga");

  return {
    items: (data ?? []).map((row) => ({
      id: row.id,
      offerId: row.offer_id,
      price: toNumber(row.price, null),
      currency: row.currency,
      sourceType: row.source_type,
      sourceReference: row.source_reference ?? null,
      recordedAt: row.recorded_at,
    })),
    pagination: { page, pageSize, total: count ?? 0 },
  };
}

export async function appendOfferPrice({
  supabaseClient,
  serviceRoleClient = null,
  offerId,
  body,
}) {
  assertClient(supabaseClient);
  const id = await assertOfferExists(supabaseClient, offerId);
  const input = requireBodyObject(body);

  const row = {
    offer_id: id,
    price: requiredNumber(input.price, "price", {
      min: 0,
      max: 1_000_000_000_000,
    }),
    currency:
      input.currency === undefined || input.currency === null || input.currency === ""
        ? "IDR"
        : requiredString(input.currency, "currency", { maxLength: 3 }).toUpperCase(),
    source_type: normalizeSourceType(input.sourceType),
    source_reference: optionalString(
      input.sourceReference,
      "sourceReference",
      { maxLength: 200 }
    ),
  };

  const recordedAt = normalizeRecordedAt(input.recordedAt);
  if (recordedAt) {
    row.recorded_at = recordedAt;
  }

  const { data, error } = await supabaseClient
    .from("platform_offer_prices")
    .insert(row)
    .select(
      "id,offer_id,price,currency,source_type,source_reference,recorded_at"
    )
    .single();

  assertNoError(error, "Gagal menambahkan riwayat harga");

  const syncSideEffect = await applyManualSyncSideEffect({
    supabaseClient,
    serviceRoleClient,
    offerId: data.offer_id,
    field: "price",
    recordedAt: data.recorded_at,
    sourceType: data.source_type,
  });

  return {
    id: data.id,
    offerId: data.offer_id,
    price: toNumber(data.price, null),
    currency: data.currency,
    sourceType: data.source_type,
    sourceReference: data.source_reference ?? null,
    recordedAt: data.recorded_at,
    syncSideEffect,
  };
}

export async function listOfferAvailability({
  supabaseClient,
  offerId,
  page = 1,
  pageSize = 50,
  from = 0,
  to = 49,
}) {
  assertClient(supabaseClient);
  const id = await assertOfferExists(supabaseClient, offerId);

  const { data, error, count } = await supabaseClient
    .from("platform_offer_availability")
    .select("id,offer_id,status,source_type,recorded_at", { count: "exact" })
    .eq("offer_id", id)
    .order("recorded_at", { ascending: false })
    .range(from, to);

  assertNoError(error, "Gagal membaca riwayat ketersediaan");

  return {
    items: (data ?? []).map((row) => ({
      id: row.id,
      offerId: row.offer_id,
      status: row.status,
      sourceType: row.source_type,
      recordedAt: row.recorded_at,
    })),
    pagination: { page, pageSize, total: count ?? 0 },
  };
}

export async function appendOfferAvailability({
  supabaseClient,
  serviceRoleClient = null,
  offerId,
  body,
}) {
  assertClient(supabaseClient);
  const id = await assertOfferExists(supabaseClient, offerId);
  const input = requireBodyObject(body);

  const row = {
    offer_id: id,
    status: requiredEnum(input.status, "status", AVAILABILITY_STATUSES),
    source_type: normalizeSourceType(input.sourceType),
  };

  const recordedAt = normalizeRecordedAt(input.recordedAt);
  if (recordedAt) {
    row.recorded_at = recordedAt;
  }

  const { data, error } = await supabaseClient
    .from("platform_offer_availability")
    .insert(row)
    .select("id,offer_id,status,source_type,recorded_at")
    .single();

  assertNoError(error, "Gagal menambahkan riwayat ketersediaan");

  const syncSideEffect = await applyManualSyncSideEffect({
    supabaseClient,
    serviceRoleClient,
    offerId: data.offer_id,
    field: "availability",
    recordedAt: data.recorded_at,
    sourceType: data.source_type,
  });

  return {
    id: data.id,
    offerId: data.offer_id,
    status: data.status,
    sourceType: data.source_type,
    recordedAt: data.recorded_at,
    syncSideEffect,
  };
}
