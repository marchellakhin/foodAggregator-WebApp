import { CatalogServiceError, CATALOG_ERROR } from "../errors.js";
import { AVAILABILITY_STATUSES } from "../price-sync.service.js";
import { toNumber } from "../mappers.js";

export const PROVIDER_CODE = Object.freeze({
  DEMO: "demo",
  MANUAL: "manual",
  NULL: "null",
});

export const SUPPORTED_PROVIDER_CODES = Object.freeze([
  PROVIDER_CODE.DEMO,
  PROVIDER_CODE.MANUAL,
  PROVIDER_CODE.NULL,
]);

export class CatalogProviderError extends CatalogServiceError {
  constructor(message, { code = CATALOG_ERROR.CATALOG_FETCH_FAILED, cause, details } = {}) {
    super(message, {
      code,
      status: 502,
      cause,
      details,
    });
    this.name = "CatalogProviderError";
  }
}

export function normalizeProviderCode(value, fallback = PROVIDER_CODE.DEMO) {
  const normalized =
    typeof value === "string" ? value.trim().toLowerCase() : "";

  return normalized || fallback;
}

export function assertProvider(provider) {
  if (
    !provider ||
    typeof provider.code !== "string" ||
    typeof provider.fetchOfferSnapshot !== "function"
  ) {
    throw new CatalogServiceError("Provider katalog tidak valid", {
      code: CATALOG_ERROR.INVALID_INPUT,
      status: 500,
    });
  }

  return provider;
}

export function normalizeSnapshot(snapshot, { sourceType, now = new Date() } = {}) {
  if (!snapshot || typeof snapshot !== "object") {
    return null;
  }

  const recordedAt =
    typeof snapshot.recordedAt === "string" &&
    !Number.isNaN(Date.parse(snapshot.recordedAt))
      ? new Date(snapshot.recordedAt).toISOString()
      : new Date(now).toISOString();

  const priceValue = toNumber(snapshot.price?.price, null);
  const availabilityStatus =
    typeof snapshot.availability?.status === "string"
      ? snapshot.availability.status.trim().toLowerCase()
      : null;

  const price =
    priceValue !== null && priceValue >= 0
      ? {
          price: Math.round(priceValue * 100) / 100,
          currency:
            typeof snapshot.price?.currency === "string" &&
            snapshot.price.currency.trim()
              ? snapshot.price.currency.trim().toUpperCase().slice(0, 3)
              : "IDR",
          sourceType:
            typeof snapshot.price?.sourceType === "string"
              ? snapshot.price.sourceType.trim()
              : sourceType,
          sourceReference:
            typeof snapshot.price?.sourceReference === "string" &&
            snapshot.price.sourceReference.trim()
              ? snapshot.price.sourceReference.trim().slice(0, 200)
              : null,
          recordedAt,
        }
      : null;

  const availability = AVAILABILITY_STATUSES.includes(availabilityStatus)
    ? {
        status: availabilityStatus,
        sourceType:
          typeof snapshot.availability?.sourceType === "string"
            ? snapshot.availability.sourceType.trim()
            : sourceType,
        recordedAt,
      }
    : null;

  if (!price && !availability) {
    return null;
  }

  return { price, availability, recordedAt };
}

export function buildUnavailableSnapshot(reason = "provider_unavailable") {
  return { price: null, availability: null, reason };
}
