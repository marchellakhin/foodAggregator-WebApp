import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

export function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isEmpty(value) {
  return value === undefined || value === null || value === "";
}

function validationError(message, details) {
  return new CatalogServiceError(message, {
    code: CATALOG_ERROR.INVALID_INPUT,
    status: 400,
    details,
  });
}

export function requiredString(value, fieldName, { maxLength = 2000 } = {}) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw validationError(`${fieldName} wajib diisi`);
  }

  const normalized = value.trim();

  if (normalized.length > maxLength) {
    throw validationError(`${fieldName} maksimal ${maxLength} karakter`);
  }

  return normalized;
}

export function optionalString(value, fieldName, { maxLength = 10000 } = {}) {
  if (isEmpty(value)) {
    return null;
  }

  if (typeof value !== "string") {
    throw validationError(`${fieldName} harus berupa teks`);
  }

  const normalized = value.trim();

  if (normalized.length === 0) {
    return null;
  }

  if (normalized.length > maxLength) {
    throw validationError(`${fieldName} maksimal ${maxLength} karakter`);
  }

  return normalized;
}

export function optionalUrl(value, fieldName) {
  const normalized = optionalString(value, fieldName, { maxLength: 2048 });

  if (!normalized) {
    return null;
  }

  try {
    const url = new URL(normalized);

    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("unsupported protocol");
    }
  } catch {
    throw validationError(`${fieldName} harus berupa URL http/https yang valid`);
  }

  return normalized;
}

export function parseBoolean(value, fieldName) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number" && (value === 0 || value === 1)) {
    return value === 1;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();

    if (["true", "1", "ya", "yes", "y", "aktif"].includes(normalized)) {
      return true;
    }

    if (["false", "0", "tidak", "no", "n", "nonaktif"].includes(normalized)) {
      return false;
    }
  }

  throw validationError(`${fieldName} harus berupa boolean (true/false)`);
}

export function optionalBoolean(value, fieldName) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return parseBoolean(value, fieldName);
}

export function requiredInteger(value, fieldName, { min = 0, max = 2147483647 } = {}) {
  const parsed = typeof value === "number" ? value : Number(value);

  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw validationError(`${fieldName} harus berupa bilangan bulat ${min}-${max}`);
  }

  return parsed;
}

export function optionalInteger(value, fieldName, options = {}) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredInteger(value, fieldName, options);
}

export function requiredNumber(value, fieldName, { min = 0, max = 1_000_000_000_000 } = {}) {
  const parsed = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw validationError(`${fieldName} harus berupa angka ${min}-${max}`);
  }

  return Math.round(parsed * 100) / 100;
}

export function optionalNumber(value, fieldName, options = {}) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredNumber(value, fieldName, options);
}

export function requiredEnum(value, fieldName, allowedValues) {
  const normalized = requiredString(value, fieldName);

  if (!allowedValues.includes(normalized)) {
    throw validationError(
      `${fieldName} harus salah satu dari: ${allowedValues.join(", ")}`
    );
  }

  return normalized;
}

export function optionalEnum(value, fieldName, allowedValues) {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  return requiredEnum(value, fieldName, allowedValues);
}

export function requiredUuid(value, fieldName) {
  const normalized = requiredString(value, fieldName, { maxLength: 64 });

  if (!isUuid(normalized)) {
    throw validationError(`${fieldName} tidak valid`);
  }

  return normalized;
}

export function optionalUuid(value, fieldName) {
  if (isEmpty(value)) {
    return undefined;
  }

  return requiredUuid(value, fieldName);
}

export function normalizeSlug(value, fieldName = "slug") {
  const normalized = requiredString(value, fieldName, { maxLength: 120 }).toLowerCase();

  if (!SLUG_PATTERN.test(normalized)) {
    throw validationError(
      `${fieldName} hanya boleh berisi huruf kecil, angka, dan tanda hubung`
    );
  }

  return normalized;
}

export function optionalSlug(value, fieldName = "slug") {
  if (isEmpty(value)) {
    return undefined;
  }

  return normalizeSlug(value, fieldName);
}

/**
 * Membersihkan keyword agar tidak merusak sintaks filter PostgREST `.or()`.
 * Pencarian tetap case-insensitive dan mendukung spasi.
 */
export function sanitizeSearchTerm(value) {
  if (value === undefined || value === null) {
    return "";
  }

  return String(value)
    .replace(/[%_,()*\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export function parsePagination(searchParams, options = {}) {
  const defaultPageSize = options.defaultPageSize ?? DEFAULT_PAGE_SIZE;
  const maxPageSize = options.maxPageSize ?? MAX_PAGE_SIZE;

  const rawPage = searchParams.get?.("page") ?? searchParams.page;
  const rawPageSize = searchParams.get?.("pageSize") ?? searchParams.pageSize;

  const page = rawPage === undefined || rawPage === null || rawPage === ""
    ? 1
    : Number(rawPage);

  const pageSize = rawPageSize === undefined || rawPageSize === null || rawPageSize === ""
    ? defaultPageSize
    : Number(rawPageSize);

  if (!Number.isInteger(page) || page < 1) {
    throw new CatalogServiceError("Parameter page harus bilangan bulat >= 1", {
      code: CATALOG_ERROR.INVALID_PAGINATION,
      status: 400,
    });
  }

  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > maxPageSize) {
    throw new CatalogServiceError(
      `Parameter pageSize harus bilangan bulat 1-${maxPageSize}`,
      { code: CATALOG_ERROR.INVALID_PAGINATION, status: 400 }
    );
  }

  const from = (page - 1) * pageSize;

  return {
    page,
    pageSize,
    from,
    to: from + pageSize - 1,
  };
}

export function parseSort(value, allowedSorts, defaultSort) {
  if (isEmpty(value)) {
    return defaultSort;
  }

  const normalized = String(value).trim().toLowerCase();

  if (!allowedSorts.includes(normalized)) {
    throw new CatalogServiceError(
      `Parameter sort harus salah satu dari: ${allowedSorts.join(", ")}`,
      { code: CATALOG_ERROR.INVALID_SORT, status: 400 }
    );
  }

  return normalized;
}

export function getSearchParam(searchParams, names) {
  for (const name of names) {
    const value = searchParams.get?.(name);

    if (value !== undefined && value !== null && value !== "") {
      return value;
    }
  }

  return null;
}
