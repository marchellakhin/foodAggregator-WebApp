import assert from "node:assert/strict";
import test from "node:test";

import {
  DemoProvider,
  ManualProvider,
  NullProvider,
  PROVIDER_CODE,
  createCatalogProvider,
  getSyncPeriod,
  getSyncPeriodStart,
} from "../lib/server/catalog/providers/index.js";

const offer = {
  id: "66666666-6666-4666-8666-666666666601",
  product_id: "33333333-3333-4333-8333-333333333301",
  platform_id: 1,
  is_active: true,
};

const platform = { id: 1, code: "gofood", name: "GoFood" };
const now = new Date("2026-12-14T12:20:00.000Z");

test("getSyncPeriodStart rounds down to a three-hour UTC bucket", () => {
  assert.equal(
    getSyncPeriodStart(now).toISOString(),
    "2026-12-14T12:00:00.000Z"
  );

  const period = getSyncPeriod(now);
  assert.equal(period.periodEnd.toISOString(), "2026-12-14T15:00:00.000Z");
  assert.equal(period.intervalHours, 3);
});

test("demo provider is deterministic within the same three-hour period", async () => {
  const provider = new DemoProvider();
  const first = await provider.fetchOfferSnapshot({
    offer,
    platform,
    latestPrice: { price: 25000, currency: "IDR" },
    now,
  });
  const second = await provider.fetchOfferSnapshot({
    offer,
    platform,
    latestPrice: { price: 99000, currency: "IDR" },
    now: new Date("2026-12-14T14:59:59.000Z"),
  });

  assert.equal(first.price.price, second.price.price);
  assert.equal(first.availability.status, second.availability.status);
  assert.equal(first.price.sourceType, PROVIDER_CODE.DEMO);
  assert.equal(first.availability.sourceType, PROVIDER_CODE.DEMO);
  assert.match(first.price.sourceReference, /^demo:/);
});

test("demo provider does not create a snapshot without offer and platform", async () => {
  const provider = new DemoProvider();

  assert.equal(
    await provider.fetchOfferSnapshot({ offer: null, platform }),
    null
  );
  assert.equal(
    await provider.fetchOfferSnapshot({ offer, platform: null }),
    null
  );
});

test("manual and null providers intentionally return no automatic data", async () => {
  assert.equal(
    await new ManualProvider().fetchOfferSnapshot({ offer, platform, now }),
    null
  );
  assert.equal(
    await new NullProvider().fetchOfferSnapshot({ offer, platform, now }),
    null
  );
});

test("provider registry creates supported providers and rejects unknown codes", () => {
  assert.equal(createCatalogProvider("demo").code, "demo");
  assert.equal(createCatalogProvider("MANUAL").code, "manual");
  assert.equal(createCatalogProvider("null").code, "null");
  assert.throws(() => createCatalogProvider("scraper"), /tidak dikenal/);
});
