import test from "node:test";
import assert from "node:assert/strict";

import {
  listActiveCatalogPriceAlerts,
  CatalogPriceAlertReadServiceError,
} from "../lib/server/notification/catalog-price-alert-read.service.js";

function createClient(result) {
  const state = { table: null, select: null, filters: [], order: null, range: null };
  const query = {
    select(columns, options) {
      state.select = { columns, options };
      return this;
    },
    eq(column, value) {
      state.filters.push([column, value]);
      return this;
    },
    order(column, options) {
      state.order = [column, options];
      return this;
    },
    range(from, to) {
      state.range = [from, to];
      return Promise.resolve(result);
    },
  };

  return {
    state,
    from(table) {
      state.table = table;
      return query;
    },
  };
}

const ROW = {
  alert_id: "77777777-7777-4777-8777-777777777701",
  event_key: "catalog.price_update_stale:offer:gofood:anchor",
  offer_id: "66666666-6666-4666-8666-666666666601",
  source_platform_id: 1,
  platform_id: null,
  platform_code: "gofood",
  platform_name: "GoFood",
  stale_since: "2026-12-13T06:00:00.000Z",
  stale_basis: "price",
  hours_stale: "30.00",
  severity: "warning",
  last_price_updated_at: "2026-12-13T06:00:00.000Z",
  last_availability_updated_at: "2026-12-14T10:00:00.000Z",
  status: "stale",
  resolved_at: null,
  source_closed_reason: null,
  created_at: "2026-12-16T00:00:00.000Z",
  updated_at: "2026-12-16T00:00:00.000Z",
};

test("mengambil dan memetakan alert P2 stale dengan batas default", async () => {
  const client = createClient({ data: [ROW], count: 1, error: null });
  const result = await listActiveCatalogPriceAlerts(client);

  assert.equal(client.state.table, "catalog_price_alerts");
  assert.deepEqual(client.state.filters, [["status", "stale"]]);
  assert.deepEqual(client.state.range, [0, 49]);
  assert.deepEqual(result, {
    items: [
      {
        alertId: ROW.alert_id,
        eventKey: ROW.event_key,
        offerId: ROW.offer_id,
        platformId: ROW.source_platform_id,
        platformCode: "gofood",
        platformName: "GoFood",
        staleSince: ROW.stale_since,
        staleBasis: "price",
        hoursStale: 30,
        severity: "warning",
        lastPriceUpdatedAt: ROW.last_price_updated_at,
        lastAvailabilityUpdatedAt: ROW.last_availability_updated_at,
        status: "stale",
        resolvedAt: null,
        closedReason: null,
        createdAt: ROW.created_at,
        updatedAt: ROW.updated_at,
      },
    ],
    count: 1,
    limit: 50,
  });
});

test("fallback platformId tetap kompatibel dengan projection legacy", async () => {
  const legacyRow = {
    ...ROW,
    source_platform_id: null,
    platform_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    event_key: null,
    offer_id: null,
    platform_code: null,
    stale_basis: null,
    hours_stale: null,
    severity: null,
    last_price_updated_at: null,
    last_availability_updated_at: null,
    source_closed_reason: null,
  };
  const client = createClient({ data: [legacyRow], count: 1, error: null });
  const result = await listActiveCatalogPriceAlerts(client);
  assert.equal(result.items[0].platformId, legacyRow.platform_id);
  assert.equal(result.items[0].eventKey, null);
});

test("menerapkan limit khusus dan mempertahankan daftar kosong", async () => {
  const client = createClient({ data: [], count: 0, error: null });
  const result = await listActiveCatalogPriceAlerts(client, { limit: 10 });

  assert.deepEqual(client.state.range, [0, 9]);
  assert.deepEqual(result, { items: [], count: 0, limit: 10 });
});

test("menolak limit invalid sebelum query", async () => {
  const client = createClient({ data: [], count: 0, error: null });

  await assert.rejects(
    listActiveCatalogPriceAlerts(client, { limit: 101 }),
    (error) =>
      error instanceof CatalogPriceAlertReadServiceError &&
      error.code === "INVALID_CATALOG_PRICE_ALERT_LIMIT"
  );
  assert.equal(client.state.table, null);
});

test("memetakan error database tanpa membocorkan detail", async () => {
  const client = createClient({
    data: null,
    count: null,
    error: new Error("private db detail"),
  });

  await assert.rejects(
    listActiveCatalogPriceAlerts(client),
    (error) => error.code === "CATALOG_PRICE_ALERT_READ_FAILED"
  );
});

test("menolak hasil database yang bukan array", async () => {
  const client = createClient({ data: null, count: 0, error: null });

  await assert.rejects(
    listActiveCatalogPriceAlerts(client),
    (error) => error.code === "INVALID_CATALOG_PRICE_ALERT_RESULT"
  );
});
