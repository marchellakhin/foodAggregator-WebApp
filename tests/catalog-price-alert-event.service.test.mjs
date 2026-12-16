import test from "node:test";
import assert from "node:assert/strict";

import {
  processCatalogPriceAlertEvent,
  validateCatalogPriceAlertEvent,
  CatalogPriceAlertEventServiceError,
} from "../lib/server/notification/catalog-price-alert-event.service.js";

const STALE_EVENT = {
  event: "catalog.price_update_stale",
  alertId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  platformId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  platformName: "GoFood",
  staleSince: "2026-12-15T00:00:00.000Z",
};

test("memvalidasi dan menormalisasi stale event dari P2", () => {
  const event = validateCatalogPriceAlertEvent(STALE_EVENT);
  assert.equal(event.alertId, STALE_EVENT.alertId);
  assert.equal(event.event, "catalog.price_update_stale");
  assert.equal(event.successfulUpdateAt, null);
});

test("memvalidasi recovered event dan timestamp pembaruan sukses", () => {
  const event = validateCatalogPriceAlertEvent({
    ...STALE_EVENT,
    event: "catalog.price_update_recovered",
    successfulUpdateAt: "2026-12-16T01:00:00+00:00",
  });
  assert.equal(event.successfulUpdateAt, "2026-12-16T01:00:00.000Z");
});

test("menolak event yang tidak dikenal", () => {
  assert.throws(
    () => validateCatalogPriceAlertEvent({ ...STALE_EVENT, event: "catalog.price_updated" }),
    (error) => error instanceof CatalogPriceAlertEventServiceError && error.status === 400
  );
});

test("menolak alert ID atau platform ID invalid", () => {
  assert.throws(() => validateCatalogPriceAlertEvent({ ...STALE_EVENT, alertId: "bad" }));
  assert.throws(() => validateCatalogPriceAlertEvent({ ...STALE_EVENT, platformId: "bad" }));
});

test("menolak nama platform kosong atau terlalu panjang", () => {
  assert.throws(() => validateCatalogPriceAlertEvent({ ...STALE_EVENT, platformName: " " }));
  assert.throws(() => validateCatalogPriceAlertEvent({ ...STALE_EVENT, platformName: "x".repeat(121) }));
});

test("menolak stale timestamp yang tidak valid", () => {
  assert.throws(() => validateCatalogPriceAlertEvent({ ...STALE_EVENT, staleSince: "not-a-date" }));
});

test("recovered event wajib memiliki successfulUpdateAt", () => {
  assert.throws(() => validateCatalogPriceAlertEvent({
    ...STALE_EVENT,
    event: "catalog.price_update_recovered",
  }));
});

test("recovered timestamp tidak boleh lebih awal dari staleSince", () => {
  assert.throws(() => validateCatalogPriceAlertEvent({
    ...STALE_EVENT,
    event: "catalog.price_update_recovered",
    successfulUpdateAt: "2026-12-14T00:00:00.000Z",
  }));
});

test("mengirim stale event ke RPC menggunakan payload tervalidasi", async () => {
  const calls = [];
  const client = {
    async rpc(name, args) {
      calls.push({ name, args });
      return { data: { alertId: STALE_EVENT.alertId, status: "stale", notificationsCreated: 1 }, error: null };
    },
  };
  const result = await processCatalogPriceAlertEvent(client, STALE_EVENT);
  assert.equal(result.status, "stale");
  assert.equal(calls[0].name, "process_catalog_price_alert_event");
  assert.equal(calls[0].args.p_event_type, STALE_EVENT.event);
  assert.equal(calls[0].args.p_alert_id, STALE_EVENT.alertId);
});

test("mengirim recovered event ke RPC", async () => {
  const client = {
    async rpc(_name, args) {
      assert.equal(args.p_event_type, "catalog.price_update_recovered");
      assert.equal(args.p_successful_update_at, "2026-12-16T01:00:00.000Z");
      return { data: { alertId: STALE_EVENT.alertId, status: "resolved", notificationsCreated: 0 }, error: null };
    },
  };
  const result = await processCatalogPriceAlertEvent(client, {
    ...STALE_EVENT,
    event: "catalog.price_update_recovered",
    successfulUpdateAt: "2026-12-16T01:00:00.000Z",
  });
  assert.equal(result.status, "resolved");
});

test("memetakan konflik alert aktif menjadi HTTP conflict service error", async () => {
  const client = { async rpc() { return { data: null, error: { code: "23505" } }; } };
  await assert.rejects(
    processCatalogPriceAlertEvent(client, STALE_EVENT),
    (error) => error.code === "CATALOG_PRICE_ALERT_CONFLICT" && error.status === 409
  );
});

test("menolak response RPC dengan alert ID atau status yang tidak cocok", async () => {
  const client = { async rpc() { return { data: { alertId: STALE_EVENT.alertId, status: "unknown", notificationsCreated: 0 }, error: null }; } };
  await assert.rejects(processCatalogPriceAlertEvent(client, STALE_EVENT), (error) => error.code === "INVALID_CATALOG_PRICE_ALERT_RESULT");
});
