import { timingSafeEqual } from "node:crypto";
import { CatalogServiceError, CATALOG_ERROR } from "../errors.js";
import {
  CATALOG_SYNC_DEFAULT_MAX_OFFERS,
  CATALOG_SYNC_MAX_OFFERS_CAP,
} from "./sync.service.js";
import {
  PROVIDER_CODE,
  normalizeProviderCode,
} from "../providers/index.js";

export const CATALOG_SYNC_INTERVAL_HOURS = 3;
export const CATALOG_SYNC_SECRET_HEADER = "x-catalog-sync-secret";
export const CATALOG_SYNC_CONFIG_ENV = Object.freeze({
  SECRET: "CATALOG_SYNC_SECRET",
  PROVIDER: "CATALOG_SYNC_PROVIDER",
  MAX_OFFERS: "CATALOG_SYNC_MAX_OFFERS",
  SCHEDULER_ENABLED: "CATALOG_SYNC_SCHEDULER_ENABLED",
});

function parseEnabledFlag(value) {
  if (typeof value !== "string") {
    return false;
  }

  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function parseMaxOffers(value) {
  if (value === undefined || value === null || value === "") {
    return CATALOG_SYNC_DEFAULT_MAX_OFFERS;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new CatalogServiceError(
      "CATALOG_SYNC_MAX_OFFERS harus berupa bilangan bulat lebih dari 0",
      {
        code: CATALOG_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }

  return Math.min(parsed, CATALOG_SYNC_MAX_OFFERS_CAP);
}

export function readCatalogSyncConfig(env = process.env) {
  const secret =
    typeof env?.[CATALOG_SYNC_CONFIG_ENV.SECRET] === "string"
      ? env[CATALOG_SYNC_CONFIG_ENV.SECRET].trim()
      : "";

  const secretConfigured = secret.length > 0;
  const schedulerEnabled = parseEnabledFlag(
    env?.[CATALOG_SYNC_CONFIG_ENV.SCHEDULER_ENABLED]
  );

  return {
    secret,
    secretConfigured,
    schedulerEnabled,
    schedulerConfigured: secretConfigured && schedulerEnabled,
    providerCode: normalizeProviderCode(
      env?.[CATALOG_SYNC_CONFIG_ENV.PROVIDER],
      PROVIDER_CODE.DEMO
    ),
    maxOffers: parseMaxOffers(env?.[CATALOG_SYNC_CONFIG_ENV.MAX_OFFERS]),
  };
}

export function verifyCatalogSyncSecret(provided, expected) {
  if (
    typeof provided !== "string" ||
    typeof expected !== "string" ||
    provided.length === 0 ||
    expected.length === 0
  ) {
    return false;
  }

  const providedBuffer = Buffer.from(provided, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");

  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(providedBuffer, expectedBuffer);
}

export function extractCatalogSyncSecret(request) {
  const headerSecret = request?.headers?.get?.(CATALOG_SYNC_SECRET_HEADER);

  if (typeof headerSecret === "string" && headerSecret.trim().length > 0) {
    return headerSecret.trim();
  }

  const authorization = request?.headers?.get?.("authorization");

  if (typeof authorization === "string") {
    const match = authorization.match(/^Bearer\s+(.+)$/i);

    if (match && match[1].trim().length > 0) {
      return match[1].trim();
    }
  }

  return null;
}
