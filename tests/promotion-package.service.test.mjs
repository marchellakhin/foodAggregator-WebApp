import test from "node:test";
import assert from "node:assert/strict";

import {
  getActivePromotionPackageById,
  getActivePromotionPackages,
  PromotionPackageServiceError,
} from "../lib/server/promotion/package.service.js";

const packageId = "22222222-2222-4222-8222-222222222222";
const packageRow = {
  id: packageId,
  name: "Paket Basic",
  description: "Promosi selama tujuh hari",
  price_amount: "50000.00",
  currency: "IDR",
  duration_days: 7,
  terms: "Berlaku untuk satu restoran.",
};

function createMockSupabase({ data = [], error = null } = {}) {
  const calls = [];
  const query = {
    from(table) {
      calls.push({ method: "from", table });
      return this;
    },
    select(columns) {
      calls.push({ method: "select", columns });
      return this;
    },
    eq(column, value) {
      calls.push({ method: "eq", column, value });
      return this;
    },
    order(column, options) {
      calls.push({ method: "order", column, options });
      return this;
    },
    maybeSingle() {
      calls.push({ method: "maybeSingle" });
      return Promise.resolve({ data: Array.isArray(data) ? data[0] ?? null : data, error });
    },
    then(resolve, reject) {
      return Promise.resolve({ data, error }).then(resolve, reject);
    },
  };

  return { client: query, calls };
}

test("mengambil daftar paket aktif dan memetakan field ke camelCase", async () => {
  const { client, calls } = createMockSupabase({ data: [packageRow] });

  const result = await getActivePromotionPackages(client);

  assert.deepEqual(result, [{
    id: packageId,
    name: "Paket Basic",
    description: "Promosi selama tujuh hari",
    priceAmount: 50000,
    currency: "IDR",
    durationDays: 7,
    terms: "Berlaku untuk satu restoran.",
  }]);
  assert.ok(calls.some((call) => call.method === "eq" && call.column === "is_active" && call.value === true));
  assert.ok(calls.some((call) => call.method === "order" && call.column === "created_at" && call.options.ascending === false));
});

test("mengembalikan array kosong jika belum ada paket aktif", async () => {
  const { client } = createMockSupabase({ data: [] });

  assert.deepEqual(await getActivePromotionPackages(client), []);
});

test("mengambil detail paket aktif berdasarkan UUID", async () => {
  const { client, calls } = createMockSupabase({ data: packageRow });

  const result = await getActivePromotionPackageById(client, packageId);

  assert.equal(result.id, packageId);
  assert.ok(calls.some((call) => call.method === "eq" && call.column === "id" && call.value === packageId));
  assert.ok(calls.some((call) => call.method === "eq" && call.column === "is_active" && call.value === true));
  assert.ok(calls.some((call) => call.method === "maybeSingle"));
});

test("menolak ID paket yang bukan UUID sebelum mengakses database", async () => {
  const { client, calls } = createMockSupabase();

  await assert.rejects(
    getActivePromotionPackageById(client, "not-a-uuid"),
    (error) => error instanceof PromotionPackageServiceError
      && error.code === "VALIDATION_ERROR"
      && error.status === 400
  );
  assert.equal(calls.length, 0);
});

test("paket tidak ditemukan atau nonaktif menghasilkan 404", async () => {
  const { client } = createMockSupabase({ data: null });

  await assert.rejects(
    getActivePromotionPackageById(client, packageId),
    (error) => error instanceof PromotionPackageServiceError
      && error.code === "PROMOTION_PACKAGE_NOT_FOUND"
      && error.status === 404
  );
});

test("error database dipetakan menjadi error aman tanpa membocorkan pesan internal", async () => {
  const { client } = createMockSupabase({
    data: [],
    error: { code: "42501", message: "detail internal database" },
  });

  await assert.rejects(
    getActivePromotionPackages(client),
    (error) => error instanceof PromotionPackageServiceError
      && error.code === "PROMOTION_PACKAGE_QUERY_FAILED"
      && error.status === 500
      && !error.message.includes("detail internal database")
  );
});
