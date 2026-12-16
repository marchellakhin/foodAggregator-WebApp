import test from "node:test";
import assert from "node:assert/strict";

import {
  handlePostCatalogPriceAlertEvent,
  handleGetAdminCatalogPriceAlerts,
} from "../lib/server/notification/catalog-price-alert.route-handler.js";

const INTERNAL_ENV = {
  INTERNAL_CATALOG_ALERT_EVENT_SECRET: "catalog-secret",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: "service-secret",
};
const EVENT = {
  event: "catalog.price_update_stale",
  alertId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  platformId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  platformName: "GoFood",
  staleSince: "2026-12-15T00:00:00.000Z",
};
function postRequest(body = EVENT, secret = "catalog-secret") {
  return new Request("https://local.test/api/internal/notifications/catalog-price-alert", {
    method: "POST",
    headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
function getRequest(url = "https://local.test/api/admin/operational/catalog-price-alerts?limit=20") {
  return new Request(url);
}

test("menolak event ingestion ketika secret belum dikonfigurasi", async () => {
  const response = await handlePostCatalogPriceAlertEvent(postRequest(), { env: {} });
  assert.equal(response.status, 503);
});

test("menolak event ingestion dengan bearer token salah", async () => {
  const response = await handlePostCatalogPriceAlertEvent(postRequest(EVENT, "wrong"), { env: INTERNAL_ENV });
  assert.equal(response.status, 401);
});

test("menolak konfigurasi Supabase yang belum lengkap", async () => {
  const response = await handlePostCatalogPriceAlertEvent(postRequest(), {
    env: { ...INTERNAL_ENV, SUPABASE_SECRET_KEY: "" },
  });
  assert.equal(response.status, 503);
});

test("menerima event stale terautentikasi dan mengembalikan 202", async () => {
  let called = false;
  const response = await handlePostCatalogPriceAlertEvent(postRequest(), {
    env: INTERNAL_ENV,
    createServiceClientImpl: async () => ({}),
    processEventImpl: async (_client, payload) => {
      called = true;
      assert.deepEqual(payload, EVENT);
      return { alertId: EVENT.alertId, status: "stale", notificationsCreated: 1 };
    },
  });
  assert.equal(response.status, 202);
  assert.equal(called, true);
  assert.deepEqual((await response.json()).data, {
    alertId: EVENT.alertId,
    status: "stale",
    notificationsCreated: 1,
  });
});

test("menolak JSON invalid", async () => {
  const request = new Request("https://local.test/api/internal/notifications/catalog-price-alert", {
    method: "POST",
    headers: { authorization: "Bearer catalog-secret" },
    body: "{not-json",
  });
  const response = await handlePostCatalogPriceAlertEvent(request, { env: INTERNAL_ENV });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_JSON");
});

test("mengembalikan 409 untuk konflik alert aktif", async () => {
  const response = await handlePostCatalogPriceAlertEvent(postRequest(), {
    env: INTERNAL_ENV,
    createServiceClientImpl: async () => ({}),
    processEventImpl: async () => {
      const error = new Error("conflict");
      error.code = "CATALOG_PRICE_ALERT_CONFLICT";
      error.status = 409;
      throw error;
    },
  });
  assert.equal(response.status, 409);
});

test("menolak daftar alert tanpa session Admin", async () => {
  const response = await handleGetAdminCatalogPriceAlerts(getRequest(), {
    createSessionClientImpl: async () => ({}),
    getCurrentUserImpl: async () => null,
  });
  assert.equal(response.status, 401);
});

test("menolak daftar alert untuk User biasa", async () => {
  const response = await handleGetAdminCatalogPriceAlerts(getRequest(), {
    createSessionClientImpl: async () => ({}),
    getCurrentUserImpl: async () => ({ id: "user-1" }),
    getUserRoleImpl: async () => "user",
  });
  assert.equal(response.status, 403);
});

test("mengembalikan daftar alert untuk Admin terautentikasi", async () => {
  let called = false;
  const response = await handleGetAdminCatalogPriceAlerts(getRequest(), {
    createSessionClientImpl: async () => ({}),
    getCurrentUserImpl: async () => ({ id: "admin-1" }),
    getUserRoleImpl: async () => "admin",
    createServiceClientImpl: async () => ({}),
    listAlertsImpl: async (_client, args) => {
      called = true;
      assert.deepEqual(args, { limit: 20 });
      return { items: [], count: 0, limit: 20 };
    },
  });
  assert.equal(response.status, 200);
  assert.equal(called, true);
  assert.deepEqual((await response.json()).data, { items: [], count: 0, limit: 20 });
});

test("menolak limit alert invalid", async () => {
  const response = await handleGetAdminCatalogPriceAlerts(
    getRequest("https://local.test/api/admin/operational/catalog-price-alerts?limit=abc"),
    { createSessionClientImpl: async () => { throw new Error("should not run"); } }
  );
  assert.equal(response.status, 400);
});
