import test from "node:test";
import assert from "node:assert/strict";

import { buildCsv } from "../lib/server/catalog/import/csv.js";
import {
  IMPORT_MAX_FILE_BYTES,
  analyzeImportRows,
  assertImportFile,
  buildErrorReport,
  buildTemplate,
  commitImport,
  getImportReference,
  previewImport,
} from "../lib/server/catalog/import/import.service.js";
import {
  REPORT_META_COLUMNS,
  TEMPLATE_HEADERS,
} from "../lib/server/catalog/import/schema.js";
import { rowValuesToCells } from "../lib/server/catalog/import/validate.js";
import { parseXlsx } from "../lib/server/catalog/import/xlsx.js";
import { createFakeSupabase } from "./helpers/fake-supabase.mjs";

const restaurantId = "11111111-1111-4111-8111-111111111101";
const productId = "33333333-3333-4333-8333-333333333301";
const categoryId = "22222222-2222-4222-8222-222222222201";

const existingRestaurant = {
  id: restaurantId,
  name: "DEMO Dapur Pandan Semarang",
  address: "Jl. Contoh Demo No. 1, Semarang",
  is_active: true,
};

const existingCategory = {
  id: categoryId,
  name: "Makanan Utama",
  description: "Kategori demo.",
};

const existingProduct = {
  id: productId,
  restaurant_id: restaurantId,
  name: "DEMO Nasi Ayam Panggang",
};

function makeFile(name, content, type = "text/csv") {
  const bytes = new TextEncoder().encode(content);

  return {
    name,
    type,
    size: bytes.byteLength,
    async arrayBuffer() {
      return bytes.buffer;
    },
  };
}

function makeCsvRows(rows) {
  return buildCsv([
    TEMPLATE_HEADERS,
    ...rows.map((values) => rowValuesToCells(values)),
  ]);
}

function baseRow(overrides = {}) {
  return {
    restaurant_name: "Warung Baru Import",
    restaurant_description: "Restoran demo import.",
    restaurant_address: "Jl. Baru No. 10, Semarang",
    restaurant_image_url: "",
    restaurant_is_active: "true",
    category_name: "Makanan Utama",
    category_description: "",
    product_name: "Menu Baru Import",
    product_description: "Menu demo import.",
    product_image_url: "",
    product_is_active: "true",
    gofood_external_product_id: "gofood-import-1",
    gofood_product_url: "",
    gofood_price: "22000",
    gofood_availability: "available",
    gofood_is_active: "true",
    grabfood_external_product_id: "grabfood-import-1",
    grabfood_product_url: "",
    grabfood_price: "24000",
    grabfood_availability: "available",
    grabfood_is_active: "true",
    ...overrides,
  };
}

function createPreviewClient() {
  return createFakeSupabase({
    tables: {
      restaurants: [existingRestaurant],
      categories: [existingCategory],
      products: [existingProduct],
    },
  });
}

test("buildTemplate creates a CSV template with headers and one example row", async () => {
  const template = await buildTemplate("csv");
  const text = template.buffer.toString("utf8");

  assert.equal(template.filename.endsWith(".csv"), true);
  assert.equal(text.charCodeAt(0), 0xfeff);

  const lines = text.replace(/^\uFEFF/, "").split("\r\n");
  assert.equal(lines[0], TEMPLATE_HEADERS.join(","));
  assert.ok(lines.length >= 2);
});

test("buildTemplate creates an XLSX template that can be parsed", async () => {
  const template = await buildTemplate("xlsx");
  const parsed = await parseXlsx(template.buffer);

  assert.equal(template.filename.endsWith(".xlsx"), true);
  assert.deepEqual(parsed.headers, TEMPLATE_HEADERS);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].cells.length, TEMPLATE_HEADERS.length);
});

test("assertImportFile accepts CSV and rejects invalid extension, empty size, and oversize", () => {
  const valid = assertImportFile(makeFile("catalog.csv", "a,b\n1,2\n"));
  assert.equal(valid.extension, "csv");
  assert.equal(valid.size > 0, true);

  assert.throws(
    () => assertImportFile(makeFile("catalog.txt", "a,b\n")),
    (error) => error.code === "INVALID_IMPORT_FILE_TYPE"
  );

  assert.throws(
    () =>
      assertImportFile({
        name: "catalog.csv",
        type: "text/csv",
        size: 0,
        arrayBuffer: async () => new ArrayBuffer(0),
      }),
    (error) => error.code === "INVALID_IMPORT_FILE"
  );

  assert.throws(
    () =>
      assertImportFile({
        name: "catalog.csv",
        type: "text/csv",
        size: IMPORT_MAX_FILE_BYTES + 1,
        arrayBuffer: async () => new ArrayBuffer(0),
      }),
    (error) => error.code === "IMPORT_FILE_TOO_LARGE"
  );
});

test("previewImport marks an existing restaurant/product as duplicate with candidates", async () => {
  const csv = makeCsvRows([
    {
      ...baseRow(),
      restaurant_name: existingRestaurant.name,
      restaurant_address: existingRestaurant.address,
      product_name: "DEMO Nasi Ayam Panggang",
    },
    baseRow({ restaurant_name: "Warung Baru Lain", product_name: "Menu Lain" }),
  ]);

  const result = await previewImport({
    supabaseClient: createPreviewClient(),
    file: makeFile("catalog.csv", csv),
  });

  assert.equal(result.summary.totalRows, 2);
  assert.equal(result.summary.duplicateRows, 1);
  assert.equal(result.summary.validRows, 1);
  assert.equal(result.rows[0].status, "duplicate");
  assert.equal(result.rows[0].candidates[0].restaurantId, restaurantId);
  assert.equal(result.rows[0].productDuplicate.productId, productId);
  assert.equal(result.rows[0].category.id, categoryId);
  assert.equal(result.rows[1].status, "valid");
  assert.equal(result.rows[1].restaurantKey.startsWith("new:"), true);
});

test("commitImport valid_only updates duplicates, skips invalid/unresolved rows, and creates new rows", async () => {
  const rpcCalls = [];
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [existingRestaurant],
      categories: [existingCategory],
      products: [existingProduct],
    },
    rpc(name, args) {
      rpcCalls.push({ name, args });
      return {
        data: {
          createdRestaurants: 1,
          updatedRestaurants: 1,
          createdProducts: 1,
          updatedProducts: 1,
          priceRecords: 2,
          availabilityRecords: 1,
          processedRows: 2,
        },
        error: null,
      };
    },
  });

  const body = {
    mode: "valid_only",
    duplicateActions: { 2: "update" },
    rows: [
      {
        rowNumber: 2,
        values: {
          restaurant_name: existingRestaurant.name,
          restaurant_address: existingRestaurant.address,
          product_name: "DEMO Nasi Ayam Panggang",
          product_description: "Deskripsi produk diperbarui.",
          gofood_price: "30000",
          gofood_availability: "available",
        },
      },
      {
        rowNumber: 3,
        values: {
          restaurant_name: "Warung Tanpa Produk",
          restaurant_address: "Jl. Tanpa Produk",
          product_name: "",
        },
      },
      {
        rowNumber: 4,
        values: {
          restaurant_name: existingRestaurant.name,
          restaurant_address: existingRestaurant.address,
          product_name: "Produk Belum Diputuskan",
        },
      },
      {
        rowNumber: 5,
        values: baseRow({
          restaurant_name: "Warung Baru Import",
          restaurant_address: "Jl. Baru No. 10, Semarang",
          product_name: "Menu Baru Import",
        }),
      },
      {
        rowNumber: 6,
        values: baseRow({
          restaurant_name: "Warung Baru Import",
          restaurant_address: "Jl. Baru No. 10, Semarang",
          product_name: "Menu Baru Import",
          gofood_price: "99999",
        }),
      },
    ],
  };

  const result = await commitImport({ supabaseClient, body });

  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0].name, "commit_catalog_import");
  assert.equal(rpcCalls[0].args.p_mode, "valid_only");

  const commitRows = rpcCalls[0].args.p_rows;
  assert.equal(commitRows.length, 2);

  assert.equal(commitRows[0].rowNumber, 2);
  assert.equal(commitRows[0].restaurant.action, "update");
  assert.equal(commitRows[0].restaurant.id, restaurantId);
  assert.deepEqual(commitRows[0].restaurant.patch, {
    name: existingRestaurant.name,
    address: existingRestaurant.address,
  });
  assert.equal(commitRows[0].product.action, "update");
  assert.equal(commitRows[0].product.id, productId);
  assert.equal(
    commitRows[0].product.patch.description,
    "Deskripsi produk diperbarui."
  );
  assert.equal(commitRows[0].offers.length, 1);
  assert.equal(commitRows[0].offers[0].platformCode, "gofood");
  assert.equal(commitRows[0].offers[0].price, 30000);
  assert.equal(commitRows[0].offers[0].availability, "available");

  assert.equal(commitRows[1].rowNumber, 5);
  assert.equal(commitRows[1].restaurant.action, "create");
  assert.equal(commitRows[1].product.action, "create");
  assert.equal(commitRows[1].offers.length, 2);

  const statuses = Object.fromEntries(
    result.results.map((row) => [row.rowNumber, row.status])
  );

  assert.equal(statuses[2], "updated");
  assert.equal(statuses[3], "skipped_invalid");
  assert.equal(statuses[4], "skipped_duplicate_unresolved");
  assert.equal(statuses[5], "created");
  assert.equal(statuses[6], "skipped_duplicate_product");
  assert.equal(result.summary.createdRestaurants, 1);
});

test("commitImport all_or_nothing cancels on invalid rows", async () => {
  let rpcCalled = false;
  const supabaseClient = createFakeSupabase({
    tables: {
      restaurants: [existingRestaurant],
      categories: [existingCategory],
      products: [existingProduct],
    },
    rpc() {
      rpcCalled = true;
      return { data: {}, error: null };
    },
  });

  await assert.rejects(
    () =>
      commitImport({
        supabaseClient,
        body: {
          mode: "all_or_nothing",
          rows: [
            {
              rowNumber: 2,
              values: {
                restaurant_name: "Warung Tanpa Produk",
                product_name: "",
              },
            },
          ],
        },
      }),
    (error) => {
      assert.equal(error.code, "IMPORT_VALIDATION_FAILED");
      assert.equal(error.status, 400);
      return true;
    }
  );

  assert.equal(rpcCalled, false);
});

test("commitImport all_or_nothing cancels on unresolved duplicate candidates", async () => {
  const supabaseClient = createPreviewClient();

  await assert.rejects(
    () =>
      commitImport({
        supabaseClient,
        body: {
          mode: "all_or_nothing",
          rows: [
            {
              rowNumber: 2,
              values: {
                restaurant_name: existingRestaurant.name,
                restaurant_address: existingRestaurant.address,
                product_name: "Produk Tanpa Keputusan",
              },
            },
          ],
        },
      }),
    (error) => {
      assert.equal(error.code, "IMPORT_DUPLICATE_UNRESOLVED");
      return true;
    }
  );
});

test("commitImport rejects invalid mode, duplicate action, and empty rows", async () => {
  const supabaseClient = createPreviewClient();
  const values = baseRow();

  await assert.rejects(
    () =>
      commitImport({
        supabaseClient,
        body: { mode: "replace", rows: [{ rowNumber: 2, values }] },
      }),
    (error) => error.code === "INVALID_IMPORT_MODE"
  );

  await assert.rejects(
    () =>
      commitImport({
        supabaseClient,
        body: {
          mode: "valid_only",
          duplicateActions: { 2: "merge" },
          rows: [{ rowNumber: 2, values }],
        },
      }),
    (error) => error.code === "INVALID_DUPLICATE_ACTION"
  );

  await assert.rejects(
    () => commitImport({ supabaseClient, body: { rows: [] } }),
    (error) => error.code === "INVALID_IMPORT_COMMIT"
  );
});

test("buildErrorReport produces CSV and XLSX reports with metadata columns", async () => {
  const rows = [
    {
      rowNumber: 2,
      status: "invalid",
      values: baseRow({ restaurant_name: "Warung Error" }),
      errors: [{ field: "product_name", message: "wajib diisi" }],
      warnings: [],
    },
    {
      rowNumber: 3,
      status: "skipped_duplicate",
      values: baseRow({ restaurant_name: "Warung Duplikat" }),
      errors: [],
      warnings: [{ message: "duplikat" }],
    },
    {
      rowNumber: 4,
      status: "valid",
      values: baseRow(),
      errors: [],
      warnings: [],
    },
  ];

  const csv = await buildErrorReport({ rows, format: "csv" });
  const csvText = csv.buffer.toString("utf8");

  assert.equal(csv.filename.endsWith(".csv"), true);
  assert.ok(csvText.includes("row_number"));
  assert.ok(csvText.includes("product_name: wajib diisi"));
  assert.ok(!csvText.includes("Warung Baru Import"));

  const xlsx = await buildErrorReport({ rows, format: "xlsx" });
  const parsed = await parseXlsx(xlsx.buffer);

  assert.deepEqual(parsed.headers, [...TEMPLATE_HEADERS, ...REPORT_META_COLUMNS]);
  assert.equal(parsed.rows.length, 2);
});

test("getImportReference exposes supported columns, modes, and limits", () => {
  const reference = getImportReference();

  assert.equal(reference.requiredColumns.includes("restaurant_name"), true);
  assert.equal(reference.requiredColumns.includes("product_name"), true);
  assert.deepEqual(reference.modes, ["valid_only", "all_or_nothing"]);
  assert.deepEqual(reference.duplicateActions, ["update", "skip"]);
  assert.equal(reference.maxRows, 5000);
  assert.equal(reference.availabilityValues.length, 3);
});

test("analyzeImportRows is deterministic for the same input", async () => {
  const supabaseClient = createPreviewClient();
  const csv = makeCsvRows([
    {
      ...baseRow(),
      restaurant_name: existingRestaurant.name,
      restaurant_address: existingRestaurant.address,
      product_name: "DEMO Nasi Ayam Panggang",
    },
  ]);
  const { parseCsv } = await import("../lib/server/catalog/import/csv.js");
  const parsed = parseCsv(csv);

  const first = await analyzeImportRows({
    supabaseClient,
    headers: parsed.headers,
    rows: parsed.rows,
  });
  const second = await analyzeImportRows({
    supabaseClient,
    headers: parsed.headers,
    rows: parsed.rows,
  });

  assert.deepEqual(first.summary, second.summary);
  assert.deepEqual(first.rows[0].candidates, second.rows[0].candidates);
});
