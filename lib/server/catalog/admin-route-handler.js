import { AuthError } from "@/lib/auth";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";
import { getAdminContext } from "@/lib/server/sprint3/context";
import {
  appendOfferAvailability,
  appendOfferPrice,
  createCategory,
  createOffer,
  createProduct,
  createRestaurant,
  createVariantGroup,
  createVariantOption,
  deleteCategory,
  deleteOffer,
  deleteProduct,
  deleteRestaurant,
  deleteVariantGroup,
  deleteVariantOption,
  getAdminCategory,
  getAdminOffer,
  getAdminProduct,
  getAdminRestaurant,
  listAdminCategories,
  listAdminProductOffers,
  listAdminProducts,
  listAdminRestaurants,
  listAdminVariantGroups,
  listAdminVariantOptions,
  listOfferAvailability,
  listOfferPrices,
  updateCategory,
  updateOffer,
  updateProduct,
  updateRestaurant,
  updateVariantGroup,
  updateVariantOption,
} from "./catalog-admin.service.js";
import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";
import {
  buildErrorReport,
  buildTemplate,
  commitImport,
  previewImport,
} from "./import/import.service.js";
import {
  appendVariantAvailability,
  appendVariantPrice,
  listVariantAvailability,
  listVariantPrices,
} from "./variant-platform.service.js";
import {
  confirmProductMapping,
  listMappingSuggestions,
} from "./mapping.service.js";
import { Sprint3ServiceError } from "../sprint3/errors.js";
import { listPlatforms } from "./platforms.js";
import {
  getSearchParam,
  parsePagination,
  parseSort,
  requiredString,
} from "./validation.js";

const RESTAURANT_SORTS = ["name_asc", "name_desc", "newest", "oldest", "updated"];
const PRODUCT_SORTS = ["name_asc", "name_desc", "newest", "oldest", "updated"];

function toErrorResponse(error, operation) {
  if (
    error instanceof AuthError ||
    error instanceof CatalogServiceError ||
    error instanceof Sprint3ServiceError
  ) {
    return jsonError(
      error.code,
      error.message,
      error.status,
      error.details
    );
  }

  console.error(`P2 admin catalog ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat memproses katalog Admin",
    500
  );
}

function parseOptionalBooleanQuery(value, field) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const normalized = String(value).trim().toLowerCase();

  if (["true", "1", "ya", "yes"].includes(normalized)) {
    return true;
  }

  if (["false", "0", "tidak", "no"].includes(normalized)) {
    return false;
  }

  throw new CatalogServiceError(`${field} harus true atau false`, {
    code: CATALOG_ERROR.INVALID_INPUT,
    status: 400,
  });
}

function getOptionalText(searchParams, names) {
  const value = getSearchParam(searchParams, names);
  return value ? String(value).trim() : null;
}

function fileResponse(result) {
  return new Response(new Uint8Array(result.buffer), {
    status: 200,
    headers: {
      "Content-Type": result.contentType,
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

// ============================================================
// RESTAURANTS
// ============================================================

export async function handleAdminListRestaurants(request) {
  try {
    const { supabaseClient } = await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams);
    const sort = parseSort(
      searchParams.get("sort"),
      RESTAURANT_SORTS,
      "name_asc"
    );

    const result = await listAdminRestaurants({
      supabaseClient,
      ...pagination,
      keyword: getOptionalText(searchParams, ["keyword", "q", "search"]),
      isActive: parseOptionalBooleanQuery(
        getSearchParam(searchParams, ["isActive"]),
        "isActive"
      ),
      sort,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list restaurants");
  }
}

export async function handleAdminCreateRestaurant(request) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await createRestaurant({ supabaseClient, body });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create restaurant");
  }
}

export async function handleAdminGetRestaurant(restaurantId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await getAdminRestaurant({
      supabaseClient,
      restaurantId: requiredString(restaurantId, "id", { maxLength: 64 }),
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "get restaurant");
  }
}

export async function handleAdminUpdateRestaurant(request, restaurantId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await updateRestaurant({
      supabaseClient,
      restaurantId,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update restaurant");
  }
}

export async function handleAdminDeleteRestaurant(restaurantId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await deleteRestaurant({
      supabaseClient,
      restaurantId,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete restaurant");
  }
}

// ============================================================
// CATEGORIES
// ============================================================

export async function handleAdminListCategories() {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await listAdminCategories({ supabaseClient });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list categories");
  }
}

export async function handleAdminCreateCategory(request) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await createCategory({ supabaseClient, body });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create category");
  }
}

export async function handleAdminGetCategory(categoryId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await getAdminCategory({ supabaseClient, categoryId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "get category");
  }
}

export async function handleAdminUpdateCategory(request, categoryId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await updateCategory({
      supabaseClient,
      categoryId,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update category");
  }
}

export async function handleAdminDeleteCategory(categoryId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await deleteCategory({ supabaseClient, categoryId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete category");
  }
}

// ============================================================
// PRODUCTS
// ============================================================

export async function handleAdminListProducts(request) {
  try {
    const { supabaseClient } = await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams);
    const sort = parseSort(
      searchParams.get("sort"),
      PRODUCT_SORTS,
      "name_asc"
    );

    const result = await listAdminProducts({
      supabaseClient,
      ...pagination,
      keyword: getOptionalText(searchParams, ["keyword", "q", "search"]),
      restaurantId: getOptionalText(searchParams, ["restaurantId"]),
      categoryId: getOptionalText(searchParams, ["categoryId"]),
      isActive: parseOptionalBooleanQuery(
        getSearchParam(searchParams, ["isActive"]),
        "isActive"
      ),
      sort,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list products");
  }
}

export async function handleAdminCreateProduct(request) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await createProduct({ supabaseClient, body });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create product");
  }
}

export async function handleAdminGetProduct(productId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await getAdminProduct({ supabaseClient, productId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "get product");
  }
}

export async function handleAdminUpdateProduct(request, productId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await updateProduct({
      supabaseClient,
      productId,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update product");
  }
}

export async function handleAdminDeleteProduct(productId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await deleteProduct({ supabaseClient, productId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete product");
  }
}

// ============================================================
// VARIANT GROUPS
// ============================================================

export async function handleAdminListVariantGroups(productId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const items = await listAdminVariantGroups({
      supabaseClient,
      productId,
    });
    return jsonOk({ items });
  } catch (error) {
    return toErrorResponse(error, "list variant groups");
  }
}

export async function handleAdminCreateVariantGroup(request, productId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await createVariantGroup({
      supabaseClient,
      productId,
      body,
    });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create variant group");
  }
}

export async function handleAdminUpdateVariantGroup(request, groupId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await updateVariantGroup({
      supabaseClient,
      groupId,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update variant group");
  }
}

export async function handleAdminDeleteVariantGroup(groupId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await deleteVariantGroup({ supabaseClient, groupId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete variant group");
  }
}

// ============================================================
// VARIANT OPTIONS
// ============================================================

export async function handleAdminListVariantOptions(groupId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const items = await listAdminVariantOptions({
      supabaseClient,
      groupId,
    });
    return jsonOk({ items });
  } catch (error) {
    return toErrorResponse(error, "list variant options");
  }
}

export async function handleAdminCreateVariantOption(request, groupId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await createVariantOption({
      supabaseClient,
      groupId,
      body,
    });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create variant option");
  }
}

export async function handleAdminUpdateVariantOption(request, optionId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await updateVariantOption({
      supabaseClient,
      optionId,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update variant option");
  }
}

export async function handleAdminDeleteVariantOption(optionId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await deleteVariantOption({ supabaseClient, optionId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete variant option");
  }
}

// ============================================================
// OFFERS, PRICES, AVAILABILITY
// ============================================================

export async function handleAdminListProductOffers(productId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await listAdminProductOffers({
      supabaseClient,
      productId,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list offers");
  }
}

export async function handleAdminCreateOffer(request, productId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await createOffer({
      supabaseClient,
      productId,
      body,
    });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create offer");
  }
}

export async function handleAdminGetOffer(offerId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await getAdminOffer({ supabaseClient, offerId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "get offer");
  }
}

export async function handleAdminUpdateOffer(request, offerId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await updateOffer({ supabaseClient, offerId, body });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update offer");
  }
}

export async function handleAdminDeleteOffer(offerId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const result = await deleteOffer({ supabaseClient, offerId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete offer");
  }
}

export async function handleAdminListOfferPrices(request, offerId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams, {
      defaultPageSize: 50,
      maxPageSize: 200,
    });

    const result = await listOfferPrices({
      supabaseClient,
      offerId,
      ...pagination,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list offer prices");
  }
}

export async function handleAdminAppendOfferPrice(request, offerId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await appendOfferPrice({ supabaseClient, offerId, body });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "append offer price");
  }
}

export async function handleAdminListOfferAvailability(request, offerId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams, {
      defaultPageSize: 50,
      maxPageSize: 200,
    });

    const result = await listOfferAvailability({
      supabaseClient,
      offerId,
      ...pagination,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list offer availability");
  }
}

export async function handleAdminAppendOfferAvailability(request, offerId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await appendOfferAvailability({
      supabaseClient,
      offerId,
      body,
    });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "append offer availability");
  }
}

export async function handleAdminListPlatforms() {
  try {
    const { supabaseClient } = await getAdminContext();
    const items = await listPlatforms(supabaseClient);
    return jsonOk({ items });
  } catch (error) {
    return toErrorResponse(error, "list platforms");
  }
}

// ============================================================
// SPRINT 3 P2: PLATFORM VARIANT PRICE + AVAILABILITY
// ============================================================

export async function handleAdminListVariantPrices(request, offerId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams, {
      defaultPageSize: 50,
      maxPageSize: 200,
    });

    const result = await listVariantPrices({
      supabaseClient,
      offerId,
      ...pagination,
      variantOptionId: getSearchParam(searchParams, [
        "variantOptionId",
        "optionId",
      ]),
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list platform variant prices");
  }
}

export async function handleAdminAppendVariantPrice(request, offerId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await appendVariantPrice({
      supabaseClient,
      offerId,
      body,
    });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "append platform variant price");
  }
}

export async function handleAdminListVariantAvailability(
  request,
  offerId
) {
  try {
    const { supabaseClient } = await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams, {
      defaultPageSize: 50,
      maxPageSize: 200,
    });

    const result = await listVariantAvailability({
      supabaseClient,
      offerId,
      ...pagination,
      variantOptionId: getSearchParam(searchParams, [
        "variantOptionId",
        "optionId",
      ]),
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(
      error,
      "list platform variant availability"
    );
  }
}

export async function handleAdminAppendVariantAvailability(
  request,
  offerId
) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await appendVariantAvailability({
      supabaseClient,
      offerId,
      body,
    });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(
      error,
      "append platform variant availability"
    );
  }
}

// ============================================================
// SPRINT 3 P2: CROSS-PLATFORM PRODUCT MAPPING
// ============================================================

export async function handleAdminListMappingSuggestions(request, productId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const result = await listMappingSuggestions({
      supabaseClient,
      productId,
      platform: getOptionalText(searchParams, ["platform", "platformCode"]),
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list mapping suggestions");
  }
}

export async function handleAdminConfirmMapping(request, productId) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await confirmProductMapping({
      supabaseClient,
      productId,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "confirm product mapping");
  }
}

// ============================================================
// IMPORT
// ============================================================

export async function handleAdminImportTemplate(request) {
  try {
    await getAdminContext();
    const searchParams = new URL(request.url).searchParams;
    const format = getSearchParam(searchParams, ["format", "type"]) ?? "csv";
    const result = await buildTemplate(format);
    return fileResponse(result);
  } catch (error) {
    return toErrorResponse(error, "download template");
  }
}

export async function handleAdminImportPreview(request) {
  try {
    const { supabaseClient } = await getAdminContext();

    let formData;

    try {
      formData = await request.formData();
    } catch {
      return jsonError(
        "INVALID_MULTIPART_FORM_DATA",
        "Request import harus menggunakan multipart/form-data",
        400
      );
    }

    const file = formData.get("file");
    const result = await previewImport({ supabaseClient, file });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "preview import");
  }
}

export async function handleAdminImportCommit(request) {
  try {
    const { supabaseClient } = await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await commitImport({ supabaseClient, body });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "commit import");
  }
}

export async function handleAdminImportErrorReport(request) {
  try {
    await getAdminContext();
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await buildErrorReport({
      rows: body?.rows,
      format: body?.format ?? "csv",
    });

    return fileResponse(result);
  } catch (error) {
    return toErrorResponse(error, "error report");
  }
}
