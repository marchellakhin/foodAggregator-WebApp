import assert from "node:assert/strict";
import test from "node:test";

import {
  getSyncStatus,
  listSyncOffers,
} from "../lib/server/catalog/sync/dashboard.service.js";
import { createFakeSupabase } from "./helpers/fake-supabase.mjs";

const now = new Date("2026-12-14T12:20:00.000Z");
const productId = "33333333-3333-4333-8333-333333333301";
const staleOfferId = "66666666-6666-4666-8666-666666666601";
const demoOfferId = "66666666-6666-4666-8666-666666666602";

function hoursAgo(hours) {
  return new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();
}

function buildClient() {
  return createFakeSupabase({
    tables: {
      platforms: [
        { id: 1, code: "gofood", name: "GoFood" },
        { id: 2, code: "grabfood", name: "GrabFood" },
      ],
      products: [
        { id: productId, name: "DEMO Nasi Ayam", restaurant_id: "rest-1" },
      ],
      platform_offers: [
        {
          id: staleOfferId,
          product_id: productId,
          platform_id: 1,
          is_active: true,
          external_product_id: "ext-1",
        },
        {
          id: demoOfferId,
          product_id: productId,
          platform_id: 2,
          is_active: true,
          external_product_id: "ext-2",
        },
      ],
      platform_offer_prices: [
        {
          id: "77777777-7777-4777-8777-777777777701",
          offer_id: staleOfferId,
          price: 25000,
          currency: "IDR",
          source_type: "manual",
          recorded_at: hoursAgo(30),
        },
        {
          id: "77777777-7777-4777-8777-777777777702",
          offer_id: demoOfferId,
          price: 26000,
          currency: "IDR",
          source_type: "demo",
          recorded_at: hoursAgo(1),
        },
      ],
      platform_offer_availability: [
        {
          id: "88888888-8888-4888-8888-888888888801",
          offer_id: staleOfferId,
          status: "available",
          source_type: "manual",
          recorded_at: hoursAgo(30),
        },
        {
          id: "88888888-8888-4888-8888-888888888802",
          offer_id: demoOfferId,
          status: "available",
          source_type: "demo",
          recorded_at: hoursAgo(1),
        },
      ],
      catalog_offer_overrides: [
        {
          id: "99999999-9999-4999-8999-999999999901",
          offer_id: staleOfferId,
          platform_id: 1,
          price_override_active: true,
          override_price: 27000,
          price_override_set_at: hoursAgo(1),
          availability_override_active: false,
        },
      ],
      catalog_stale_alerts: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
          offer_id: staleOfferId,
          platform_id: 1,
          event_key: "catalog.price_update_stale:test",
          stale_basis: "price",
          hours_stale: 30,
          severity: "warning",
          opened_at: hoursAgo(2),
          closed_at: null,
        },
      ],
    },
  });
}

test("sync offers dashboard classifies stale and demo offers", async () => {
  const supabaseClient = buildClient();
  const result = await listSyncOffers({
    supabaseClient,
    page: 1,
    pageSize: 20,
    now,
  });

  assert.equal(result.pagination.total, 2);
  assert.equal(result.summary.stale, 1);
  assert.equal(result.summary.demo, 1);

  const stale = result.items.find((item) => item.offerId === staleOfferId);
  assert.equal(stale.status, "stale");
  assert.equal(stale.platform.code, "gofood");
  assert.equal(stale.override.priceOverrideActive, true);
  assert.equal(stale.effective.price.price, 27000);
  assert.equal(stale.effective.price.dataStatus, "actual");
  assert.equal(stale.effective.price.verificationStatus, "unverified");
  assert.equal(stale.effective.availability.dataStatus, "actual");
  assert.equal(stale.openAlert.severity, "warning");

  const demo = result.items.find((item) => item.offerId === demoOfferId);
  assert.equal(demo.status, "demo");
  assert.equal(demo.effective.price.dataStatus, "demo");
  assert.equal(demo.effective.price.verificationStatus, "simulated");
  assert.equal(demo.effective.price.isDemo, true);
  assert.equal(demo.effective.availability.dataStatus, "demo");
  assert.equal(demo.effective.availability.verificationStatus, "simulated");
});

test("mixed demo and fresh manual data is classified as fresh", async () => {
  const mixedOfferId = "66666666-6666-4666-8666-666666666603";
  const supabaseClient = buildClient();
  supabaseClient.records.platform_offers.push({
    id: mixedOfferId,
    product_id: productId,
    platform_id: 1,
    is_active: true,
    external_product_id: "ext-3",
  });
  supabaseClient.records.platform_offer_prices.push({
    id: "77777777-7777-4777-8777-777777777703",
    offer_id: mixedOfferId,
    price: 24000,
    currency: "IDR",
    source_type: "demo",
    recorded_at: hoursAgo(1),
  });
  supabaseClient.records.platform_offer_availability.push({
    id: "88888888-8888-4888-8888-888888888803",
    offer_id: mixedOfferId,
    status: "available",
    source_type: "manual",
    recorded_at: hoursAgo(1),
  });

  const result = await listSyncOffers({
    supabaseClient,
    page: 1,
    pageSize: 20,
    now,
  });

  const mixed = result.items.find((item) => item.offerId === mixedOfferId);
  assert.equal(mixed.status, "fresh");
  assert.equal(result.summary.fresh, 1);
  assert.equal(result.summary.demo, 1);
});

test("an offer with only a failed sync attempt is never synced", async () => {
  const failedOfferId = "66666666-6666-4666-8666-666666666604";
  const supabaseClient = buildClient();
  supabaseClient.records.platform_offers.push({
    id: failedOfferId,
    product_id: productId,
    platform_id: 2,
    is_active: true,
    external_product_id: "ext-4",
  });
  supabaseClient.records.catalog_offer_sync_state = [
    {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01",
      offer_id: failedOfferId,
      platform_id: 2,
      last_attempt_at: hoursAgo(1),
      last_success_at: null,
      last_price_updated_at: null,
      last_availability_updated_at: null,
      consecutive_failures: 1,
      last_error: "provider timeout",
    },
  ];

  const result = await listSyncOffers({
    supabaseClient,
    page: 1,
    pageSize: 20,
    now,
  });

  const failed = result.items.find((item) => item.offerId === failedOfferId);
  assert.equal(failed.status, "never_synced");
  assert.equal(failed.syncState.consecutiveFailures, 1);
  assert.equal(result.summary.neverSynced, 1);
});

test("sync offers dashboard filters by status and platform", async () => {
  const supabaseClient = buildClient();
  const staleOnly = await listSyncOffers({
    supabaseClient,
    page: 1,
    pageSize: 20,
    status: "stale",
    platformId: 1,
    now,
  });

  assert.equal(staleOnly.pagination.total, 1);
  assert.equal(staleOnly.items[0].offerId, staleOfferId);
});

test("sync status reports scheduler and operational counts without secrets", async () => {
  const supabaseClient = buildClient();
  const result = await getSyncStatus({
    supabaseClient,
    now,
    env: {
      CATALOG_SYNC_SECRET: "super-secret-value",
      CATALOG_SYNC_PROVIDER: "demo",
      CATALOG_SYNC_SCHEDULER_ENABLED: "true",
    },
  });

  assert.equal(result.scheduler.mode, "external_cron");
  assert.equal(result.scheduler.intervalHours, 3);
  assert.equal(result.scheduler.secretConfigured, true);
  assert.equal(result.scheduler.enabled, true);
  assert.equal(result.scheduler.configured, true);
  assert.equal(result.scheduler.providerCode, "demo");
  assert.equal(result.counts.openAlerts, 1);
  assert.equal(result.counts.activePriceOverrides, 1);
  assert.equal(result.job, null);
  assert.equal(JSON.stringify(result).includes("super-secret-value"), false);
});

test("sync status reports a secret-only scheduler as not configured", async () => {
  const supabaseClient = buildClient();
  const result = await getSyncStatus({
    supabaseClient,
    now,
    env: {
      CATALOG_SYNC_SECRET: "super-secret-value",
      CATALOG_SYNC_PROVIDER: "demo",
    },
  });

  assert.equal(result.scheduler.secretConfigured, true);
  assert.equal(result.scheduler.enabled, false);
  assert.equal(result.scheduler.configured, false);
});

test("sync status flags failed and stuck jobs instead of reporting success", async () => {
  const supabaseClient = buildClient();
  const stuckAt = hoursAgo(3);
  supabaseClient.records.catalog_price_sync_jobs = [
    {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccc01",
      job_key: "scheduled:demo:stuck",
      job_type: "scheduled",
      provider_code: "demo",
      status: "running",
      started_at: stuckAt,
      finished_at: null,
      items_total: 0,
      items_succeeded: 0,
      items_failed: 0,
      error_summary: null,
      triggered_by: null,
      created_at: stuckAt,
    },
    {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccc02",
      job_key: "scheduled:demo:failed",
      job_type: "scheduled",
      provider_code: "demo",
      status: "failed",
      started_at: hoursAgo(6),
      finished_at: hoursAgo(6),
      items_total: 2,
      items_succeeded: 0,
      items_failed: 2,
      error_summary: "provider timeout",
      triggered_by: null,
      created_at: hoursAgo(6),
    },
  ];

  const result = await getSyncStatus({
    supabaseClient,
    now,
    env: {
      CATALOG_SYNC_SECRET: "super-secret-value",
      CATALOG_SYNC_SCHEDULER_ENABLED: "true",
    },
  });

  assert.equal(result.job.status, "running");
  assert.equal(result.job.isStuck, true);
  assert.equal(result.scheduler.hasStuckJob, true);
  assert.equal(result.counts.stuckJobs, 1);
  assert.equal(result.counts.failedJobs, 1);
  assert.equal(result.recentJobs[1].status, "failed");
  assert.equal(result.recentJobs[1].isStuck, false);
});
