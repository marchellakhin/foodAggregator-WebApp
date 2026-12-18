import assert from "node:assert/strict";
import test from "node:test";

import {
  recordManualOfferUpdate,
  runCatalogSync,
} from "../lib/server/catalog/sync/sync.service.js";
import { validateCatalogPriceAlertEvent } from "../lib/server/notification/catalog-price-alert-event.service.js";
import { createFakeSupabase } from "./helpers/fake-supabase.mjs";

const offerId = "66666666-6666-4666-8666-666666666601";
const productId = "33333333-3333-4333-8333-333333333301";
const now = new Date("2026-12-14T12:20:00.000Z");

function hoursAgo(hours) {
  return new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();
}

function buildTables() {
  return {
    platforms: [{ id: 1, code: "gofood", name: "GoFood" }],
    platform_offers: [
      {
        id: offerId,
        product_id: productId,
        platform_id: 1,
        is_active: true,
      },
    ],
    platform_offer_prices: [
      {
        id: "77777777-7777-4777-8777-777777777701",
        offer_id: offerId,
        price: 25000,
        currency: "IDR",
        source_type: "manual",
        recorded_at: hoursAgo(30),
      },
    ],
    platform_offer_availability: [
      {
        id: "88888888-8888-4888-8888-888888888801",
        offer_id: offerId,
        status: "available",
        source_type: "manual",
        recorded_at: hoursAgo(30),
      },
    ],
  };
}

function fixedProvider(snapshot) {
  return {
    code: "provider",
    async fetchOfferSnapshot() {
      return snapshot;
    },
  };
}

test("scheduled sync stores fresh data and creates a stale alert for the old field", async () => {
  const supabaseClient = createFakeSupabase({ tables: buildTables() });
  const events = [];
  const result = await runCatalogSync({
    supabaseClient,
    provider: fixedProvider({
      price: {
        price: 27000,
        currency: "IDR",
        sourceType: "provider",
        sourceReference: "test-provider",
      },
    }),
    jobType: "scheduled",
    now,
    eventSink: (event) => events.push(event),
  });

  assert.equal(result.duplicate, false);
  assert.equal(result.job.status, "succeeded");
  assert.equal(result.job.itemsTotal, 1);
  assert.equal(result.job.itemsSucceeded, 1);
  assert.equal(result.job.itemsFailed, 0);
  assert.equal(result.events.length, 1);
  assert.equal(events.length, 1);
  assert.equal(result.events[0].event, "catalog.price_update_stale");
  assert.equal(result.events[0].staleBasis, "availability");

  const prices = supabaseClient.records.platform_offer_prices;
  assert.equal(prices.length, 2);
  assert.equal(prices[1].price, 27000);
  assert.equal(prices[1].source_type, "provider");

  const states = supabaseClient.records.catalog_offer_sync_state;
  assert.equal(states.length, 1);
  assert.equal(states[0].consecutive_failures, 0);

  const alerts = supabaseClient.records.catalog_stale_alerts;
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].closed_at ?? null, null);
  assert.equal(alerts[0].stale_basis, "availability");
});

test("scheduled sync returns the existing job and does not duplicate updates", async () => {
  const supabaseClient = createFakeSupabase({ tables: buildTables() });
  const provider = fixedProvider({
    price: { price: 27000, currency: "IDR", sourceType: "provider" },
    availability: { status: "available", sourceType: "provider" },
  });

  const first = await runCatalogSync({
    supabaseClient,
    provider,
    jobType: "scheduled",
    now,
  });
  const priceCount = supabaseClient.records.platform_offer_prices.length;
  const second = await runCatalogSync({
    supabaseClient,
    provider,
    jobType: "scheduled",
    now,
  });

  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(second.job.id, first.job.id);
  assert.equal(supabaseClient.records.catalog_price_sync_jobs.length, 1);
  assert.equal(
    supabaseClient.records.platform_offer_prices.length,
    priceCount
  );
});

test("active manual override blocks automatic price writes for that field", async () => {
  const tables = buildTables();
  tables.catalog_offer_overrides = [
    {
      id: "99999999-9999-4999-8999-999999999901",
      offer_id: offerId,
      platform_id: 1,
      price_override_active: true,
      override_price: 28000,
      price_override_set_at: hoursAgo(1),
      availability_override_active: false,
    },
  ];
  const supabaseClient = createFakeSupabase({ tables });
  const result = await runCatalogSync({
    supabaseClient,
    provider: fixedProvider({
      price: { price: 30000, currency: "IDR", sourceType: "provider" },
      availability: { status: "available", sourceType: "provider" },
    }),
    jobType: "manual",
    now,
  });

  assert.equal(result.job.status, "succeeded");
  assert.equal(supabaseClient.records.platform_offer_prices.length, 1);
  assert.equal(
    supabaseClient.records.platform_offer_prices[0].price,
    25000
  );
  assert.equal(supabaseClient.records.platform_offer_availability.length, 2);
});

test("active availability override blocks only availability writes", async () => {
  const tables = buildTables();
  tables.catalog_offer_overrides = [
    {
      id: "99999999-9999-4999-8999-999999999902",
      offer_id: offerId,
      platform_id: 1,
      price_override_active: false,
      availability_override_active: true,
      override_availability: "unavailable",
      availability_override_set_at: hoursAgo(1),
    },
  ];
  const supabaseClient = createFakeSupabase({ tables });
  const result = await runCatalogSync({
    supabaseClient,
    provider: fixedProvider({
      price: { price: 30000, currency: "IDR", sourceType: "provider" },
      availability: { status: "available", sourceType: "provider" },
    }),
    jobType: "manual",
    now,
  });

  assert.equal(result.job.status, "succeeded");
  assert.equal(supabaseClient.records.platform_offer_prices.length, 2);
  assert.equal(supabaseClient.records.platform_offer_prices[1].price, 30000);
  assert.equal(supabaseClient.records.platform_offer_availability.length, 1);
  assert.equal(
    supabaseClient.records.platform_offer_availability[0].status,
    "available"
  );
});

test("active price and availability overrides block both fields independently", async () => {
  const tables = buildTables();
  tables.catalog_offer_overrides = [
    {
      id: "99999999-9999-4999-8999-999999999903",
      offer_id: offerId,
      platform_id: 1,
      price_override_active: true,
      override_price: 28000,
      price_override_set_at: hoursAgo(1),
      availability_override_active: true,
      override_availability: "unavailable",
      availability_override_set_at: hoursAgo(1),
    },
  ];
  const supabaseClient = createFakeSupabase({ tables });
  const result = await runCatalogSync({
    supabaseClient,
    provider: fixedProvider({
      price: { price: 30000, currency: "IDR", sourceType: "provider" },
      availability: { status: "available", sourceType: "provider" },
    }),
    jobType: "manual",
    now,
  });

  assert.equal(result.job.status, "succeeded");
  assert.equal(supabaseClient.records.platform_offer_prices.length, 1);
  assert.equal(supabaseClient.records.platform_offer_availability.length, 1);
});

test("a run with skipped offers is reported as partial", async () => {
  const supabaseClient = createFakeSupabase({ tables: buildTables() });
  const result = await runCatalogSync({
    supabaseClient,
    provider: fixedProvider(null),
    jobType: "manual",
    now,
  });

  assert.equal(result.job.status, "partial");
  assert.equal(result.itemsSkipped, 1);
});

test("an open alert reuses its event key when severity escalates", async () => {
  const tables = buildTables();
  tables.platform_offer_prices[0].recorded_at = hoursAgo(80);
  tables.platform_offer_availability[0].recorded_at = hoursAgo(80);
  tables.catalog_stale_alerts = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
      offer_id: offerId,
      platform_id: 1,
      event_key: "catalog.price_update_stale:existing",
      stale_basis: "price",
      last_price_updated_at: hoursAgo(80),
      last_availability_updated_at: hoursAgo(80),
      hours_stale: 80,
      severity: "warning",
      opened_at: hoursAgo(10),
      closed_at: null,
      closed_reason: null,
    },
  ];
  const supabaseClient = createFakeSupabase({ tables });
  const events = [];

  const result = await runCatalogSync({
    supabaseClient,
    provider: fixedProvider({
      availability: { status: "available", sourceType: "provider" },
    }),
    jobType: "manual",
    now,
    eventSink: (event) => events.push(event),
  });

  assert.equal(result.job.status, "succeeded");
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].eventKey, "catalog.price_update_stale:existing");
  assert.equal(result.events[0].severity, "critical");
  assert.equal(events.length, 1);
  assert.equal(validateCatalogPriceAlertEvent(result.events[0]).eventKey, "catalog.price_update_stale:existing");
  assert.equal(supabaseClient.records.catalog_stale_alerts.length, 1);
  assert.equal(
    supabaseClient.records.catalog_stale_alerts[0].severity,
    "critical"
  );
});

test("demo data never closes a real stale alert", async () => {
  const tables = buildTables();
  tables.platform_offer_prices[0].recorded_at = hoursAgo(80);
  tables.platform_offer_availability[0].recorded_at = hoursAgo(80);
  tables.catalog_stale_alerts = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02",
      offer_id: offerId,
      platform_id: 1,
      event_key: "catalog.price_update_stale:existing-demo",
      stale_basis: "both",
      last_price_updated_at: hoursAgo(80),
      last_availability_updated_at: hoursAgo(80),
      hours_stale: 80,
      severity: "critical",
      opened_at: hoursAgo(10),
      closed_at: null,
      closed_reason: null,
    },
  ];
  const supabaseClient = createFakeSupabase({ tables });
  const events = [];

  const result = await runCatalogSync({
    supabaseClient,
    provider: fixedProvider({
      price: { price: 26000, currency: "IDR", sourceType: "demo" },
      availability: { status: "available", sourceType: "demo" },
    }),
    jobType: "manual",
    now,
    eventSink: (event) => events.push(event),
  });

  assert.equal(result.job.status, "succeeded");
  assert.equal(result.events.length, 0);
  assert.equal(events.length, 0);
  assert.equal(
    supabaseClient.records.catalog_stale_alerts[0].closed_at ?? null,
    null
  );
});

test("provider failure keeps the last valid data and records the failure", async () => {
  const supabaseClient = createFakeSupabase({ tables: buildTables() });
  const provider = {
    code: "provider",
    async fetchOfferSnapshot() {
      throw new Error("provider timeout");
    },
  };
  const result = await runCatalogSync({
    supabaseClient,
    provider,
    jobType: "manual",
    now,
  });

  assert.equal(result.job.status, "failed");
  assert.equal(result.job.itemsFailed, 1);
  assert.equal(supabaseClient.records.platform_offer_prices.length, 1);
  assert.equal(
    supabaseClient.records.platform_offer_prices[0].price,
    25000
  );
  assert.equal(supabaseClient.records.catalog_offer_sync_state.length, 1);
  assert.equal(
    supabaseClient.records.catalog_offer_sync_state[0].consecutive_failures,
    1
  );

  const second = await runCatalogSync({
    supabaseClient,
    provider,
    jobType: "manual",
    now,
  });

  assert.equal(second.job.status, "failed");
  assert.equal(supabaseClient.records.platform_offer_prices.length, 1);
  assert.equal(
    supabaseClient.records.catalog_offer_sync_state[0].consecutive_failures,
    2
  );
});

test("failed sync leaves an active manual override untouched", async () => {
  const tables = buildTables();
  tables.catalog_offer_overrides = [
    {
      id: "99999999-9999-4999-8999-999999999904",
      offer_id: offerId,
      platform_id: 1,
      price_override_active: true,
      override_price: 28000,
      price_override_set_at: hoursAgo(1),
      availability_override_active: false,
    },
  ];
  const supabaseClient = createFakeSupabase({ tables });
  const result = await runCatalogSync({
    supabaseClient,
    provider: {
      code: "provider",
      async fetchOfferSnapshot() {
        throw new Error("provider unavailable");
      },
    },
    jobType: "manual",
    now,
  });

  assert.equal(result.job.status, "failed");
  assert.equal(supabaseClient.records.platform_offer_prices.length, 1);
  assert.equal(
    supabaseClient.records.platform_offer_prices[0].price,
    25000
  );
  assert.equal(supabaseClient.records.catalog_offer_overrides.length, 1);
  assert.equal(
    supabaseClient.records.catalog_offer_overrides[0].price_override_active,
    true
  );
  assert.equal(
    supabaseClient.records.catalog_offer_overrides[0].override_price,
    28000
  );
  assert.equal(
    supabaseClient.records.catalog_offer_sync_state[0].consecutive_failures,
    1
  );
});

test("successful sync closes the open stale alert after fresh data arrives", async () => {
  const tables = buildTables();
  tables.catalog_stale_alerts = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa03",
      offer_id: offerId,
      platform_id: 1,
      event_key: `catalog.price_update_stale:${offerId}:gofood:${hoursAgo(30)}`,
      stale_basis: "price",
      last_price_updated_at: hoursAgo(30),
      last_availability_updated_at: hoursAgo(1),
      hours_stale: 30,
      severity: "warning",
      opened_at: hoursAgo(5),
      closed_at: null,
      closed_reason: null,
    },
  ];
  tables.platform_offer_availability[0].recorded_at = hoursAgo(1);
  const supabaseClient = createFakeSupabase({ tables });
  const events = [];
  const result = await runCatalogSync({
    supabaseClient,
    provider: fixedProvider({
      price: { price: 27000, currency: "IDR", sourceType: "provider" },
      availability: { status: "available", sourceType: "provider" },
    }),
    jobType: "manual",
    now,
    eventSink: (event) => events.push(event),
  });

  assert.equal(result.job.status, "succeeded");
  assert.equal(result.events.length, 0);
  assert.equal(events.length, 0);
  assert.equal(supabaseClient.records.catalog_stale_alerts.length, 1);
  assert.equal(
    supabaseClient.records.catalog_stale_alerts[0].closed_reason,
    "fresh_after_sync"
  );
  assert.ok(supabaseClient.records.catalog_stale_alerts[0].closed_at);
});

test("manual availability update closes a stale alert when data is fresh again", async () => {
  const tables = buildTables();
  tables.platform_offer_prices[0].recorded_at = hoursAgo(1);
  tables.catalog_stale_alerts = [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
      offer_id: offerId,
      platform_id: 1,
      event_key: "catalog.price_update_stale:test",
      stale_basis: "availability",
      last_price_updated_at: hoursAgo(1),
      last_availability_updated_at: hoursAgo(30),
      hours_stale: 30,
      severity: "warning",
      opened_at: hoursAgo(5),
      closed_at: null,
      closed_reason: null,
    },
  ];
  const supabaseClient = createFakeSupabase({ tables });

  const result = await recordManualOfferUpdate({
    supabaseClient,
    offerId,
    platformId: 1,
    field: "availability",
    recordedAt: now,
    now,
  });

  assert.equal(result.action, "close");
  assert.equal(result.alert.closed_reason, "fresh_after_manual_update");
  assert.ok(result.alert.closed_at);
});
