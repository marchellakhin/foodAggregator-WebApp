import { jsonError, jsonOk } from "@/lib/api/response";
import { createClient } from "@/lib/supabase/server";
import {
  getProductById,
  getRestaurantByIdentifier,
  listCategories,
  listRestaurantProducts,
  listRestaurants,
} from "./catalog.service.js";
import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";
import {
  getSearchParam,
  isUuid,
  parsePagination,
  parseSort,
  requiredString,
} from "./validation.js";

const RESTAURANT_SORTS = ["name_asc", "name_desc", "newest", "oldest", "updated"];
const PRODUCT_SORTS = ["name_asc", "name_desc", "newest", "oldest", "updated"];

function toErrorResponse(error, operation) {
  if (error instanceof CatalogServiceError) {
    return jsonError(error.code, error.message, error.status, error.details);
  }

  console.error(`P2 catalog ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat memproses katalog",
    500
  );
}

function getOptionalUuid(searchParams, names) {
  const value = getSearchParam(searchParams, names);

  if (!value) {
    return null;
  }

  if (!isUuid(value)) {
    throw new CatalogServiceError(`${names[0]} tidak valid`, {
      code: CATALOG_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return value.trim();
}

function getOptionalText(searchParams, names) {
  const value = getSearchParam(searchParams, names);
  return value ? String(value).trim() : null;
}

/** GET /api/categories */
export async function handleListCategories() {
  try {
    const supabaseClient = await createClient();
    const result = await listCategories({ supabaseClient });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list categories");
  }
}

/** GET /api/restaurants */
export async function handleListRestaurants(request) {
  try {
    const supabaseClient = await createClient();
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams);
    const sort = parseSort(
      searchParams.get("sort"),
      RESTAURANT_SORTS,
      "name_asc"
    );

    const result = await listRestaurants({
      supabaseClient,
      ...pagination,
      keyword: getOptionalText(searchParams, ["keyword", "q", "search"]),
      categoryId: getOptionalUuid(searchParams, ["categoryId", "category"]),
      platform: getOptionalText(searchParams, ["platform"]),
      sort,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list restaurants");
  }
}

/** GET /api/restaurants/[id] */
export async function handleGetRestaurant(identifier) {
  try {
    const supabaseClient = await createClient();
    const normalized = requiredString(identifier, "id", { maxLength: 160 });

    const result = await getRestaurantByIdentifier({
      supabaseClient,
      identifier: normalized,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "get restaurant");
  }
}

/** GET /api/restaurants/[id]/products */
export async function handleListRestaurantProducts(request, identifier) {
  try {
    const supabaseClient = await createClient();
    const normalized = requiredString(identifier, "id", { maxLength: 160 });
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams);
    const sort = parseSort(
      searchParams.get("sort"),
      PRODUCT_SORTS,
      "name_asc"
    );

    const result = await listRestaurantProducts({
      supabaseClient,
      identifier: normalized,
      ...pagination,
      keyword: getOptionalText(searchParams, ["keyword", "q", "search"]),
      categoryId: getOptionalUuid(searchParams, ["categoryId", "category"]),
      platform: getOptionalText(searchParams, ["platform"]),
      sort,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list restaurant products");
  }
}

/** GET /api/products/[id] */
export async function handleGetProduct(productId) {
  try {
    const supabaseClient = await createClient();
    const id = requiredString(productId, "id", { maxLength: 64 });

    if (!isUuid(id)) {
      throw new CatalogServiceError("id produk tidak valid", {
        code: CATALOG_ERROR.INVALID_INPUT,
        status: 400,
      });
    }

    const result = await getProductById({
      supabaseClient,
      productId: id,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "get product");
  }
}
