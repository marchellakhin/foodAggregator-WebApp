import test from "node:test";
import assert from "node:assert/strict";

import {
  handlePostCatalogPriceAlertEvent,
  handlePostCatalogPriceAlertReconciliation,
  handleGetAdminCatalogPriceAlerts,
} from "../lib/server/notification/catalog-price-alert.route-handler.js";

const OFFER_ID = "66666666-6666-4666-8666-666666666601";
const ALERT_ID = "77777777-7777-4777-8777-777777777701";
const PRICE_AT = "2026-12-13T06:00:00.000Z";
const EVENT = {
  event: "catalog.price_update_stale",
  eventKey: `catalog.price_update_stale:${OFFER_ID}:gofood:${PRICE_AT}`,
  offerId: OFFER_ID,
  platformCode: "gofood",
  staleBasis: "price",
  hoursStale: 30,
  severity: "warning",
  lastPriceUpdatedAt: PRICE_AT,
  lastAvailabilityUpdatedAt: "2026-12-14T10:00:00.000Z",
  occurredAt: "2026-12-14T12:00:00.000Z",
};

const INTERNAL_ENV = {
  INTERNAL_CATALOG_ALERT_EVENT_SECRET: "catalog-secret",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: "service-secret",
};

function postRequest(
  path = "/api/internal/notifications/catalog-price-alert",
  body = EVENT,
  secret = "catalog-secret"
) {
  return new Request(`https://local.test${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${secret}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

function getRequest(
  url = "https://local.test/api/admin/operational/catalog-price-alerts?limit=20"
) {
  return new Request(url);
}

test("menolak event ingestion ketika secret belum dikonfigurasi", async () => {
  const response = await handlePostCatalogPriceAlertEvent(postRequest(), {
    env: {},
  });
  assert.equal(response.status, 503);
});

test("menolak event ingestion dengan bearer token salah", async () => {
  const response = await handlePostCatalogPriceAlertEvent(
    postRequest(undefined, EVENT, "wrong"),
    { env: INTERNAL_ENV }
  );
  assert.equal(response.status, 401);
});

test("menolak konfigurasi Supabase yang belum lengkap", async () => {
  const response = await handlePostCatalogPriceAlertEvent(postRequest(), {
    env: { ...INTERNAL_ENV, SUPABASE_SECRET_KEY: "" },
  });
  assert.equal(response.status, 503);
});

test("menerima payload P2 dan mengembalikan 202", async () => {
  let called = false;
  const response = await handlePostCatalogPriceAlertEvent(postRequest(), {
    env: INTERNAL_ENV,
    createServiceClientImpl: async () => ({}),
    processEventImpl: async (_client, payload) => {
      called = true;
      assert.deepEqual(payload, EVENT);
      return {
        alertId: ALERT_ID,
        eventKey: EVENT.eventKey,
        status: "stale",
        notificationsCreated: 1,
      };
    },
  });

  assert.equal(response.status, 202);
  assert.equal(called, true);
  assert.deepEqual((await response.json()).data, {
    alertId: ALERT_ID,
    eventKey: EVENT.eventKey,
    status: "stale",
    notificationsCreated: 1,
  });
});

test("menolak JSON invalid", async () => {
  const request = new Request(
    "https://local.test/api/internal/notifications/catalog-price-alert",
    {
      method: "POST",
      headers: {
        authorization: "Bearer catalog-secret",
        "content-type": "application/json",
      },
      body: "{not-json",
    }
  );
  const response = await handlePostCatalogPriceAlertEvent(request, {
    env: INTERNAL_ENV,
  });

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error.code, "INVALID_JSON");
});

test("mengembalikan 404 jika eventKey belum ada pada tabel sumber P2", async () => {
  const response = await handlePostCatalogPriceAlertEvent(postRequest(), {
    env: INTERNAL_ENV,
    createServiceClientImpl: async () => ({}),
    processEventImpl: async () => {
      const error = new Error("not found");
      error.code = "CATALOG_PRICE_ALERT_SOURCE_NOT_FOUND";
      error.status = 404;
      throw error;
    },
  });

  assert.equal(response.status, 404);
});

test("reconciliation menolak bearer token yang salah", async () => {
  const response = await handlePostCatalogPriceAlertReconciliation(
    postRequest(
      "/api/internal/notifications/catalog-price-alert/reconcile",
      {},
      "wrong"
    ),
    { env: INTERNAL_ENV }
  );

  assert.equal(response.status, 401);
});

test("reconciliation memanggil worker dengan service client", async () => {
  let called = false;
  const response = await handlePostCatalogPriceAlertReconciliation(
    postRequest(
      "/api/internal/notifications/catalog-price-alert/reconcile",
      {}
    ),
    {
      env: INTERNAL_ENV,
      createServiceClientImpl: async () => ({ rpc() {} }),
      reconcileImpl: async () => {
        called = true;
        return {
          processed: 3,
          notificationsCreated: 2,
          staleCount: 2,
          resolvedCount: 1,
          batchSize: 100,
        };
      },
    }
  );

  assert.equal(response.status, 200);
  assert.equal(called, true);
  assert.equal((await response.json()).data.processed, 3);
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
  assert.deepEqual((await response.json()).data, {
    items: [],
    count: 0,
    limit: 20,
  });
});

test("menolak limit alert invalid", async () => {
  const response = await handleGetAdminCatalogPriceAlerts(
    getRequest(
      "https://local.test/api/admin/operational/catalog-price-alerts?limit=abc"
    ),
    {
      createSessionClientImpl: async () => {
        throw new Error("should not run");
      },
    }
  );
  assert.equal(response.status, 400);
});
