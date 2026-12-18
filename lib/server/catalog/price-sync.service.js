import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";
import { toNumber } from "./mappers.js";

export const PRICE_UPDATE_STALE_EVENT = "catalog.price_update_stale";
export const PRICE_SYNC_DEMO_SOURCE = "demo";
export const PRICE_SYNC_DEFAULT_STALE_HOURS = 24;
export const PRICE_SYNC_DEFAULT_CRITICAL_HOURS = 72;

export const PRICE_SYNC_FIELD = Object.freeze({
  PRICE: "price",
  AVAILABILITY: "availability",
});

export const STALE_BASIS = Object.freeze({
  PRICE: "price",
  AVAILABILITY: "availability",
  BOTH: "both",
});

export const STALE_SEVERITY = Object.freeze({
  WARNING: "warning",
  CRITICAL: "critical",
});

export const AVAILABILITY_STATUSES = Object.freeze([
  "available",
  "unavailable",
  "unknown",
]);

export const SOURCE_DATA_STATUS = Object.freeze({
  DEMO: "demo",
  ACTUAL: "actual",
  UNKNOWN: "unknown",
});

export const SOURCE_VERIFICATION_STATUS = Object.freeze({
  SIMULATED: "simulated",
  UNVERIFIED: "unverified",
  UNKNOWN: "unknown",
});

const MS_PER_HOUR = 60 * 60 * 1000;
const MAX_ERROR_LENGTH = 2000;

function invalidInput(message, details) {
  return new CatalogServiceError(message, {
    code: CATALOG_ERROR.INVALID_INPUT,
    status: 400,
    details,
  });
}

function requiredText(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw invalidInput(`${fieldName} wajib diisi`);
  }

  return value.trim();
}

function toValidDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  return null;
}

function toIso(value) {
  const date = toValidDate(value);
  return date ? date.toISOString() : null;
}

function roundHours(value) {
  return Math.round(value * 100) / 100;
}

function assertPositiveNumber(value, fieldName) {
  const parsed = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw invalidInput(`${fieldName} harus berupa angka lebih dari 0`);
  }

  return parsed;
}

function normalizeAvailability(value) {
  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim().toLowerCase();
  return AVAILABILITY_STATUSES.includes(normalized) ? normalized : null;
}

function normalizeError(error) {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";

  const normalized = message.trim().slice(0, MAX_ERROR_LENGTH);
  return normalized || "Unknown sync failure";
}

function resolveStaleAnchor(evaluation) {
  const priceAt = toValidDate(evaluation?.lastPriceUpdatedAt);
  const availabilityAt = toValidDate(evaluation?.lastAvailabilityUpdatedAt);

  if (evaluation?.staleBasis === STALE_BASIS.PRICE) {
    if (!priceAt) {
      throw invalidInput("lastPriceUpdatedAt wajib diisi untuk staleBasis price");
    }
    return priceAt;
  }

  if (evaluation?.staleBasis === STALE_BASIS.AVAILABILITY) {
    if (!availabilityAt) {
      throw invalidInput(
        "lastAvailabilityUpdatedAt wajib diisi untuk staleBasis availability"
      );
    }
    return availabilityAt;
  }

  if (!priceAt || !availabilityAt) {
    throw invalidInput(
      "lastPriceUpdatedAt dan lastAvailabilityUpdatedAt wajib diisi untuk staleBasis both"
    );
  }

  return priceAt.getTime() <= availabilityAt.getTime() ? priceAt : availabilityAt;
}

export function isDemoSource(sourceType) {
  return (
    typeof sourceType === "string" &&
    sourceType.trim().toLowerCase() === PRICE_SYNC_DEMO_SOURCE
  );
}

export function computeHoursSince(value, now = new Date()) {
  const then = toValidDate(value);
  const current = toValidDate(now);

  if (!then || !current) {
    return null;
  }

  const diff = current.getTime() - then.getTime();
  return diff <= 0 ? 0 : diff / MS_PER_HOUR;
}

function evaluateFreshnessField({
  updatedAt,
  sourceType,
  current,
  staleThreshold,
}) {
  const normalizedSource =
    typeof sourceType === "string" && sourceType.trim().length > 0
      ? sourceType.trim()
      : null;
  const isDemo = isDemoSource(normalizedSource);
  const hoursSince = isDemo
    ? null
    : computeHoursSince(updatedAt, current);

  return {
    sourceType: normalizedSource,
    isDemo,
    hasTimestamp: toValidDate(updatedAt) !== null,
    hoursSince,
    isStale: hoursSince !== null && hoursSince > staleThreshold,
    isFresh: !isDemo && hoursSince !== null && hoursSince <= staleThreshold,
  };
}

export function evaluateOfferFreshness({
  lastPriceUpdatedAt = null,
  lastAvailabilityUpdatedAt = null,
  sourceType = null,
  priceSourceType = null,
  availabilitySourceType = null,
  now = new Date(),
  staleHours = PRICE_SYNC_DEFAULT_STALE_HOURS,
  criticalHours = PRICE_SYNC_DEFAULT_CRITICAL_HOURS,
} = {}) {
  const current = toValidDate(now);

  if (!current) {
    throw invalidInput("now harus berupa tanggal yang valid");
  }

  const staleThreshold = assertPositiveNumber(staleHours, "staleHours");
  const criticalThreshold = assertPositiveNumber(criticalHours, "criticalHours");

  if (criticalThreshold < staleThreshold) {
    throw invalidInput("criticalHours tidak boleh lebih kecil dari staleHours");
  }

  const priceField = evaluateFreshnessField({
    updatedAt: lastPriceUpdatedAt,
    sourceType: priceSourceType ?? sourceType,
    current,
    staleThreshold,
  });
  const availabilityField = evaluateFreshnessField({
    updatedAt: lastAvailabilityUpdatedAt,
    sourceType: availabilitySourceType ?? sourceType,
    current,
    staleThreshold,
  });
  const fields = {
    price: priceField,
    availability: availabilityField,
  };
  const base = {
    isStale: false,
    staleBasis: null,
    hoursStale: 0,
    severity: null,
    lastPriceUpdatedAt: toIso(lastPriceUpdatedAt),
    lastAvailabilityUpdatedAt: toIso(lastAvailabilityUpdatedAt),
    fields,
  };

  if (priceField.isDemo && availabilityField.isDemo) {
    return { ...base, reason: "demo_source" };
  }

  const priceHours = priceField.hoursSince;
  const availabilityHours = availabilityField.hoursSince;

  if (priceHours === null && availabilityHours === null) {
    return {
      ...base,
      reason:
        priceField.isDemo || availabilityField.isDemo
          ? "demo_source"
          : "missing_timestamps",
    };
  }

  const priceStale = priceField.isStale;
  const availabilityStale = availabilityField.isStale;

  if (!priceStale && !availabilityStale) {
    return { ...base, reason: "fresh" };
  }

  let staleBasis;

  if (priceStale && availabilityStale) {
    staleBasis = STALE_BASIS.BOTH;
  } else if (priceStale) {
    staleBasis = STALE_BASIS.PRICE;
  } else {
    staleBasis = STALE_BASIS.AVAILABILITY;
  }

  const staleAge =
    staleBasis === STALE_BASIS.BOTH
      ? Math.max(priceHours, availabilityHours)
      : staleBasis === STALE_BASIS.PRICE
        ? priceHours
        : availabilityHours;

  return {
    isStale: true,
    staleBasis,
    hoursStale: roundHours(staleAge),
    severity:
      staleAge >= criticalThreshold
        ? STALE_SEVERITY.CRITICAL
        : STALE_SEVERITY.WARNING,
    reason: "stale",
    lastPriceUpdatedAt: base.lastPriceUpdatedAt,
    lastAvailabilityUpdatedAt: base.lastAvailabilityUpdatedAt,
    fields,
  };
}

export function buildStaleAlertEventKey({ offerId, platformCode, anchorAt } = {}) {
  const id = requiredText(offerId, "offerId");
  const platform = requiredText(platformCode, "platformCode");
  const anchor = toIso(anchorAt);

  if (!anchor) {
    throw invalidInput("anchorAt harus berupa tanggal yang valid");
  }

  return `${PRICE_UPDATE_STALE_EVENT}:${id}:${platform}:${anchor}`;
}

export function buildPriceUpdateStaleEvent({
  offerId,
  platformCode,
  evaluation,
  eventKey = null,
  occurredAt = new Date(),
} = {}) {
  if (!evaluation || evaluation.isStale !== true) {
    throw invalidInput("evaluation harus menunjukkan data stale");
  }

  const id = requiredText(offerId, "offerId");
  const platform = requiredText(platformCode, "platformCode");

  if (!Object.values(STALE_BASIS).includes(evaluation.staleBasis)) {
    throw invalidInput("staleBasis evaluation tidak valid");
  }

  if (!Object.values(STALE_SEVERITY).includes(evaluation.severity)) {
    throw invalidInput("severity evaluation tidak valid");
  }

  const hours = Number(evaluation.hoursStale);

  if (!Number.isFinite(hours) || hours <= 0) {
    throw invalidInput("hoursStale evaluation tidak valid");
  }

  const occurred = toIso(occurredAt);

  if (!occurred) {
    throw invalidInput("occurredAt harus berupa tanggal yang valid");
  }

  const key = eventKey
    ? requiredText(eventKey, "eventKey")
    : buildStaleAlertEventKey({
        offerId: id,
        platformCode: platform,
        anchorAt: resolveStaleAnchor(evaluation),
      });

  return {
    event: PRICE_UPDATE_STALE_EVENT,
    eventKey: key,
    offerId: id,
    platformCode: platform,
    staleBasis: evaluation.staleBasis,
    hoursStale: roundHours(hours),
    severity: evaluation.severity,
    lastPriceUpdatedAt: toIso(evaluation.lastPriceUpdatedAt),
    lastAvailabilityUpdatedAt: toIso(evaluation.lastAvailabilityUpdatedAt),
    occurredAt: occurred,
  };
}

export function describeOfferSource(sourceType) {
  const normalized =
    typeof sourceType === "string" ? sourceType.trim() : "";

  if (!normalized) {
    return {
      dataStatus: SOURCE_DATA_STATUS.UNKNOWN,
      verificationStatus: SOURCE_VERIFICATION_STATUS.UNKNOWN,
      isDemo: false,
    };
  }

  if (isDemoSource(normalized)) {
    return {
      dataStatus: SOURCE_DATA_STATUS.DEMO,
      verificationStatus: SOURCE_VERIFICATION_STATUS.SIMULATED,
      isDemo: true,
    };
  }

  return {
    dataStatus: SOURCE_DATA_STATUS.ACTUAL,
    verificationStatus: SOURCE_VERIFICATION_STATUS.UNVERIFIED,
    isDemo: false,
  };
}

export function resolveEffectiveOffer({
  override = null,
  latestPrice = null,
  latestAvailability = null,
} = {}) {
  const overridePrice = toNumber(override?.override_price, null);
  const priceOverridden =
    override?.price_override_active === true && overridePrice !== null;

  const overrideAvailability = normalizeAvailability(
    override?.override_availability
  );
  const availabilityOverridden =
    override?.availability_override_active === true &&
    overrideAvailability !== null;

  const priceValue = priceOverridden
    ? overridePrice
    : toNumber(latestPrice?.price, null);

  const availabilityValue = availabilityOverridden
    ? overrideAvailability
    : normalizeAvailability(latestAvailability?.status);

  const priceSourceType = priceOverridden
    ? "override"
    : latestPrice?.source_type ?? null;
  const availabilitySourceType = availabilityOverridden
    ? "override"
    : latestAvailability?.source_type ?? null;
  const priceProvenance = describeOfferSource(priceSourceType);
  const availabilityProvenance = describeOfferSource(availabilitySourceType);

  return {
    price: {
      price: priceValue,
      currency: priceValue === null ? null : latestPrice?.currency ?? "IDR",
      sourceType: priceSourceType,
      recordedAt: priceOverridden
        ? toIso(override?.price_override_set_at)
        : toIso(latestPrice?.recorded_at),
      overridden: priceOverridden,
      ...priceProvenance,
    },
    availability: {
      status: availabilityValue,
      sourceType: availabilitySourceType,
      recordedAt: availabilityOverridden
        ? toIso(override?.availability_override_set_at)
        : toIso(latestAvailability?.recorded_at),
      overridden: availabilityOverridden,
      ...availabilityProvenance,
    },
    hasActiveOverride: priceOverridden || availabilityOverridden,
  };
}

export function guardAutomaticUpdate({ override = null, field } = {}) {
  if (![PRICE_SYNC_FIELD.PRICE, PRICE_SYNC_FIELD.AVAILABILITY].includes(field)) {
    throw invalidInput("field harus 'price' atau 'availability'");
  }

  const isPrice = field === PRICE_SYNC_FIELD.PRICE;
  const active = isPrice
    ? override?.price_override_active === true
    : override?.availability_override_active === true;

  return {
    allowed: !active,
    field,
    reason: active ? "manual_override_active" : null,
    overrideSetAt: active
      ? toIso(
          isPrice
            ? override?.price_override_set_at
            : override?.availability_override_set_at
        )
      : null,
    overrideSetBy: active
      ? (isPrice
          ? override?.price_override_set_by
          : override?.availability_override_set_by) ?? null
      : null,
  };
}

export function canCloseStaleAlert({ openAlert = null, evaluation } = {}) {
  if (!openAlert || !evaluation || evaluation.isStale === true) {
    return false;
  }

  const staleBasis = openAlert.stale_basis ?? openAlert.staleBasis ?? null;
  const fields = evaluation.fields ?? null;

  if (!fields) {
    return false;
  }

  if (staleBasis === STALE_BASIS.PRICE) {
    return fields.price?.isFresh === true;
  }

  if (staleBasis === STALE_BASIS.AVAILABILITY) {
    return fields.availability?.isFresh === true;
  }

  if (staleBasis === STALE_BASIS.BOTH) {
    return (
      fields.price?.isFresh === true &&
      fields.availability?.isFresh === true
    );
  }

  return false;
}

export function decideStaleAlertAction({ openAlert = null, evaluation } = {}) {
  if (!evaluation || typeof evaluation !== "object") {
    throw invalidInput("evaluation wajib diisi");
  }

  if (evaluation.isStale !== true) {
    if (canCloseStaleAlert({ openAlert, evaluation })) {
      return {
        action: "close",
        alertId: openAlert.id ?? null,
        eventKey: openAlert.event_key ?? null,
        reason: evaluation.reason ?? "fresh",
      };
    }

    return { action: "none", reason: evaluation.reason ?? "fresh" };
  }

  if (openAlert) {
    const severity = evaluation.severity ?? null;

    return {
      action: "reuse",
      alertId: openAlert.id ?? null,
      eventKey: openAlert.event_key ?? null,
      severity,
      hoursStale: roundHours(Number(evaluation.hoursStale) || 0),
      escalate:
        severity === STALE_SEVERITY.CRITICAL &&
        openAlert.severity !== STALE_SEVERITY.CRITICAL,
    };
  }

  return {
    action: "create",
    severity: evaluation.severity ?? null,
    hoursStale: roundHours(Number(evaluation.hoursStale) || 0),
  };
}

export function buildScheduledJobKey({ providerCode = "all", periodStart } = {}) {
  const provider = requiredText(providerCode, "providerCode").toLowerCase();
  const period = toIso(periodStart);

  if (!period) {
    throw invalidInput("periodStart harus berupa tanggal yang valid");
  }

  return `scheduled:${provider}:${period}`;
}

export function buildSyncSuccessState({
  previousState = null,
  attemptedAt = new Date(),
  priceUpdated = false,
  availabilityUpdated = false,
} = {}) {
  const attempted = toIso(attemptedAt);

  if (!attempted) {
    throw invalidInput("attemptedAt harus berupa tanggal yang valid");
  }

  return {
    last_attempt_at: attempted,
    last_success_at: attempted,
    last_price_updated_at: priceUpdated
      ? attempted
      : toIso(previousState?.last_price_updated_at),
    last_availability_updated_at: availabilityUpdated
      ? attempted
      : toIso(previousState?.last_availability_updated_at),
    consecutive_failures: 0,
    last_error: null,
  };
}

export function buildSyncFailureState({
  previousState = null,
  attemptedAt = new Date(),
  error = null,
} = {}) {
  const attempted = toIso(attemptedAt);

  if (!attempted) {
    throw invalidInput("attemptedAt harus berupa tanggal yang valid");
  }

  const failures = Number(previousState?.consecutive_failures ?? 0);

  return {
    last_attempt_at: attempted,
    last_success_at: toIso(previousState?.last_success_at),
    last_price_updated_at: toIso(previousState?.last_price_updated_at),
    last_availability_updated_at: toIso(
      previousState?.last_availability_updated_at
    ),
    consecutive_failures:
      Number.isInteger(failures) && failures >= 0 ? failures + 1 : 1,
    last_error: normalizeError(error),
  };
}
