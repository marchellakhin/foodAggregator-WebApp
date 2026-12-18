import test from "node:test";
import assert from "node:assert/strict";
import {
  createPromotionPackage,
  deactivatePromotionPackage,
  listPromotionPackagesForAdmin,
  PromotionPackageServiceError,
  updatePromotionPackage,
} from "../lib/server/promotion/package.service.js";

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const PACKAGE_ID = "22222222-2222-4222-8222-222222222222";
const PACKAGE_ROW = {
  id: PACKAGE_ID,
  name: "Paket Basic",
  description: "Promosi tujuh hari",
  price_amount: "50000.00",
  currency: "IDR",
  duration_days: 7,
  terms: "Satu restoran",
  is_active: true,
  created_by: ADMIN_ID,
  updated_by: ADMIN_ID,
  created_at: "2026-12-14T00:00:00.000Z",
  updated_at: "2026-12-14T00:00:00.000Z",
};

function createWriteClient({ data = PACKAGE_ROW, error = null } = {}) {
  const calls = [];
  const builder = {
    from(table) {
      calls.push({ method: "from", table });
      return builder;
    },
    insert(payload) {
      calls.push({ method: "insert", payload });
      return builder;
    },
    update(payload) {
      calls.push({ method: "update", payload });
      return builder;
    },
    eq(column, value) {
      calls.push({ method: "eq", column, value });
      return builder;
    },
    select(columns) {
      calls.push({ method: "select", columns });
      return builder;
    },
    order(column, options) {
      calls.push({ method: "order", column, options });
      return builder;
    },
    then(resolve, reject) {
      return Promise.resolve({ data, error }).then(resolve, reject);
    },
    single() {
      calls.push({ method: "single" });
      return Promise.resolve({ data, error });
    },
    maybeSingle() {
      calls.push({ method: "maybeSingle" });
      return Promise.resolve({ data, error });
    },
  };
  return { client: { from: (...args) => builder.from(...args) }, calls };
}

test("Admin dapat membuat paket dengan aktor dari session dan default currency IDR", async () => {
  const { client, calls } = createWriteClient();
  const result = await createPromotionPackage({
    supabaseClient: client,
    adminId: ADMIN_ID,
    body: { name: "Paket Basic", priceAmount: 50000, durationDays: 7 },
  });

  assert.equal(result.id, PACKAGE_ID);
  assert.equal(result.priceAmount, 50000);
  assert.equal(result.isActive, true);
  const insert = calls.find((call) => call.method === "insert");
  assert.deepEqual(insert.payload, {
    name: "Paket Basic",
    description: null,
    price_amount: 50000,
    currency: "IDR",
    duration_days: 7,
    terms: "",
    is_active: true,
    created_by: ADMIN_ID,
    updated_by: ADMIN_ID,
  });
});

test("Admin dapat mengedit hanya field yang dikirim dan audit updated_by", async () => {
  const { client, calls } = createWriteClient();
  await updatePromotionPackage({
    supabaseClient: client,
    adminId: ADMIN_ID,
    packageId: PACKAGE_ID,
    body: { priceAmount: 75000, durationDays: 14 },
  });

  const update = calls.find((call) => call.method === "update");
  assert.equal(update.payload.price_amount, 75000);
  assert.equal(update.payload.duration_days, 14);
  assert.equal(update.payload.updated_by, ADMIN_ID);
  assert.equal(Object.hasOwn(update.payload, "name"), false);
  assert.ok(calls.some((call) => call.method === "eq" && call.column === "is_active" && call.value === true));
});

test("Admin menonaktifkan paket secara soft delete agar snapshot submission tetap utuh", async () => {
  const inactiveRow = { ...PACKAGE_ROW, is_active: false };
  const { client, calls } = createWriteClient({ data: inactiveRow });
  const result = await deactivatePromotionPackage({
    supabaseClient: client,
    adminId: ADMIN_ID,
    packageId: PACKAGE_ID,
  });

  assert.equal(result.isActive, false);
  const update = calls.find((call) => call.method === "update");
  assert.equal(update.payload.is_active, false);
  assert.equal(update.payload.updated_by, ADMIN_ID);
  assert.ok(calls.some((call) => call.method === "eq" && call.column === "id" && call.value === PACKAGE_ID));
});

test("validasi menolak harga nol, currency salah, dan body update kosong", async () => {
  const { client, calls } = createWriteClient();
  await assert.rejects(
    createPromotionPackage({ supabaseClient: client, adminId: ADMIN_ID, body: { name: "X", priceAmount: 0, durationDays: 7 } }),
    { code: "VALIDATION_ERROR", status: 400 }
  );
  await assert.rejects(
    createPromotionPackage({ supabaseClient: client, adminId: ADMIN_ID, body: { name: "X", priceAmount: 10, currency: "ID", durationDays: 7 } }),
    { code: "VALIDATION_ERROR", status: 400 }
  );
  await assert.rejects(
    updatePromotionPackage({ supabaseClient: client, adminId: ADMIN_ID, packageId: PACKAGE_ID, body: {} }),
    { code: "VALIDATION_ERROR", status: 400 }
  );
  assert.equal(calls.length, 0);
});

test("paket yang tidak ditemukan atau sudah nonaktif tidak dapat diedit ulang", async () => {
  const { client } = createWriteClient({ data: null });
  await assert.rejects(
    updatePromotionPackage({ supabaseClient: client, adminId: ADMIN_ID, packageId: PACKAGE_ID, body: { name: "Revisi" } }),
    (error) => error instanceof PromotionPackageServiceError && error.code === "PROMOTION_PACKAGE_NOT_FOUND" && error.status === 404
  );
});


test("Admin dapat melihat paket aktif dan nonaktif untuk pengelolaan", async () => {
  const inactiveRow = { ...PACKAGE_ROW, id: "33333333-3333-4333-8333-333333333333", is_active: false };
  const { client, calls } = createWriteClient({ data: [PACKAGE_ROW, inactiveRow] });
  const items = await listPromotionPackagesForAdmin(client);

  assert.equal(items.length, 2);
  assert.equal(items[0].isActive, true);
  assert.equal(items[1].isActive, false);
  assert.ok(calls.some((call) => call.method === "order" && call.column === "created_at"));
  assert.equal(calls.some((call) => call.method === "eq" && call.column === "is_active"), false);
});
