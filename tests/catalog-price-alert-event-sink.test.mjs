import test from "node:test";
import assert from "node:assert/strict";

import {
  createCatalogPriceAlertEventSink,
  CatalogPriceAlertEventSinkError,
} from "../lib/server/catalog/sync/catalog-price-alert-event-sink.js";

const EVENT = {
  event: "catalog.price_update_stale",
  eventKey: "catalog.price_update_stale:66666666-6666-4666-8666-666666666601:gofood:2026-12-13T06:00:00.000Z",
};

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() {
      return JSON.stringify(body);
    },
  };
}

test("mengirim event ke endpoint P3 menggunakan bearer secret", async () => {
  let request;
  const sink = createCatalogPriceAlertEventSink({
    env: {
      NODE_ENV: "production",
      INTERNAL_CATALOG_ALERT_BASE_URL: "https://BiteNByte.example/",
      INTERNAL_CATALOG_ALERT_EVENT_SECRET: "shared-secret",
    },
    fetchImpl: async (url, options) => {
      request = { url, options };
      return jsonResponse(202, {
        data: { alertId: "alert-1", eventKey: EVENT.eventKey, status: "stale" },
      });
    },
  });

  const result = await sink(EVENT);

  assert.equal(
    request.url,
    "https://BiteNByte.example/api/internal/notifications/catalog-price-alert"
  );
  assert.equal(request.options.method, "POST");
  assert.equal(
    request.options.headers.authorization,
    "Bearer shared-secret"
  );
  assert.deepEqual(JSON.parse(request.options.body), EVENT);
  assert.equal(result.eventKey, EVENT.eventKey);
});

test("menggunakan localhost sebagai default pada development", async () => {
  let requestedUrl;
  const sink = createCatalogPriceAlertEventSink({
    env: {
      NODE_ENV: "development",
      INTERNAL_CATALOG_ALERT_EVENT_SECRET: "shared-secret",
    },
    fetchImpl: async (url) => {
      requestedUrl = url;
      return jsonResponse(202, {
        data: { eventKey: EVENT.eventKey, status: "resolved" },
      });
    },
  });

  await sink(EVENT);
  assert.equal(
    requestedUrl,
    "http://localhost:3000/api/internal/notifications/catalog-price-alert"
  );
});

test("gagal dengan warning yang dapat ditangkap P2 jika secret tidak ada", async () => {
  const sink = createCatalogPriceAlertEventSink({
    env: {
      NODE_ENV: "production",
      INTERNAL_CATALOG_ALERT_BASE_URL: "https://BiteNByte.example",
    },
    fetchImpl: async () => {
      throw new Error("should not call fetch");
    },
  });

  await assert.rejects(
    sink(EVENT),
    (error) =>
      error instanceof CatalogPriceAlertEventSinkError &&
      error.code === "CATALOG_PRICE_ALERT_EVENT_NOT_CONFIGURED"
  );
});

test("menolak HTTP pada production", () => {
  assert.throws(
    () =>
      createCatalogPriceAlertEventSink({
        env: {
          NODE_ENV: "production",
          INTERNAL_CATALOG_ALERT_BASE_URL: "http://BiteNByte.example",
          INTERNAL_CATALOG_ALERT_EVENT_SECRET: "shared-secret",
        },
      }),
    (error) => error instanceof CatalogPriceAlertEventSinkError
  );
});

test("memetakan non-2xx P3 response menjadi sink error", async () => {
  const sink = createCatalogPriceAlertEventSink({
    env: {
      NODE_ENV: "production",
      INTERNAL_CATALOG_ALERT_BASE_URL: "https://BiteNByte.example",
      INTERNAL_CATALOG_ALERT_EVENT_SECRET: "shared-secret",
    },
    fetchImpl: async () =>
      jsonResponse(401, {
        error: { code: "UNAUTHORIZED", message: "denied" },
      }),
  });

  await assert.rejects(
    sink(EVENT),
    (error) =>
      error instanceof CatalogPriceAlertEventSinkError &&
      error.code === "UNAUTHORIZED"
  );
});

test("menolak response sukses yang tidak memuat eventKey yang sama", async () => {
  const sink = createCatalogPriceAlertEventSink({
    env: {
      NODE_ENV: "production",
      INTERNAL_CATALOG_ALERT_BASE_URL: "https://BiteNByte.example",
      INTERNAL_CATALOG_ALERT_EVENT_SECRET: "shared-secret",
    },
    fetchImpl: async () =>
      jsonResponse(202, {
        data: { eventKey: "different", status: "stale" },
      }),
  });

  await assert.rejects(
    sink(EVENT),
    (error) => error.code === "INVALID_CATALOG_PRICE_ALERT_RESULT"
  );
});
