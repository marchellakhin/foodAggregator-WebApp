import test from "node:test";
import assert from "node:assert/strict";

import { CatalogServiceError } from "../lib/server/catalog/errors.js";
import { TEMPLATE_HEADERS } from "../lib/server/catalog/import/schema.js";
import {
  analyzeHeaders,
  assertValidHeaders,
  rowValuesToCells,
  validateImportRow,
} from "../lib/server/catalog/import/validate.js";
import {
  parsePagination,
  parseSort,
  sanitizeSearchTerm,
} from "../lib/server/catalog/validation.js";

function cellsFor(values) {
  return rowValuesToCells(values);
}

function validValues(overrides = {}) {
  return {
    restaurant_name: "DEMO Warung Import",
    restaurant_description: "Restoran demo import.",
    restaurant_address: "Jl. Import No. 1, Semarang",
    restaurant_image_url: "",
    restaurant_is_active: "true",
    category_name: "Makanan Utama",
    category_description: "Kategori demo.",
    product_name: "DEMO Nasi Import",
    product_description: "Menu demo import.",
    product_image_url: "https://example.test/nasi.png",
    product_is_active: "true",
    gofood_external_product_id: "gofood-demo-1",
    gofood_product_url: "https://example.test/gofood",
    gofood_price: "25000",
    gofood_availability: "available",
    gofood_is_active: "true",
    grabfood_external_product_id: "grabfood-demo-1",
    grabfood_product_url: "",
    grabfood_price: "26500.5",
    grabfood_availability: "unknown",
    grabfood_is_active: "false",
    ...overrides,
  };
}

test("analyzeHeaders recognizes aliases, duplicates, unknown, and missing columns", () => {
  const analysis = analyzeHeaders([
    "Nama Restoran",
    "nama_resto",
    "Nama Produk",
    "custom_column",
  ]);

  assert.deepEqual(
    analysis.columns.map((column) => column.key),
    ["restaurant_name", "product_name"]
  );
  assert.deepEqual(analysis.duplicateHeaders, ["nama_resto"]);
  assert.deepEqual(analysis.unknownHeaders, ["custom_column"]);
  assert.deepEqual(analysis.missingRequired, []);
});

test("analyzeHeaders reports missing required headers", () => {
  const analysis = analyzeHeaders(["restaurant_name"]);

  assert.deepEqual(analysis.missingRequired, ["product_name"]);
});

test("assertValidHeaders throws a catalog error for missing required headers", () => {
  assert.throws(
    () => assertValidHeaders(["restaurant_name"]),
    (error) => {
      assert.ok(error instanceof CatalogServiceError);
      assert.equal(error.code, "IMPORT_HEADER_INVALID");
      assert.equal(error.status, 400);
      return true;
    }
  );
});

test("assertValidHeaders throws when no known catalog columns exist", () => {
  assert.throws(
    () => assertValidHeaders(["nama", "alamat"]),
    (error) => error.code === "IMPORT_HEADER_INVALID"
  );
});

test("validateImportRow parses a valid row and tracks provided fields", () => {
  const headerAnalysis = assertValidHeaders(TEMPLATE_HEADERS);
  const row = validateImportRow({
    rowNumber: 2,
    cells: cellsFor(validValues()),
    headerAnalysis,
  });

  assert.deepEqual(row.errors, []);
  assert.equal(row.values.restaurant_name, "DEMO Warung Import");
  assert.equal(row.values.restaurant_is_active, true);
  assert.equal(row.values.product_is_active, true);
  assert.equal(row.values.gofood_price, 25000);
  assert.equal(row.values.grabfood_price, 26500.5);
  assert.equal(row.values.grabfood_availability, "unknown");
  assert.equal(row.values.grabfood_is_active, false);
  assert.equal(row.values.product_image_url, "https://example.test/nasi.png");
  assert.ok(row.provided.includes("gofood_price"));
  assert.ok(!row.provided.includes("grabfood_product_url"));
});

test("validateImportRow reports invalid required, URL, boolean, price, and availability", () => {
  const headerAnalysis = assertValidHeaders(TEMPLATE_HEADERS);
  const row = validateImportRow({
    rowNumber: 2,
    cells: cellsFor(
      validValues({
        restaurant_name: "",
        product_name: "",
        product_image_url: "ftp://example.test/a.png",
        gofood_price: "-1",
        gofood_availability: "soldout",
        grabfood_is_active: "mungkin",
      })
    ),
    headerAnalysis,
  });

  const codes = row.errors.map((error) => error.code);

  assert.ok(codes.includes("REQUIRED"));
  assert.ok(codes.includes("INVALID_URL"));
  assert.ok(codes.includes("INVALID_PRICE"));
  assert.ok(codes.includes("INVALID_AVAILABILITY"));
  assert.ok(codes.includes("INVALID_BOOLEAN"));
});

test("rowValuesToCells preserves template order", () => {
  const cells = cellsFor({
    restaurant_name: "Warung A",
    product_name: "Nasi",
    gofood_is_active: false,
  });

  assert.equal(cells.length, TEMPLATE_HEADERS.length);
  assert.equal(cells[TEMPLATE_HEADERS.indexOf("restaurant_name")], "Warung A");
  assert.equal(cells[TEMPLATE_HEADERS.indexOf("product_name")], "Nasi");
  assert.equal(cells[TEMPLATE_HEADERS.indexOf("gofood_is_active")], "false");
  assert.equal(cells[TEMPLATE_HEADERS.indexOf("grabfood_price")], "");
});

test("parsePagination applies defaults and returns range", () => {
  const defaults = parsePagination(new URLSearchParams());

  assert.deepEqual(defaults, {
    page: 1,
    pageSize: 20,
    from: 0,
    to: 19,
  });

  const secondPage = parsePagination(
    new URLSearchParams("page=2&pageSize=10")
  );

  assert.deepEqual(secondPage, {
    page: 2,
    pageSize: 10,
    from: 10,
    to: 19,
  });
});

test("parsePagination rejects invalid page and pageSize", () => {
  assert.throws(
    () => parsePagination(new URLSearchParams("page=0")),
    (error) => error.code === "INVALID_PAGINATION"
  );
  assert.throws(
    () => parsePagination(new URLSearchParams("pageSize=101")),
    (error) => error.code === "INVALID_PAGINATION"
  );
  assert.throws(
    () => parsePagination(new URLSearchParams("page=1.5")),
    (error) => error.code === "INVALID_PAGINATION"
  );
});

test("parseSort accepts allowed values and rejects unknown values", () => {
  assert.equal(parseSort(undefined, ["name_asc", "newest"], "name_asc"), "name_asc");
  assert.equal(parseSort("NEWEST", ["name_asc", "newest"], "name_asc"), "newest");

  assert.throws(
    () => parseSort("random", ["name_asc", "newest"], "name_asc"),
    (error) => error.code === "INVALID_SORT"
  );
});

test("sanitizeSearchTerm removes PostgREST filter characters", () => {
  assert.equal(sanitizeSearchTerm("  nasi, ayam (pedas)  "), "nasi ayam pedas");
  assert.equal(sanitizeSearchTerm(null), "");
});
