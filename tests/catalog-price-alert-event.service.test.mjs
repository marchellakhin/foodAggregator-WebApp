import test from "node:test";
import assert from "node:assert/strict";

import {
  processCatalogPriceAlertEvent,
  reconcileCatalogPriceAlerts,
  validateCatalogPriceAlertEvent,
  CatalogPriceAlertEventServiceError,
} from "../lib/server/notification/catalog-price-alert-event.service.js";

const OFFER_ID = "66666666-6666-4666-8666-666666666601";
const ALERT_ID = "77777777-7777-4777-8777-777777777701";
const PRICE_AT = "2026-12-13T06:00:00.000Z";
const AVAILABILITY_AT = "2026-12-14T10:00:00.000Z";
const EVENT = {
  event: "catalog.price_update_stale",
  eventKey: `catalog.price_update_stale:${OFFER_ID}:gofood:${PRICE_AT}`,
  offerId: OFFER_ID,
  platformCode: "gofood",
  staleBasis: "price",
  hoursStale: 30,
  severity: "warning",
  lastPriceUpdatedAt: PRICE_AT,
  lastAvailabilityUpdatedAt: AVAILABILITY_AT,
  occurredAt: "2026-12-14T12:00:00.000Z",
};

test("memvalidasi payload stale P2 sesuai kontrak eventKey", () => {
  const event = validateCatalogPriceAlertEvent(EVENT);

  assert.equal(event.event, "catalog.price_update_stale");
  assert.equal(event.eventKey, EVENT.eventKey);
  assert.equal(event.offerId, OFFER_ID);
  assert.equal(event.platformCode, "gofood");
  assert.equal(event.staleSince, PRICE_AT);
  assert.equal(event.hoursStale, 30);
});

test("menentukan anchor tertua untuk staleBasis both", () => {
  const event = validateCatalogPriceAlertEvent({
    ...EVENT,
    staleBasis: "both",
    eventKey: `catalog.price_update_stale:${OFFER_ID}:gofood:${PRICE_AT}`,
  });

  assert.equal(event.staleSince, PRICE_AT);
});

test("menerima timestamp null untuk field yang tidak menjadi dasar stale", () => {
  const event = validateCatalogPriceAlertEvent({
    ...EVENT,
    staleBasis: "price",
    lastAvailabilityUpdatedAt: null,
  });

  assert.equal(event.lastAvailabilityUpdatedAt, null);
});

test("menolak event recovery karena P2 tidak mengirim recovery event", () => {
  assert.throws(
    () =>
      validateCatalogPriceAlertEvent({
        ...EVENT,
        event: "catalog.price_update_recovered",
        successfulUpdateAt: "2026-12-16T01:00:00.000Z",
      }),
    (error) =>
      error instanceof CatalogPriceAlertEventServiceError &&
      error.code === "INVALID_CATALOG_PRICE_ALERT_EVENT"
  );
});

test("menolak payload non-object dan UUID offer invalid", () => {
  assert.throws(() => validateCatalogPriceAlertEvent([]));
  assert.throws(() =>
    validateCatalogPriceAlertEvent({ ...EVENT, offerId: "bad" })
  );
});

test("menolak platformCode invalid", () => {
  assert.throws(() =>
    validateCatalogPriceAlertEvent({ ...EVENT, platformCode: "Go Food!" })
  );
});

test("menolak eventKey yang tidak diawali nama event katalog", () => {
  assert.throws(() =>
    validateCatalogPriceAlertEvent({
      ...EVENT,
      eventKey: "wrong",
    })
  );
});

test("menerima eventKey open alert yang dipakai ulang saat alert berekskalasi", () => {
  const event = validateCatalogPriceAlertEvent({
    ...EVENT,
    staleBasis: "both",
    hoursStale: 80,
    severity: "critical",
    lastAvailabilityUpdatedAt: "2026-12-11T04:00:00.000Z",
  });

  assert.equal(event.eventKey, EVENT.eventKey);
  assert.equal(event.staleBasis, "both");
  assert.equal(event.staleSince, "2026-12-11T04:00:00.000Z");
  assert.equal(event.severity, "critical");
});

test("menolak staleBasis both tanpa kedua timestamp", () => {
  assert.throws(() =>
    validateCatalogPriceAlertEvent({
      ...EVENT,
      staleBasis: "both",
      lastAvailabilityUpdatedAt: null,
    })
  );
});

test("menolak hoursStale 24 atau kurang dan severity tidak valid", () => {
  assert.throws(() =>
    validateCatalogPriceAlertEvent({ ...EVENT, hoursStale: 24 })
  );
  assert.throws(() =>
    validateCatalogPriceAlertEvent({ ...EVENT, severity: "urgent" })
  );
});

test("menolak timestamp tidak valid", () => {
  assert.throws(() =>
    validateCatalogPriceAlertEvent({
      ...EVENT,
      lastPriceUpdatedAt: "not-a-date",
    })
  );
});

test("mengirim eventKey ke RPC dan menerima identitas alert dari P2", async () => {
  const calls = [];
  const client = {
    async rpc(name, args) {
      calls.push({ name, args });
      return {
        data: {
          alertId: ALERT_ID,
          eventKey: EVENT.eventKey,
          status: "stale",
          notificationsCreated: 1,
        },
        error: null,
      };
    },
  };

  const result = await processCatalogPriceAlertEvent(client, EVENT);

  assert.equal(calls[0].name, "process_catalog_price_alert_event");
  assert.deepEqual(calls[0].args, { p_event_key: EVENT.eventKey });
  assert.equal(result.alertId, ALERT_ID);
  assert.equal(result.status, "stale");
});

test("memetakan eventKey yang tidak ditemukan pada P2 menjadi 404", async () => {
  const client = {
    async rpc() {
      return { data: null, error: { code: "P0002" } };
    },
  };

  await assert.rejects(
    processCatalogPriceAlertEvent(client, EVENT),
    (error) =>
      error.code === "CATALOG_PRICE_ALERT_SOURCE_NOT_FOUND" &&
      error.status === 404
  );
});

test("memetakan konflik RPC menjadi service error 409", async () => {
  const client = {
    async rpc() {
      return { data: null, error: { code: "23505" } };
    },
  };

  await assert.rejects(
    processCatalogPriceAlertEvent(client, EVENT),
    (error) =>
      error.code === "CATALOG_PRICE_ALERT_CONFLICT" && error.status === 409
  );
});

test("menolak response RPC yang eventKey atau status-nya tidak cocok", async () => {
  const client = {
    async rpc() {
      return {
        data: {
          alertId: ALERT_ID,
          eventKey: "other-event",
          status: "unknown",
          notificationsCreated: 0,
        },
        error: null,
      };
    },
  };

  await assert.rejects(
    processCatalogPriceAlertEvent(client, EVENT),
    (error) => error.code === "INVALID_CATALOG_PRICE_ALERT_RESULT"
  );
});

test("reconciliation memanggil RPC dengan batch size default", async () => {
  const calls = [];
  const client = {
    async rpc(name, args) {
      calls.push({ name, args });
      return {
        data: {
          processed: 3,
          notificationsCreated: 2,
          staleCount: 2,
          resolvedCount: 1,
        },
        error: null,
      };
    },
  };

  const result = await reconcileCatalogPriceAlerts(client);

  assert.deepEqual(calls, [
    {
      name: "reconcile_catalog_price_alerts",
      args: { p_batch_size: 100 },
    },
  ]);
  assert.deepEqual(result, {
    processed: 3,
    notificationsCreated: 2,
    staleCount: 2,
    resolvedCount: 1,
    batchSize: 100,
  });
});

test("reconciliation menolak batch size invalid sebelum RPC", async () => {
  let called = false;
  const client = {
    async rpc() {
      called = true;
      return { data: null, error: null };
    },
  };

  await assert.rejects(
    reconcileCatalogPriceAlerts(client, { batchSize: 501 }),
    (error) =>
      error.code === "INVALID_CATALOG_PRICE_ALERT_RECONCILIATION_BATCH" &&
      error.status === 400
  );
  assert.equal(called, false);
});

test("reconciliation menolak response RPC yang tidak lengkap", async () => {
  const client = {
    async rpc() {
      return {
        data: { processed: 1, notificationsCreated: 0 },
        error: null,
      };
    },
  };

  await assert.rejects(
    reconcileCatalogPriceAlerts(client),
    (error) =>
      error.code === "INVALID_CATALOG_PRICE_ALERT_RECONCILIATION_RESULT"
  );
});
