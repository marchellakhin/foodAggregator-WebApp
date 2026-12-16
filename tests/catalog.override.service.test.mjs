import assert from "node:assert/strict";
import test from "node:test";

import {
  getOfferOverride,
  releaseOfferOverride,
  upsertOfferOverride,
} from "../lib/server/catalog/override.service.js";
import { createFakeSupabase } from "./helpers/fake-supabase.mjs";

const offerId = "66666666-6666-4666-8666-666666666601";
const productId = "33333333-3333-4333-8333-333333333301";
const userId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01";
const now = new Date("2026-12-14T12:20:00.000Z");

function buildClient() {
  return createFakeSupabase({
    tables: {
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
          recorded_at: "2026-12-14T10:00:00.000Z",
        },
      ],
      platform_offer_availability: [
        {
          id: "88888888-8888-4888-8888-888888888801",
          offer_id: offerId,
          status: "available",
          source_type: "manual",
          recorded_at: "2026-12-14T10:00:00.000Z",
        },
      ],
    },
  });
}

test("upsert offers a manual price override that wins over latest data", async () => {
  const supabaseClient = buildClient();
  const result = await upsertOfferOverride({
    supabaseClient,
    offerId,
    userId,
    now,
    body: {
      priceOverrideActive: true,
      overridePrice: 28000,
      priceOverrideReason: "Koreksi harga manual",
    },
  });

  assert.equal(result.override.priceOverrideActive, true);
  assert.equal(result.override.overridePrice, 28000);
  assert.equal(result.override.priceOverrideSetBy, userId);
  assert.equal(result.effective.price.overridden, true);
  assert.equal(result.effective.price.sourceType, "override");
  assert.equal(result.effective.price.price, 28000);
  assert.equal(result.effective.availability.overridden, false);
  assert.equal(result.effective.availability.status, "available");
});

test("price and availability overrides are independent", async () => {
  const supabaseClient = buildClient();

  await upsertOfferOverride({
    supabaseClient,
    offerId,
    userId,
    now,
    body: {
      priceOverrideActive: true,
      overridePrice: 28000,
      availabilityOverrideActive: true,
      overrideAvailability: "unavailable",
    },
  });

  const afterRelease = await releaseOfferOverride({
    supabaseClient,
    offerId,
    field: "price",
    reason: "Lepas override harga",
    now,
  });

  assert.equal(afterRelease.released, true);
  assert.equal(afterRelease.override.priceOverrideActive, false);
  assert.equal(afterRelease.override.availabilityOverrideActive, true);

  const current = await getOfferOverride({ supabaseClient, offerId });
  assert.equal(current.effective.price.overridden, false);
  assert.equal(current.effective.price.price, 25000);
  assert.equal(current.effective.availability.overridden, true);
  assert.equal(current.effective.availability.status, "unavailable");
});

test("active overrides require a value", async () => {
  const supabaseClient = buildClient();

  await assert.rejects(
    () =>
      upsertOfferOverride({
        supabaseClient,
        offerId,
        userId,
        now,
        body: { priceOverrideActive: true },
      }),
    /overridePrice wajib diisi/
  );

  await assert.rejects(
    () =>
      upsertOfferOverride({
        supabaseClient,
        offerId,
        userId,
        now,
        body: { availabilityOverrideActive: true },
      }),
    /overrideAvailability wajib diisi/
  );
});

test("releasing when no override exists is a no-op", async () => {
  const supabaseClient = buildClient();
  const result = await releaseOfferOverride({
    supabaseClient,
    offerId,
    field: "all",
    now,
  });

  assert.equal(result.released, false);
  assert.equal(result.override, null);
});
