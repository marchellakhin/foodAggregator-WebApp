export class CatalogServiceError extends Error {
  constructor(message, { code = "CATALOG_ERROR", status = 400, cause, details } = {}) {
    super(message);
    this.name = "CatalogServiceError";
    this.code = code;
    this.status = status;

    if (cause) {
      this.cause = cause;
    }

    if (details !== undefined) {
      this.details = details;
    }
  }
}

export const CATALOG_ERROR = {
  INVALID_INPUT: "INVALID_INPUT",
  INVALID_PAGINATION: "INVALID_PAGINATION",
  INVALID_SORT: "INVALID_SORT",
  NOT_FOUND: "NOT_FOUND",
  RESTAURANT_NOT_FOUND: "RESTAURANT_NOT_FOUND",
  PRODUCT_NOT_FOUND: "PRODUCT_NOT_FOUND",
  CATEGORY_NOT_FOUND: "CATEGORY_NOT_FOUND",
  VARIANT_GROUP_NOT_FOUND: "VARIANT_GROUP_NOT_FOUND",
  VARIANT_OPTION_NOT_FOUND: "VARIANT_OPTION_NOT_FOUND",
  OFFER_NOT_FOUND: "OFFER_NOT_FOUND",
  INVALID_REFERENCE: "INVALID_REFERENCE",
  DUPLICATE_SLUG: "DUPLICATE_SLUG",
  CATEGORY_EXISTS: "CATEGORY_EXISTS",
  OFFER_EXISTS: "OFFER_EXISTS",
  CATALOG_FETCH_FAILED: "CATALOG_FETCH_FAILED",
  CATALOG_WRITE_FAILED: "CATALOG_WRITE_FAILED",
  CATALOG_SCHEMA_OUTDATED: "CATALOG_SCHEMA_OUTDATED",
};
