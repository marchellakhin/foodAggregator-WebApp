import assert from "node:assert/strict";
import test from "node:test";

import {
  NOTIFICATION_EVENT,
} from "../lib/server/notification/events.js";
import {
  PRICE_SYNC_FIELD,
  PRICE_UPDATE_STALE_EVENT,
  STALE_BASIS,
  STALE_SEVERITY,
  buildPriceUpdateStaleEvent,
  buildScheduledJobKey,
  buildStaleAlertEventKey,
  buildSyncFailureState,
  buildSyncSuccessState,
  canCloseStaleAlert,
  computeHoursSince,
  decideStaleAlertAction,
  describeOfferSource,
  evaluateOfferFreshness,
  guardAutomaticUpdate,
  isDemoSource,
  resolveEffectiveOffer,
} from "../lib/server/catalog/price-sync.service.js";

const offerId = "66666666-6666-4666-8666-666666666601";
const now = new Date("2026-12-14T12:00:00.000Z");

function hoursAgo(hours) {
  return new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();
}

test("isDemoSource recognizes demo data case-insensitively", () => {
  assert.equal(isDemoSource("demo"), true);
  assert.equal(isDemoSource("  DEMO "), true);
  assert.equal(isDemoSource("provider"), false);
  assert.equal(isDemoSource(null), false);
});

test("computeHoursSince returns age in hours and clamps future timestamps", () => {
  assert.equal(computeHoursSince(hoursAgo(30), now), 30);
  assert.equal(computeHoursSince(hoursAgo(1.5), now), 1.5);
  assert.equal(computeHoursSince("2026-12-14T13:00:00.000Z", now), 0);
  assert.equal(computeHoursSince("not-a-date", now), null);
  assert.equal(computeHoursSince(null, now), null);
});

test("evaluateOfferFreshness excludes demo source from stale alerts", () => {
  const result = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(200),
    lastAvailabilityUpdatedAt: hoursAgo(200),
    sourceType: "demo",
    now,
  });

  assert.equal(result.isStale, false);
  assert.equal(result.reason, "demo_source");
  assert.equal(result.severity, null);
});

test("evaluateOfferFreshness ignores only the demo field in mixed data", () => {
  const staleAvailability = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(200),
    lastAvailabilityUpdatedAt: hoursAgo(30),
    priceSourceType: "demo",
    availabilitySourceType: "manual",
    now,
  });

  assert.equal(staleAvailability.isStale, true);
  assert.equal(staleAvailability.staleBasis, "availability");
  assert.equal(staleAvailability.hoursStale, 30);

  const freshAvailability = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(200),
    lastAvailabilityUpdatedAt: hoursAgo(1),
    priceSourceType: "demo",
    availabilitySourceType: "manual",
    now,
  });

  assert.equal(freshAvailability.isStale, false);
  assert.equal(freshAvailability.reason, "fresh");
});

test("evaluateOfferFreshness does not alert without timestamps", () => {
  const result = evaluateOfferFreshness({
    lastPriceUpdatedAt: null,
    lastAvailabilityUpdatedAt: null,
    sourceType: "provider",
    now,
  });

  assert.equal(result.isStale, false);
  assert.equal(result.reason, "missing_timestamps");
});

test("evaluateOfferFreshness treats 24 hours exactly as fresh", () => {
  const result = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(24),
    lastAvailabilityUpdatedAt: hoursAgo(24),
    sourceType: "provider",
    now,
  });

  assert.equal(result.isStale, false);
  assert.equal(result.reason, "fresh");
});

test("evaluateOfferFreshness flags only the stale field", () => {
  const result = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(30),
    lastAvailabilityUpdatedAt: hoursAgo(2),
    sourceType: "provider",
    now,
  });

  assert.equal(result.isStale, true);
  assert.equal(result.staleBasis, STALE_BASIS.PRICE);
  assert.equal(result.hoursStale, 30);
  assert.equal(result.severity, STALE_SEVERITY.WARNING);
});

test("evaluateOfferFreshness uses the oldest timestamp for both fields", () => {
  const result = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(30),
    lastAvailabilityUpdatedAt: hoursAgo(80),
    sourceType: "provider",
    now,
  });

  assert.equal(result.isStale, true);
  assert.equal(result.staleBasis, STALE_BASIS.BOTH);
  assert.equal(result.hoursStale, 80);
  assert.equal(result.severity, STALE_SEVERITY.CRITICAL);
});

test("evaluateOfferFreshness escalates to critical at 72 hours", () => {
  const result = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(72),
    lastAvailabilityUpdatedAt: hoursAgo(1),
    sourceType: "provider",
    now,
  });

  assert.equal(result.isStale, true);
  assert.equal(result.severity, STALE_SEVERITY.CRITICAL);
});

test("buildStaleAlertEventKey produces a deterministic idempotency key", () => {
  const anchorAt = hoursAgo(30);

  assert.equal(
    buildStaleAlertEventKey({ offerId, platformCode: "gofood", anchorAt }),
    `catalog.price_update_stale:${offerId}:gofood:${anchorAt}`
  );
});

test("buildPriceUpdateStaleEvent derives the event contract from freshness", () => {
  const evaluation = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(30),
    lastAvailabilityUpdatedAt: hoursAgo(2),
    sourceType: "provider",
    now,
  });

  const event = buildPriceUpdateStaleEvent({
    offerId,
    platformCode: "gofood",
    evaluation,
    occurredAt: now,
  });

  assert.equal(event.event, PRICE_UPDATE_STALE_EVENT);
  assert.equal(event.offerId, offerId);
  assert.equal(event.platformCode, "gofood");
  assert.equal(event.staleBasis, STALE_BASIS.PRICE);
  assert.equal(event.hoursStale, 30);
  assert.equal(event.severity, STALE_SEVERITY.WARNING);
  assert.equal(event.lastPriceUpdatedAt, hoursAgo(30));
  assert.equal(event.lastAvailabilityUpdatedAt, hoursAgo(2));
  assert.equal(event.occurredAt, now.toISOString());
  assert.equal(
    event.eventKey,
    `catalog.price_update_stale:${offerId}:gofood:${hoursAgo(30)}`
  );
});

test("buildPriceUpdateStaleEvent reuses an open alert key", () => {
  const evaluation = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(30),
    lastAvailabilityUpdatedAt: hoursAgo(2),
    sourceType: "provider",
    now,
  });

  const event = buildPriceUpdateStaleEvent({
    offerId,
    platformCode: "gofood",
    evaluation,
    eventKey: "catalog.price_update_stale:existing",
    occurredAt: now,
  });

  assert.equal(event.eventKey, "catalog.price_update_stale:existing");
});

test("resolveEffectiveOffer lets an override win per field", () => {
  const override = {
    price_override_active: true,
    override_price: 25000,
    price_override_set_at: "2026-12-14T10:00:00.000Z",
    availability_override_active: false,
    override_availability: null,
  };
  const latestPrice = {
    price: 30000,
    currency: "IDR",
    source_type: "provider",
    recorded_at: hoursAgo(30),
  };
  const latestAvailability = {
    status: "available",
    source_type: "provider",
    recorded_at: hoursAgo(2),
  };

  const result = resolveEffectiveOffer({
    override,
    latestPrice,
    latestAvailability,
  });

  assert.equal(result.price.price, 25000);
  assert.equal(result.price.sourceType, "override");
  assert.equal(result.price.overridden, true);
  assert.equal(result.price.recordedAt, "2026-12-14T10:00:00.000Z");
  assert.equal(result.price.dataStatus, "actual");
  assert.equal(result.price.verificationStatus, "unverified");
  assert.equal(result.availability.status, "available");
  assert.equal(result.availability.sourceType, "provider");
  assert.equal(result.availability.overridden, false);
  assert.equal(result.availability.dataStatus, "actual");
  assert.equal(result.availability.verificationStatus, "unverified");
  assert.equal(result.hasActiveOverride, true);
});

test("resolveEffectiveOffer falls back to latest catalog values", () => {
  const result = resolveEffectiveOffer({
    override: null,
    latestPrice: {
      price: "18000",
      currency: "IDR",
      source_type: "provider",
      recorded_at: hoursAgo(3),
    },
    latestAvailability: {
      status: "unavailable",
      source_type: "provider",
      recorded_at: hoursAgo(4),
    },
  });

  assert.equal(result.price.price, 18000);
  assert.equal(result.price.overridden, false);
  assert.equal(result.price.dataStatus, "actual");
  assert.equal(result.availability.status, "unavailable");
  assert.equal(result.hasActiveOverride, false);
});

test("source provenance separates demo, actual, and missing data", () => {
  assert.deepEqual(describeOfferSource(" DEMO "), {
    dataStatus: "demo",
    verificationStatus: "simulated",
    isDemo: true,
  });
  assert.deepEqual(describeOfferSource("manual"), {
    dataStatus: "actual",
    verificationStatus: "unverified",
    isDemo: false,
  });
  assert.deepEqual(describeOfferSource(null), {
    dataStatus: "unknown",
    verificationStatus: "unknown",
    isDemo: false,
  });

  const result = resolveEffectiveOffer({
    latestPrice: {
      price: 26000,
      currency: "IDR",
      source_type: "demo",
      recorded_at: hoursAgo(1),
    },
  });

  assert.equal(result.price.dataStatus, "demo");
  assert.equal(result.price.verificationStatus, "simulated");
  assert.equal(result.price.isDemo, true);
  assert.equal(result.price.sourceType, "demo");
  assert.equal(result.availability.dataStatus, "unknown");
  assert.equal(result.availability.verificationStatus, "unknown");
});

test("guardAutomaticUpdate blocks only the overridden field", () => {
  const override = {
    price_override_active: true,
    price_override_set_at: "2026-12-14T10:00:00.000Z",
    price_override_set_by: "11111111-1111-4111-8111-111111111111",
    availability_override_active: false,
  };

  const priceGuard = guardAutomaticUpdate({
    override,
    field: PRICE_SYNC_FIELD.PRICE,
  });
  assert.equal(priceGuard.allowed, false);
  assert.equal(priceGuard.reason, "manual_override_active");

  const availabilityGuard = guardAutomaticUpdate({
    override,
    field: PRICE_SYNC_FIELD.AVAILABILITY,
  });
  assert.equal(availabilityGuard.allowed, true);
  assert.equal(availabilityGuard.reason, null);
});

test("decideStaleAlertAction creates, reuses, escalates, and closes alerts", () => {
  const staleEvaluation = {
    isStale: true,
    staleBasis: STALE_BASIS.PRICE,
    hoursStale: 30,
    severity: STALE_SEVERITY.WARNING,
    lastPriceUpdatedAt: hoursAgo(30),
    lastAvailabilityUpdatedAt: null,
  };

  assert.deepEqual(
    decideStaleAlertAction({ openAlert: null, evaluation: staleEvaluation }),
    { action: "create", severity: STALE_SEVERITY.WARNING, hoursStale: 30 }
  );

  const openAlert = {
    id: "alert-1",
    event_key: "catalog.price_update_stale:existing",
    stale_basis: STALE_BASIS.PRICE,
    severity: STALE_SEVERITY.WARNING,
  };

  const reused = decideStaleAlertAction({
    openAlert,
    evaluation: {
      ...staleEvaluation,
      severity: STALE_SEVERITY.CRITICAL,
      hoursStale: 80,
    },
  });

  assert.equal(reused.action, "reuse");
  assert.equal(reused.eventKey, "catalog.price_update_stale:existing");
  assert.equal(reused.escalate, true);

  const fresh = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(1),
    lastAvailabilityUpdatedAt: hoursAgo(1),
    sourceType: "provider",
    now,
  });

  assert.equal(
    decideStaleAlertAction({ openAlert, evaluation: fresh }).action,
    "close"
  );
  assert.equal(
    decideStaleAlertAction({ openAlert: null, evaluation: fresh }).action,
    "none"
  );
});

test("decideStaleAlertAction keeps an alert when freshness is not real", () => {
  const openAlert = {
    id: "alert-1",
    event_key: "catalog.price_update_stale:existing",
    stale_basis: STALE_BASIS.PRICE,
    severity: STALE_SEVERITY.WARNING,
  };
  const demo = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(1),
    lastAvailabilityUpdatedAt: hoursAgo(1),
    sourceType: "demo",
    now,
  });
  const missing = evaluateOfferFreshness({ now });

  assert.equal(
    decideStaleAlertAction({ openAlert, evaluation: demo }).action,
    "none"
  );
  assert.equal(
    decideStaleAlertAction({ openAlert, evaluation: missing }).action,
    "none"
  );
});

test("decideStaleAlertAction closes only the alert basis that is non-demo fresh", () => {
  const priceAlert = {
    id: "alert-price",
    event_key: "catalog.price_update_stale:price",
    stale_basis: STALE_BASIS.PRICE,
    severity: STALE_SEVERITY.WARNING,
  };
  const availabilityAlert = {
    id: "alert-availability",
    event_key: "catalog.price_update_stale:availability",
    stale_basis: STALE_BASIS.AVAILABILITY,
    severity: STALE_SEVERITY.WARNING,
  };
  const bothAlert = {
    id: "alert-both",
    event_key: "catalog.price_update_stale:both",
    stale_basis: STALE_BASIS.BOTH,
    severity: STALE_SEVERITY.CRITICAL,
  };
  const demoPriceWithFreshAvailability = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(1),
    lastAvailabilityUpdatedAt: hoursAgo(1),
    priceSourceType: "demo",
    availabilitySourceType: "manual",
    now,
  });
  const freshPriceWithDemoAvailability = evaluateOfferFreshness({
    lastPriceUpdatedAt: hoursAgo(1),
    lastAvailabilityUpdatedAt: hoursAgo(1),
    priceSourceType: "manual",
    availabilitySourceType: "demo",
    now,
  });
  const missingPrice = evaluateOfferFreshness({
    lastPriceUpdatedAt: null,
    lastAvailabilityUpdatedAt: hoursAgo(1),
    priceSourceType: "manual",
    availabilitySourceType: "manual",
    now,
  });

  assert.equal(
    canCloseStaleAlert({
      openAlert: priceAlert,
      evaluation: demoPriceWithFreshAvailability,
    }),
    false
  );
  assert.equal(
    decideStaleAlertAction({
      openAlert: priceAlert,
      evaluation: demoPriceWithFreshAvailability,
    }).action,
    "none"
  );
  assert.equal(
    decideStaleAlertAction({
      openAlert: bothAlert,
      evaluation: demoPriceWithFreshAvailability,
    }).action,
    "none"
  );
  assert.equal(
    decideStaleAlertAction({
      openAlert: availabilityAlert,
      evaluation: demoPriceWithFreshAvailability,
    }).action,
    "close"
  );
  assert.equal(
    decideStaleAlertAction({
      openAlert: priceAlert,
      evaluation: freshPriceWithDemoAvailability,
    }).action,
    "close"
  );
  assert.equal(
    decideStaleAlertAction({
      openAlert: availabilityAlert,
      evaluation: freshPriceWithDemoAvailability,
    }).action,
    "none"
  );
  assert.equal(
    decideStaleAlertAction({
      openAlert: priceAlert,
      evaluation: missingPrice,
    }).action,
    "none"
  );
});

test("buildScheduledJobKey normalizes provider and period", () => {
  assert.equal(
    buildScheduledJobKey({
      providerCode: "GoFood",
      periodStart: "2026-12-14T03:00:00.000Z",
    }),
    "scheduled:gofood:2026-12-14T03:00:00.000Z"
  );
});

test("buildSyncSuccessState resets failures and keeps untouched timestamps", () => {
  const previousState = {
    last_success_at: hoursAgo(5),
    last_price_updated_at: hoursAgo(5),
    last_availability_updated_at: hoursAgo(6),
    consecutive_failures: 2,
    last_error: "old error",
  };

  const result = buildSyncSuccessState({
    previousState,
    attemptedAt: now,
    priceUpdated: true,
  });

  assert.equal(result.last_attempt_at, now.toISOString());
  assert.equal(result.last_success_at, now.toISOString());
  assert.equal(result.last_price_updated_at, now.toISOString());
  assert.equal(
    result.last_availability_updated_at,
    previousState.last_availability_updated_at
  );
  assert.equal(result.consecutive_failures, 0);
  assert.equal(result.last_error, null);
});

test("buildSyncFailureState preserves the last valid timestamps", () => {
  const previousState = {
    last_success_at: hoursAgo(5),
    last_price_updated_at: hoursAgo(5),
    last_availability_updated_at: hoursAgo(6),
    consecutive_failures: 2,
  };

  const result = buildSyncFailureState({
    previousState,
    attemptedAt: now,
    error: new Error("timeout"),
  });

  assert.equal(result.last_attempt_at, now.toISOString());
  assert.equal(result.last_success_at, previousState.last_success_at);
  assert.equal(result.last_price_updated_at, previousState.last_price_updated_at);
  assert.equal(
    result.last_availability_updated_at,
    previousState.last_availability_updated_at
  );
  assert.equal(result.consecutive_failures, 3);
  assert.equal(result.last_error, "timeout");
});

test("P2 stale event name stays aligned with the P3 notification contract", () => {
  assert.equal(PRICE_UPDATE_STALE_EVENT, NOTIFICATION_EVENT.PRICE_UPDATE_STALE);
});

test("price sync policy rejects invalid input", () => {
  assert.throws(
    () => evaluateOfferFreshness({ now: "not-a-date" }),
    (error) => error.code === "INVALID_INPUT"
  );
  assert.throws(
    () => buildScheduledJobKey({ periodStart: null }),
    (error) => error.code === "INVALID_INPUT"
  );
  assert.throws(
    () => guardAutomaticUpdate({ field: "unknown" }),
    (error) => error.code === "INVALID_INPUT"
  );
});
