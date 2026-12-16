import assert from "node:assert/strict";
import test from "node:test";

import {
  normalizeAvailabilityStatus,
  shouldHideProduct,
  summarizeOfferAvailability,
} from "../lib/server/catalog/availability.js";

test("availability statuses are normalized safely", () => {
  assert.equal(normalizeAvailabilityStatus("AVAILABLE"), "available");
  assert.equal(normalizeAvailabilityStatus(" unavailable "), "unavailable");
  assert.equal(normalizeAvailabilityStatus("unknown"), "unknown");
  assert.equal(normalizeAvailabilityStatus("broken"), "unknown");
  assert.equal(normalizeAvailabilityStatus(null), "unknown");
});

test("a product stays visible when at least one platform is available", () => {
  const summary = summarizeOfferAvailability([
    {
      id: "a",
      is_active: true,
      platform_id: 1,
      platforms: { id: 1, code: "gofood", name: "GoFood" },
      platform_offer_availability: [
        { status: "unavailable", recorded_at: "2026-12-14T10:00:00.000Z" },
      ],
    },
    {
      id: "b",
      is_active: true,
      platform_id: 2,
      platforms: { id: 2, code: "grabfood", name: "GrabFood" },
      platform_offer_availability: [
        { status: "available", recorded_at: "2026-12-14T11:00:00.000Z" },
      ],
    },
  ]);

  assert.equal(summary.isVisible, true);
  assert.equal(summary.visibility, "visible");
  assert.equal(summary.availableCount, 1);
  assert.equal(summary.unavailableCount, 1);
  assert.equal(shouldHideProduct([]), false);
});

test("a product is hidden only when every active platform is unavailable", () => {
  const summary = summarizeOfferAvailability([
    {
      id: "a",
      is_active: true,
      platform_id: 1,
      platform_offer_availability: [
        { status: "unavailable", recorded_at: "2026-12-14T10:00:00.000Z" },
      ],
    },
    {
      id: "b",
      is_active: true,
      platform_id: 2,
      platform_offer_availability: [
        { status: "unavailable", recorded_at: "2026-12-14T11:00:00.000Z" },
      ],
    },
  ]);

  assert.equal(summary.isVisible, false);
  assert.equal(summary.visibility, "hidden");
  assert.equal(summary.unavailableCount, 2);
});

test("missing availability is treated as unknown and keeps the product visible", () => {
  const summary = summarizeOfferAvailability([
    {
      id: "a",
      is_active: true,
      platform_id: 1,
      platform_offer_availability: [],
    },
  ]);

  assert.equal(summary.isVisible, true);
  assert.equal(summary.unknownCount, 1);
  assert.equal(summary.platforms[0].status, "unknown");
});

test("inactive offers do not affect product visibility", () => {
  const summary = summarizeOfferAvailability([
    {
      id: "a",
      is_active: false,
      platform_id: 1,
      platform_offer_availability: [
        { status: "unavailable", recorded_at: "2026-12-14T10:00:00.000Z" },
      ],
    },
  ]);

  assert.equal(summary.platformCount, 0);
  assert.equal(summary.isVisible, true);
  assert.equal(summary.visibility, "unknown");
});
