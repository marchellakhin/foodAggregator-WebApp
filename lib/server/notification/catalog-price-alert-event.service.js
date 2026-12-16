import { CATALOG_PRICE_ALERT_SOURCE_EVENT } from "./events.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLATFORM_CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export class CatalogPriceAlertEventServiceError extends Error {
  constructor(message, { code = "CATALOG_PRICE_ALERT_ERROR", status = 500, cause } = {}) {
    super(message, { cause });
    this.name = "CatalogPriceAlertEventServiceError";
    this.code = code;
    this.status = status;
  }
}

function invalidEvent(message) {
  return new CatalogPriceAlertEventServiceError(message, {
    code: "INVALID_CATALOG_PRICE_ALERT_EVENT",
    status: 400,
  });
}

function assertUuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value.trim())) {
    throw invalidEvent(`${field} harus berupa UUID yang valid`);
  }
  return value.trim().toLowerCase();
}

function normalizeTimestamp(value, field, { nullable = false } = {}) {
  if (nullable && (value === null || value === undefined || value === "")) {
    return null;
  }

  if (typeof value !== "string" || !value.trim()) {
    throw invalidEvent(`${field} wajib berupa timestamp ISO-8601`);
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw invalidEvent(`${field} harus berupa timestamp yang valid`);
  }

  return parsed.toISOString();
}

function deriveStaleSince(event) {
  if (event.staleBasis === "price") return event.lastPriceUpdatedAt;
  if (event.staleBasis === "availability") return event.lastAvailabilityUpdatedAt;

  if (event.staleBasis === "both") {
    if (!event.lastPriceUpdatedAt || !event.lastAvailabilityUpdatedAt) {
      throw invalidEvent(
        "staleBasis both wajib memiliki timestamp harga dan ketersediaan"
      );
    }

    return new Date(
      Math.min(
        new Date(event.lastPriceUpdatedAt).getTime(),
        new Date(event.lastAvailabilityUpdatedAt).getTime()
      )
    ).toISOString();
  }

  throw invalidEvent("staleBasis harus price, availability, atau both");
}

export function validateCatalogPriceAlertEvent(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw invalidEvent("Body event harus berupa object");
  }

  if (payload.event !== CATALOG_PRICE_ALERT_SOURCE_EVENT.STALE) {
    throw invalidEvent("Event katalog tidak dikenal");
  }

  const offerId = assertUuid(payload.offerId, "offerId");

  if (
    typeof payload.platformCode !== "string" ||
    !PLATFORM_CODE_PATTERN.test(payload.platformCode.trim())
  ) {
    throw invalidEvent("platformCode tidak valid");
  }

  const platformCode = payload.platformCode.trim().toLowerCase();

  if (
    typeof payload.eventKey !== "string" ||
    payload.eventKey.trim().length < 1 ||
    payload.eventKey.trim().length > 512
  ) {
    throw invalidEvent("eventKey wajib diisi dan maksimal 512 karakter");
  }

  if (!["price", "availability", "both"].includes(payload.staleBasis)) {
    throw invalidEvent("staleBasis harus price, availability, atau both");
  }

  const hoursStale = Number(payload.hoursStale);
  if (!Number.isFinite(hoursStale) || hoursStale <= 24) {
    throw invalidEvent("hoursStale harus berupa angka lebih dari 24");
  }

  if (!["warning", "critical"].includes(payload.severity)) {
    throw invalidEvent("severity harus warning atau critical");
  }

  const event = {
    event: CATALOG_PRICE_ALERT_SOURCE_EVENT.STALE,
    eventKey: payload.eventKey.trim(),
    offerId,
    platformCode,
    staleBasis: payload.staleBasis,
    hoursStale: Math.round(hoursStale * 100) / 100,
    severity: payload.severity,
    lastPriceUpdatedAt: normalizeTimestamp(
      payload.lastPriceUpdatedAt,
      "lastPriceUpdatedAt",
      { nullable: true }
    ),
    lastAvailabilityUpdatedAt: normalizeTimestamp(
      payload.lastAvailabilityUpdatedAt,
      "lastAvailabilityUpdatedAt",
      { nullable: true }
    ),
    occurredAt: normalizeTimestamp(payload.occurredAt, "occurredAt"),
  };

  if (
    event.staleBasis === "price" &&
    !event.lastPriceUpdatedAt
  ) {
    throw invalidEvent("lastPriceUpdatedAt wajib untuk staleBasis price");
  }

  if (
    event.staleBasis === "availability" &&
    !event.lastAvailabilityUpdatedAt
  ) {
    throw invalidEvent(
      "lastAvailabilityUpdatedAt wajib untuk staleBasis availability"
    );
  }

  const staleSince = deriveStaleSince(event);
  const expectedEventKey =
    `${event.event}:${event.offerId}:${event.platformCode}:${staleSince}`;

  if (event.eventKey !== expectedEventKey) {
    throw invalidEvent(
      "eventKey tidak sesuai dengan offerId, platformCode, dan anchor timestamp"
    );
  }

  return { ...event, staleSince };
}

function mapRpcError(error) {
  if (error?.code === "P0002") {
    return new CatalogPriceAlertEventServiceError(
      "Event tidak ditemukan pada catalog_stale_alerts milik P2",
      {
        code: "CATALOG_PRICE_ALERT_SOURCE_NOT_FOUND",
        status: 404,
        cause: error,
      }
    );
  }

  if (error?.code === "23505" || error?.code === "P0001") {
    return new CatalogPriceAlertEventServiceError(
      "Event catalog price alert mengalami konflik",
      {
        code: "CATALOG_PRICE_ALERT_CONFLICT",
        status: 409,
        cause: error,
      }
    );
  }

  return new CatalogPriceAlertEventServiceError(
    "Gagal memproses event alert harga katalog",
    {
      code: "CATALOG_PRICE_ALERT_EVENT_FAILED",
      status: 500,
      cause: error,
    }
  );
}

function assertProcessResult(data, expectedEventKey) {
  if (
    !data ||
    typeof data !== "object" ||
    !UUID_PATTERN.test(String(data.alertId ?? "")) ||
    data.eventKey !== expectedEventKey ||
    !["stale", "resolved"].includes(data.status) ||
    !Number.isSafeInteger(data.notificationsCreated) ||
    data.notificationsCreated < 0
  ) {
    throw new CatalogPriceAlertEventServiceError(
      "RPC alert harga mengembalikan response yang tidak valid",
      { code: "INVALID_CATALOG_PRICE_ALERT_RESULT" }
    );
  }

  return data;
}

export async function processCatalogPriceAlertEvent(serviceClient, payload) {
  if (!serviceClient || typeof serviceClient.rpc !== "function") {
    throw new TypeError("Trusted Supabase service client tidak valid");
  }

  const event = validateCatalogPriceAlertEvent(payload);
  const { data, error } = await serviceClient.rpc(
    "process_catalog_price_alert_event",
    { p_event_key: event.eventKey }
  );

  if (error) throw mapRpcError(error);

  return assertProcessResult(data, event.eventKey);
}

export const CATALOG_PRICE_ALERT_RECONCILIATION_DEFAULTS = Object.freeze({
  batchSize: 100,
  maxBatchSize: 500,
});

export async function reconcileCatalogPriceAlerts(
  serviceClient,
  { batchSize = CATALOG_PRICE_ALERT_RECONCILIATION_DEFAULTS.batchSize } = {}
) {
  if (!serviceClient || typeof serviceClient.rpc !== "function") {
    throw new TypeError("Trusted Supabase service client tidak valid");
  }

  if (
    !Number.isSafeInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > CATALOG_PRICE_ALERT_RECONCILIATION_DEFAULTS.maxBatchSize
  ) {
    throw new CatalogPriceAlertEventServiceError(
      `batchSize harus berupa integer 1-${CATALOG_PRICE_ALERT_RECONCILIATION_DEFAULTS.maxBatchSize}`,
      {
        code: "INVALID_CATALOG_PRICE_ALERT_RECONCILIATION_BATCH",
        status: 400,
      }
    );
  }

  const { data, error } = await serviceClient.rpc(
    "reconcile_catalog_price_alerts",
    { p_batch_size: batchSize }
  );

  if (error) throw mapRpcError(error);

  if (
    !data ||
    typeof data !== "object" ||
    !Number.isSafeInteger(data.processed) ||
    data.processed < 0 ||
    !Number.isSafeInteger(data.notificationsCreated) ||
    data.notificationsCreated < 0 ||
    !Number.isSafeInteger(data.staleCount) ||
    data.staleCount < 0 ||
    !Number.isSafeInteger(data.resolvedCount) ||
    data.resolvedCount < 0
  ) {
    throw new CatalogPriceAlertEventServiceError(
      "RPC reconciliation mengembalikan response yang tidak valid",
      { code: "INVALID_CATALOG_PRICE_ALERT_RECONCILIATION_RESULT" }
    );
  }

  return { ...data, batchSize };
}
