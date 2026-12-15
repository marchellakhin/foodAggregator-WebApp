import { CatalogServiceError, CATALOG_ERROR } from "../catalog/errors.js";
import { isEmpty, requiredNumber } from "../catalog/validation.js";

export function hasOwnProperty(object, key) {
  return Object.prototype.hasOwnProperty.call(object ?? {}, key);
}

function invalid(message) {
  return new CatalogServiceError(message, {
    code: CATALOG_ERROR.INVALID_INPUT,
    status: 400,
  });
}

export function toNullableCoordinate(value, fieldName, min, max) {
  if (isEmpty(value)) {
    return null;
  }

  const parsed = requiredNumber(value, fieldName, { min, max });
  return Math.round(parsed * 1_000_000) / 1_000_000;
}

export function optionalIsoDate(value, fieldName) {
  if (isEmpty(value)) {
    return null;
  }

  if (typeof value !== "string") {
    throw invalid(`${fieldName} harus berupa tanggal ISO 8601`);
  }

  const timestamp = Date.parse(value);

  if (!Number.isFinite(timestamp)) {
    throw invalid(`${fieldName} harus berupa tanggal ISO 8601`);
  }

  return new Date(timestamp).toISOString();
}

export function requiredIsoDate(value, fieldName) {
  const normalized = optionalIsoDate(value, fieldName);

  if (!normalized) {
    throw invalid(`${fieldName} wajib diisi`);
  }

  return normalized;
}

export function optionalTextArray(value, fieldName, { maxItems = 20 } = {}) {
  if (isEmpty(value)) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw invalid(`${fieldName} harus berupa array`);
  }

  if (value.length > maxItems) {
    throw invalid(`${fieldName} maksimal ${maxItems} item`);
  }

  return value;
}
