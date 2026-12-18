import { CatalogServiceError } from "../errors.js";
import {
  AVAILABILITY_VALUES,
  IGNORED_IMPORT_COLUMNS,
  IMPORT_COLUMNS,
  REQUIRED_COLUMN_KEYS,
  canonicalizeHeader,
  normalizeHeader,
} from "./schema.js";

const IMPORT_COLUMN_KEYS = new Set(IMPORT_COLUMNS.map((column) => column.key));

const COLUMN_BY_KEY = new Map(
  IMPORT_COLUMNS.map((column) => [column.key, column])
);

function makeIssue(field, code, message) {
  return { field, code, message };
}

function parseImportBoolean(value) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number" && (value === 0 || value === 1)) {
    return value === 1;
  }

  const normalized = String(value ?? "").trim().toLowerCase();

  if (["true", "1", "ya", "yes", "y", "aktif"].includes(normalized)) {
    return true;
  }

  if (["false", "0", "tidak", "no", "n", "nonaktif"].includes(normalized)) {
    return false;
  }

  return undefined;
}

function parsePrice(value) {
  const normalized = String(value ?? "").replace(/\s+/g, "").replace(",", ".");
  const parsed = Number(normalized);

  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1_000_000_000_000) {
    return undefined;
  }

  return Math.round(parsed * 100) / 100;
}

export function analyzeHeaders(headers) {
  const columns = [];
  const seen = new Set();
  const duplicateHeaders = [];
  const unknownHeaders = [];

  headers.forEach((header, index) => {
    const canonical = canonicalizeHeader(header);

    if (!canonical) {
      return;
    }

    if (IGNORED_IMPORT_COLUMNS.has(canonical)) {
      return;
    }

    if (!IMPORT_COLUMN_KEYS.has(canonical)) {
      unknownHeaders.push(String(header ?? "").trim());
      return;
    }

    if (seen.has(canonical)) {
      duplicateHeaders.push(String(header ?? "").trim());
      return;
    }

    seen.add(canonical);
    columns.push({ key: canonical, index, header: String(header ?? "").trim() });
  });

  const missingRequired = REQUIRED_COLUMN_KEYS.filter(
    (key) => !seen.has(key)
  );

  return {
    columns,
    duplicateHeaders,
    unknownHeaders,
    missingRequired,
  };
}

export function assertValidHeaders(headers) {
  if (!Array.isArray(headers) || headers.length === 0) {
    throw new CatalogServiceError("File import tidak memiliki header", {
      code: "IMPORT_HEADER_INVALID",
      status: 400,
      details: { message: "Header baris pertama wajib berisi nama kolom." },
    });
  }

  const analysis = analyzeHeaders(headers);

  if (analysis.missingRequired.length > 0 || analysis.duplicateHeaders.length > 0) {
    throw new CatalogServiceError("Header file import tidak valid", {
      code: "IMPORT_HEADER_INVALID",
      status: 400,
      details: {
        missingRequired: analysis.missingRequired,
        duplicateHeaders: analysis.duplicateHeaders,
      },
    });
  }

  if (analysis.columns.length === 0) {
    throw new CatalogServiceError(
      "File import tidak memiliki kolom katalog yang dikenali",
      {
        code: "IMPORT_HEADER_INVALID",
        status: 400,
        details: { unknownHeaders: analysis.unknownHeaders },
      }
    );
  }

  return analysis;
}

function valueAtCell(headerAnalysis, cells, key) {
  const column = headerAnalysis.columns.find((item) => item.key === key);

  if (!column) {
    return "";
  }

  return cells[column.index] ?? "";
}

function validateText(value, column, errors, provided) {
  if (value === undefined || value === null || String(value).trim() === "") {
    if (column.required) {
      errors.push(makeIssue(column.key, "REQUIRED", `${column.label} wajib diisi`));
    }

    return null;
  }

  const normalized = String(value).trim();

  if (column.maxLength && normalized.length > column.maxLength) {
    errors.push(
      makeIssue(
        column.key,
        "TOO_LONG",
        `${column.label} maksimal ${column.maxLength} karakter`
      )
    );
  }

  provided.add(column.key);
  return normalized;
}

function validateUrl(value, column, errors, provided) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }

  const normalized = String(value).trim();

  try {
    const url = new URL(normalized);

    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("unsupported protocol");
    }
  } catch {
    errors.push(
      makeIssue(column.key, "INVALID_URL", `${column.label} harus URL http/https`)
    );
    return null;
  }

  provided.add(column.key);
  return normalized;
}

function validateBoolean(value, column, errors, provided) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }

  const parsed = parseImportBoolean(value);

  if (parsed === undefined) {
    errors.push(
      makeIssue(column.key, "INVALID_BOOLEAN", `${column.label} harus true/false`)
    );
    return null;
  }

  provided.add(column.key);
  return parsed;
}

function validatePrice(value, column, errors, provided) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }

  const parsed = parsePrice(value);

  if (parsed === undefined) {
    errors.push(
      makeIssue(column.key, "INVALID_PRICE", `${column.label} harus angka >= 0`)
    );
    return null;
  }

  provided.add(column.key);
  return parsed;
}

function validateAvailability(value, column, errors, provided) {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }

  const normalized = String(value).trim().toLowerCase();

  if (!AVAILABILITY_VALUES.includes(normalized)) {
    errors.push(
      makeIssue(
        column.key,
        "INVALID_AVAILABILITY",
        `${column.label} harus salah satu dari: ${AVAILABILITY_VALUES.join(", ")}`
      )
    );
    return null;
  }

  provided.add(column.key);
  return normalized;
}

export function validateImportRow({ rowNumber, cells, headerAnalysis }) {
  const errors = [];
  const provided = new Set();
  const values = {};

  for (const column of IMPORT_COLUMNS) {
    const rawValue = valueAtCell(headerAnalysis, cells, column.key);

    switch (column.type) {
      case "boolean":
        values[column.key] = validateBoolean(
          rawValue,
          column,
          errors,
          provided
        );
        break;
      case "price":
        values[column.key] = validatePrice(rawValue, column, errors, provided);
        break;
      case "availability":
        values[column.key] = validateAvailability(
          rawValue,
          column,
          errors,
          provided
        );
        break;
      case "url":
        values[column.key] = validateUrl(rawValue, column, errors, provided);
        break;
      case "text":
      default:
        values[column.key] = validateText(
          rawValue,
          column,
          errors,
          provided
        );
        break;
    }
  }

  return {
    rowNumber,
    values,
    provided: [...provided],
    errors,
  };
}

export function validateImportRows({ headers, rows }) {
  const headerAnalysis = assertValidHeaders(headers);

  const validatedRows = rows.map((row) =>
    validateImportRow({
      rowNumber: row.rowNumber,
      cells: row.cells,
      headerAnalysis,
    })
  );

  const warnings = headerAnalysis.unknownHeaders.length
    ? [
        {
          code: "UNKNOWN_COLUMNS",
          message: "Kolom tidak dikenal diabaikan",
          fields: headerAnalysis.unknownHeaders,
        },
      ]
    : [];

  return {
    headerAnalysis,
    rows: validatedRows,
    warnings,
  };
}

export function rowValuesToCells(values) {
  return IMPORT_COLUMNS.map((column) => {
    const value = values?.[column.key];

    if (value === null || value === undefined) {
      return "";
    }

    if (typeof value === "boolean") {
      return value ? "true" : "false";
    }

    return String(value);
  });
}

export function getColumnLabel(key) {
  return COLUMN_BY_KEY.get(key)?.label ?? key;
}

export function isKnownImportColumn(key) {
  return IMPORT_COLUMN_KEYS.has(key);
}

export function normalizeImportHeaderText(header) {
  return normalizeHeader(header);
}
