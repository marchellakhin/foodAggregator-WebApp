import { CatalogServiceError } from "../errors.js";
import { buildCsv, parseCsv } from "./csv.js";
import {
  findDuplicateCandidates,
  findDuplicateProduct,
  normalizeText,
  restaurantMatchKey,
} from "./duplicates.js";
import {
  AVAILABILITY_VALUES,
  IMPORT_COLUMNS,
  REPORT_META_COLUMNS,
  REQUIRED_COLUMN_KEYS,
  TEMPLATE_HEADERS,
  buildTemplateRow,
} from "./schema.js";
import { rowValuesToCells, validateImportRows } from "./validate.js";
import { XLSX_MIME, buildXlsx, parseXlsx } from "./xlsx.js";

export const IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 5000;
export const IMPORT_MODES = ["valid_only", "all_or_nothing"];
export const DUPLICATE_ACTIONS = ["update", "skip"];

const CSV_MIME_TYPES = new Set([
  "text/csv",
  "application/csv",
  "text/plain",
  "application/vnd.ms-excel",
]);

const XLSX_MIME_TYPES = new Set([XLSX_MIME, "application/octet-stream"]);

const PLATFORM_CODES = ["gofood", "grabfood"];

function importError(code, message, status = 400, details) {
  return new CatalogServiceError(message, { code, status, details });
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertSupabase(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw importError(
      "IMPORT_DATABASE_UNAVAILABLE",
      "Supabase client tidak tersedia",
      500
    );
  }
}

function normalizeFormat(format) {
  const normalized = String(format ?? "csv").trim().toLowerCase();

  if (!["csv", "xlsx"].includes(normalized)) {
    throw importError(
      "INVALID_IMPORT_FORMAT",
      "Format harus csv atau xlsx"
    );
  }

  return normalized;
}

export async function buildTemplate(format = "csv") {
  const normalizedFormat = normalizeFormat(format);
  const row = buildTemplateRow();

  if (normalizedFormat === "xlsx") {
    return {
      filename: "BiteNByte-catalog-import-template.xlsx",
      contentType: XLSX_MIME,
      buffer: await buildXlsx(TEMPLATE_HEADERS, [row], "Template"),
    };
  }

  return {
    filename: "BiteNByte-catalog-import-template.csv",
    contentType: "text/csv; charset=utf-8",
    buffer: Buffer.from(
      `\uFEFF${buildCsv([TEMPLATE_HEADERS, row])}`,
      "utf8"
    ),
  };
}

function getFileExtension(file) {
  const name = String(file?.name ?? "");
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

export function assertImportFile(file) {
  if (
    !file ||
    typeof file !== "object" ||
    typeof file.arrayBuffer !== "function"
  ) {
    throw importError(
      "INVALID_IMPORT_FILE",
      "File import wajib dikirim pada field `file`"
    );
  }

  const extension = getFileExtension(file);
  const size = Number(file.size ?? 0);
  const mimeType = String(file.type ?? "").toLowerCase();

  if (!["csv", "xlsx"].includes(extension)) {
    throw importError(
      "INVALID_IMPORT_FILE_TYPE",
      "File harus berekstensi .csv atau .xlsx"
    );
  }

  if (!Number.isFinite(size) || size <= 0) {
    throw importError("INVALID_IMPORT_FILE", "File import kosong");
  }

  if (size > IMPORT_MAX_FILE_BYTES) {
    throw importError(
      "IMPORT_FILE_TOO_LARGE",
      `Ukuran file maksimal ${Math.floor(IMPORT_MAX_FILE_BYTES / (1024 * 1024))} MB`
    );
  }

  if (mimeType) {
    const allowed =
      extension === "csv" ? CSV_MIME_TYPES : XLSX_MIME_TYPES;

    if (!allowed.has(mimeType) && mimeType !== "") {
      throw importError(
        "INVALID_IMPORT_FILE_TYPE",
        `Tipe file tidak sesuai untuk .${extension}`
      );
    }
  }

  return { extension, size, mimeType, name: file.name };
}

async function readImportFile(file) {
  const { extension } = assertImportFile(file);
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (extension === "xlsx") {
    const parsed = await parseXlsx(buffer, { maxRows: IMPORT_MAX_ROWS });

    if (parsed.rows.length > IMPORT_MAX_ROWS) {
      throw importError(
        "IMPORT_TOO_MANY_ROWS",
        `Maksimal ${IMPORT_MAX_ROWS} baris per import`
      );
    }

    return parsed;
  }

  const parsed = parseCsv(buffer.toString("utf8"));

  if (parsed.rows.length > IMPORT_MAX_ROWS) {
    throw importError(
      "IMPORT_TOO_MANY_ROWS",
      `Maksimal ${IMPORT_MAX_ROWS} baris per import`
    );
  }

  return parsed;
}

async function fetchExistingRestaurants(supabaseClient) {
  const { data, error } = await supabaseClient
    .from("restaurants")
    .select("id,name,address,is_active")
    .order("name", { ascending: true })
    .limit(5000);

  if (error) {
    throw importError(
      "IMPORT_REFERENCE_FETCH_FAILED",
      "Gagal membaca data restoran yang sudah ada",
      500,
      { supabaseCode: error.code }
    );
  }

  return data ?? [];
}

async function fetchExistingCategories(supabaseClient) {
  const { data, error } = await supabaseClient
    .from("categories")
    .select("id,name,description")
    .order("name", { ascending: true })
    .limit(5000);

  if (error) {
    throw importError(
      "IMPORT_REFERENCE_FETCH_FAILED",
      "Gagal membaca data kategori yang sudah ada",
      500,
      { supabaseCode: error.code }
    );
  }

  return data ?? [];
}

async function fetchProductsForRestaurants(supabaseClient, restaurantIds) {
  if (restaurantIds.length === 0) {
    return [];
  }

  const { data, error } = await supabaseClient
    .from("products")
    .select("id,restaurant_id,name")
    .in("restaurant_id", restaurantIds)
    .limit(5000);

  if (error) {
    throw importError(
      "IMPORT_REFERENCE_FETCH_FAILED",
      "Gagal membaca data produk yang sudah ada",
      500,
      { supabaseCode: error.code }
    );
  }

  return data ?? [];
}

function buildCategoryMap(categories) {
  const map = new Map();

  for (const category of categories ?? []) {
    map.set(normalizeText(category.name), category);
  }

  return map;
}

function countRows(rows) {
  const summary = {
    totalRows: rows.length,
    validRows: 0,
    invalidRows: 0,
    duplicateRows: 0,
    warningRows: 0,
  };

  for (const row of rows) {
    if (row.status === "invalid") {
      summary.invalidRows += 1;
    } else if (row.status === "duplicate") {
      summary.duplicateRows += 1;
    } else {
      summary.validRows += 1;
    }

    if (row.warnings.length > 0) {
      summary.warningRows += 1;
    }
  }

  return summary;
}

/**
 * Menganalisis baris import tanpa menulis ke database.
 */
export async function analyzeImportRows({ supabaseClient, headers, rows }) {
  assertSupabase(supabaseClient);

  const validation = validateImportRows({ headers, rows });
  const [existingRestaurants, existingCategories] = await Promise.all([
    fetchExistingRestaurants(supabaseClient),
    fetchExistingCategories(supabaseClient),
  ]);

  const categoryMap = buildCategoryMap(existingCategories);

  const analyzedRows = validation.rows.map((row) => {
    const candidates = findDuplicateCandidates(
      row.values,
      existingRestaurants
    );

    return {
      rowNumber: row.rowNumber,
      status:
        row.errors.length > 0
          ? "invalid"
          : candidates.length > 0
            ? "duplicate"
            : "valid",
      values: row.values,
      provided: row.provided,
      errors: row.errors,
      warnings: [],
      candidates,
      suggestedAction: candidates.length > 0 ? "skip" : null,
      productDuplicate: null,
    };
  });

  const matchedRestaurantIds = [
    ...new Set(
      analyzedRows
        .map((row) => row.candidates[0]?.restaurantId)
        .filter(Boolean)
    ),
  ];

  const existingProducts = await fetchProductsForRestaurants(
    supabaseClient,
    matchedRestaurantIds
  );

  const productsByRestaurant = new Map();

  for (const product of existingProducts) {
    if (!productsByRestaurant.has(product.restaurant_id)) {
      productsByRestaurant.set(product.restaurant_id, []);
    }

    productsByRestaurant.get(product.restaurant_id).push(product);
  }

  const fileProducts = new Map();

  for (const row of analyzedRows) {
    const category = row.values.category_name
      ? categoryMap.get(normalizeText(row.values.category_name)) ?? null
      : null;

    row.category = category
      ? { id: category.id, name: category.name }
      : null;

    if (row.candidates.length > 0) {
      const restaurantId = row.candidates[0].restaurantId;
      row.productDuplicate = findDuplicateProduct(
        row.values,
        productsByRestaurant.get(restaurantId) ?? []
      );

      if (row.productDuplicate) {
        row.warnings.push({
          code: "DUPLICATE_PRODUCT",
          message:
            "Produk dengan nama sama sudah ada di restoran ini dan akan diperbarui jika Admin memilih update.",
        });
      }
    }

    const key = row.candidates.length
      ? `existing:${row.candidates[0].restaurantId}`
      : `new:${restaurantMatchKey(
          row.values.restaurant_name,
          row.values.restaurant_address
        )}`;

    row.restaurantKey = key;

    if (!row.values.product_name) {
      continue;
    }

    const productKey = `${key}|${normalizeText(row.values.product_name)}`;

    if (row.errors.length > 0) {
      continue;
    }

    if (fileProducts.has(productKey)) {
      const firstRow = fileProducts.get(productKey);
      row.warnings.push({
        code: "DUPLICATE_PRODUCT_IN_FILE",
        message: `Produk yang sama juga muncul pada baris ${firstRow}. Baris ini akan dilewati saat commit.`,
      });
      row.duplicateProductInFile = firstRow;
    } else {
      fileProducts.set(productKey, row.rowNumber);
    }
  }

  return {
    headerAnalysis: validation.headerAnalysis,
    headerWarnings: validation.warnings,
    rows: analyzedRows,
    summary: countRows(analyzedRows),
    existingCategories,
    categoryMap,
  };
}

export async function previewImport({ supabaseClient, file }) {
  const { headers, rows } = await readImportFile(file);
  const analysis = await analyzeImportRows({
    supabaseClient,
    headers,
    rows,
  });

  return {
    summary: analysis.summary,
    columns: {
      required: REQUIRED_COLUMN_KEYS,
      optional: IMPORT_COLUMNS.filter((column) => !column.required).map(
        (column) => column.key
      ),
      definitions: IMPORT_COLUMNS.map((column) => ({
        key: column.key,
        label: column.label,
        required: Boolean(column.required),
        type: column.type,
        description: column.description,
        example: column.example ?? "",
      })),
    },
    warnings: analysis.headerWarnings,
    rows: analysis.rows,
  };
}

function normalizeDuplicateActions(duplicateActions) {
  const normalized = new Map();

  if (duplicateActions === undefined || duplicateActions === null) {
    return normalized;
  }

  if (Array.isArray(duplicateActions)) {
    for (const item of duplicateActions) {
      if (!isPlainObject(item)) {
        throw importError(
          "INVALID_DUPLICATE_ACTION",
          "duplicateActions harus berisi object { rowNumber, action }"
        );
      }

      normalized.set(String(item.rowNumber), item.action);
    }
  } else if (isPlainObject(duplicateActions)) {
    for (const [rowNumber, action] of Object.entries(duplicateActions)) {
      normalized.set(String(rowNumber), action);
    }
  } else {
    throw importError(
      "INVALID_DUPLICATE_ACTION",
      "duplicateActions harus berupa object atau array"
    );
  }

  for (const [rowNumber, action] of normalized.entries()) {
    if (!DUPLICATE_ACTIONS.includes(action)) {
      throw importError(
        "INVALID_DUPLICATE_ACTION",
        `Aksi untuk baris ${rowNumber} harus update atau skip`
      );
    }
  }

  return normalized;
}

function normalizeCommitRows(body) {
  if (!Array.isArray(body?.rows) || body.rows.length === 0) {
    throw importError(
      "INVALID_IMPORT_COMMIT",
      "rows wajib berisi hasil preview yang akan di-commit"
    );
  }

  return body.rows.map((row, index) => {
    const rowNumber = Number(row?.rowNumber ?? index + 2);

    if (!Number.isInteger(rowNumber) || rowNumber < 2) {
      throw importError(
        "INVALID_IMPORT_COMMIT",
        "rowNumber pada rows tidak valid"
      );
    }

    const values = row?.values;

    if (!isPlainObject(values)) {
      throw importError(
        "INVALID_IMPORT_COMMIT",
        `values pada baris ${rowNumber} tidak valid`
      );
    }

    return {
      rowNumber,
      cells: rowValuesToCells(values),
    };
  });
}

function buildRestaurantPayload(row, matchedRestaurant) {
  const values = row.values;
  const provided = new Set(row.provided);
  const action = matchedRestaurant ? "update" : "create";

  const restaurant = {
    action,
    id: matchedRestaurant?.id ?? null,
    name: values.restaurant_name,
    address: values.restaurant_address ?? null,
    description: values.restaurant_description ?? null,
    imageUrl: values.restaurant_image_url ?? null,
    isActive:
      values.restaurant_is_active === null ||
      values.restaurant_is_active === undefined
        ? true
        : values.restaurant_is_active,
    patch: {},
  };

  if (action === "update") {
    if (provided.has("restaurant_name")) {
      restaurant.patch.name = values.restaurant_name;
    }

    if (provided.has("restaurant_address")) {
      restaurant.patch.address = values.restaurant_address;
    }

    if (provided.has("restaurant_description")) {
      restaurant.patch.description = values.restaurant_description;
    }

    if (provided.has("restaurant_image_url")) {
      restaurant.patch.imageUrl = values.restaurant_image_url;
    }

    if (provided.has("restaurant_is_active")) {
      restaurant.patch.isActive = values.restaurant_is_active;
    }
  }

  return restaurant;
}

function buildProductPayload(row, existingProduct) {
  const values = row.values;
  const provided = new Set(row.provided);
  const action = existingProduct ? "update" : "create";

  const product = {
    action,
    id: existingProduct?.productId ?? null,
    name: values.product_name,
    description: values.product_description ?? null,
    imageUrl: values.product_image_url ?? null,
    isActive:
      values.product_is_active === null ||
      values.product_is_active === undefined
        ? true
        : values.product_is_active,
    patch: {},
  };

  if (action === "update") {
    if (provided.has("product_name")) {
      product.patch.name = values.product_name;
    }

    if (provided.has("product_description")) {
      product.patch.description = values.product_description;
    }

    if (provided.has("product_image_url")) {
      product.patch.imageUrl = values.product_image_url;
    }

    if (provided.has("product_is_active")) {
      product.patch.isActive = values.product_is_active;
    }
  }

  return product;
}

function buildOfferPayload(values, providedSet, platformCode) {
  const externalKey = `${platformCode}_external_product_id`;
  const urlKey = `${platformCode}_product_url`;
  const priceKey = `${platformCode}_price`;
  const availabilityKey = `${platformCode}_availability`;
  const activeKey = `${platformCode}_is_active`;

  const hasAny = [externalKey, urlKey, priceKey, availabilityKey, activeKey].some(
    (key) => providedSet.has(key)
  );

  if (!hasAny) {
    return null;
  }

  const patch = {};

  if (providedSet.has(externalKey)) {
    patch.externalProductId = values[externalKey];
  }

  if (providedSet.has(urlKey)) {
    patch.productUrl = values[urlKey];
  }

  if (providedSet.has(activeKey)) {
    patch.isActive = values[activeKey];
  }

  return {
    platformCode,
    externalProductId: providedSet.has(externalKey)
      ? values[externalKey]
      : null,
    productUrl: providedSet.has(urlKey) ? values[urlKey] : null,
    isActive: providedSet.has(activeKey) ? values[activeKey] : true,
    patch,
    price: providedSet.has(priceKey) ? values[priceKey] : null,
    currency: "IDR",
    availability: providedSet.has(availabilityKey)
      ? values[availabilityKey]
      : null,
    sourceType: "import",
  };
}

function buildCommitPayload({ rows, duplicateActions, mode }) {
  if (!IMPORT_MODES.includes(mode)) {
    throw importError(
      "INVALID_IMPORT_MODE",
      "Mode commit harus valid_only atau all_or_nothing"
    );
  }

  const commitRows = [];
  const results = [];
  const invalidRows = [];
  const unresolvedDuplicates = [];
  const fileProductKeys = new Set();

  for (const row of rows) {
    if (row.errors.length > 0) {
      invalidRows.push({ rowNumber: row.rowNumber, errors: row.errors });
      results.push({
        rowNumber: row.rowNumber,
        status: "skipped_invalid",
        errors: row.errors,
      });
      continue;
    }

    if (row.duplicateProductInFile) {
      results.push({
        rowNumber: row.rowNumber,
        status: "skipped_duplicate_product",
        message: `Produk duplikat dalam file; baris pertama di baris ${row.duplicateProductInFile}`,
      });
      continue;
    }

    const duplicateAction = duplicateActions.get(String(row.rowNumber));
    const matchedRestaurant = row.candidates[0]
      ? {
          id: row.candidates[0].restaurantId,
          name: row.candidates[0].name,
          address: row.candidates[0].address,
        }
      : null;

    if (matchedRestaurant && !duplicateAction) {
      unresolvedDuplicates.push({
        rowNumber: row.rowNumber,
        candidates: row.candidates,
      });
      results.push({
        rowNumber: row.rowNumber,
        status: "skipped_duplicate_unresolved",
        message:
          "Kandidat duplikat belum diputuskan; pilih update atau skip.",
        candidates: row.candidates,
      });
      continue;
    }

    if (matchedRestaurant && duplicateAction === "skip") {
      results.push({
        rowNumber: row.rowNumber,
        status: "skipped_duplicate",
        restaurantId: matchedRestaurant.id,
      });
      continue;
    }

    const restaurant = buildRestaurantPayload(row, matchedRestaurant);
    const product = buildProductPayload(row, row.productDuplicate);
    const providedSet = new Set(row.provided);

    const productKey = `${row.restaurantKey}|${normalizeText(
      row.values.product_name
    )}`;

    if (fileProductKeys.has(productKey)) {
      results.push({
        rowNumber: row.rowNumber,
        status: "skipped_duplicate_product",
        message: "Produk duplikat dalam file.",
      });
      continue;
    }

    fileProductKeys.add(productKey);

    const offers = PLATFORM_CODES.map((code) =>
      buildOfferPayload(row.values, providedSet, code)
    ).filter(Boolean);

    const category = row.values.category_name
      ? {
          id: row.category?.id ?? null,
          name: row.values.category_name,
          description: providedSet.has("category_description")
            ? row.values.category_description
            : null,
        }
      : null;

    commitRows.push({
      rowNumber: row.rowNumber,
      restaurantKey: row.restaurantKey,
      restaurant,
      category,
      product,
      offers,
    });

    results.push({
      rowNumber: row.rowNumber,
      status:
        restaurant.action === "update" || product.action === "update"
          ? "updated"
          : "created",
      restaurantAction: restaurant.action,
      productAction: product.action,
    });
  }

  if (mode === "all_or_nothing" && invalidRows.length > 0) {
    throw importError(
      "IMPORT_VALIDATION_FAILED",
      "Import dibatalkan karena ada baris tidak valid",
      400,
      { invalidRows }
    );
  }

  if (mode === "all_or_nothing" && unresolvedDuplicates.length > 0) {
    throw importError(
      "IMPORT_DUPLICATE_UNRESOLVED",
      "Import dibatalkan karena kandidat duplikat belum diputuskan",
      400,
      { duplicateRows: unresolvedDuplicates }
    );
  }

  return { commitRows, results };
}

export async function commitImport({ supabaseClient, body }) {
  assertSupabase(supabaseClient);

  if (!isPlainObject(body)) {
    throw importError("INVALID_IMPORT_COMMIT", "Body commit tidak valid");
  }

  const mode = String(body.mode ?? "valid_only").trim();
  const duplicateActions = normalizeDuplicateActions(body.duplicateActions);
  const commitInputRows = normalizeCommitRows(body);

  const analysis = await analyzeImportRows({
    supabaseClient,
    headers: TEMPLATE_HEADERS,
    rows: commitInputRows,
  });

  const { commitRows, results } = buildCommitPayload({
    rows: analysis.rows,
    duplicateActions,
    mode,
  });

  if (commitRows.length === 0) {
    return {
      summary: {
        createdRestaurants: 0,
        updatedRestaurants: 0,
        createdCategories: 0,
        createdProducts: 0,
        updatedProducts: 0,
        createdOffers: 0,
        updatedOffers: 0,
        priceRecords: 0,
        availabilityRecords: 0,
        processedRows: 0,
      },
      results,
    };
  }

  if (typeof supabaseClient.rpc !== "function") {
    throw importError(
      "IMPORT_DATABASE_UNAVAILABLE",
      "RPC commit katalog tidak tersedia",
      500
    );
  }

  const { data, error } = await supabaseClient.rpc("commit_catalog_import", {
    p_rows: commitRows,
    p_mode: mode,
  });

  if (error) {
    const code = error.code;

    if (code === "42501" || code === "28000") {
      throw importError("FORBIDDEN", "Akses khusus Admin", 403);
    }

    if (code === "42P01" || code === "42883" || code === "42703") {
      throw importError(
        "CATALOG_SCHEMA_OUTDATED",
        "Fungsi commit import belum tersedia. Terapkan migration 006.",
        503,
        { supabaseCode: code }
      );
    }

    if (code === "23503") {
      throw importError(
        "INVALID_REFERENCE",
        "Referensi data pada file import tidak ditemukan",
        400
      );
    }

    if (code === "23505") {
      throw importError(
        "DUPLICATE_DATA",
        "Data import melanggar nilai unik database",
        409
      );
    }

    if (["23514", "22023", "22P02"].includes(code)) {
      throw importError(
        "VALIDATION_ERROR",
        "Data import tidak lolos validasi database",
        400
      );
    }

    throw importError(
      "IMPORT_COMMIT_FAILED",
      "Import gagal dan seluruh perubahan dibatalkan",
      500,
      { supabaseCode: code }
    );
  }

  return {
    summary: data ?? {},
    results,
  };
}

export function buildErrorReport({ rows, format = "csv" }) {
  const normalizedFormat = normalizeFormat(format);

  if (!Array.isArray(rows)) {
    throw importError(
      "INVALID_IMPORT_REPORT",
      "rows untuk laporan error tidak valid"
    );
  }

  const problematicRows = rows.filter(
    (row) =>
      (row.errors && row.errors.length > 0) ||
      (row.warnings && row.warnings.length > 0) ||
      (row.status && String(row.status).startsWith("skipped"))
  );

  const matrix = [
    [...TEMPLATE_HEADERS, ...REPORT_META_COLUMNS],
    ...problematicRows.map((row) => [
      ...rowValuesToCells(row.values ?? {}),
      row.rowNumber ?? "",
      row.status ?? "",
      (row.errors ?? [])
        .map((error) => `${error.field}: ${error.message}`)
        .join(" | "),
      (row.warnings ?? [])
        .map((warning) => warning.message)
        .join(" | "),
    ]),
  ];

  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\..+$/, "");

  if (normalizedFormat === "xlsx") {
    return buildXlsx(
      matrix[0],
      matrix.slice(1),
      "Laporan Error"
    ).then((buffer) => ({
      filename: `BiteNByte-import-errors-${stamp}.xlsx`,
      contentType: XLSX_MIME,
      buffer,
    }));
  }

  return Promise.resolve({
    filename: `BiteNByte-import-errors-${stamp}.csv`,
    contentType: "text/csv; charset=utf-8",
    buffer: Buffer.from(`\uFEFF${buildCsv(matrix)}`, "utf8"),
  });
}

export function getImportReference() {
  return {
    columns: IMPORT_COLUMNS,
    requiredColumns: REQUIRED_COLUMN_KEYS,
    availabilityValues: AVAILABILITY_VALUES,
    modes: IMPORT_MODES,
    duplicateActions: DUPLICATE_ACTIONS,
    maxFileBytes: IMPORT_MAX_FILE_BYTES,
    maxRows: IMPORT_MAX_ROWS,
  };
}
