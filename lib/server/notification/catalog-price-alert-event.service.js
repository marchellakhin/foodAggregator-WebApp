import { CATALOG_PRICE_ALERT_SOURCE_EVENT } from "./events.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class CatalogPriceAlertEventServiceError extends Error {
  constructor(message, { code = "CATALOG_PRICE_ALERT_ERROR", status = 500, cause } = {}) {
    super(message, { cause });
    this.name = "CatalogPriceAlertEventServiceError";
    this.code = code;
    this.status = status;
  }
}

function assertUuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value.trim())) {
    throw new CatalogPriceAlertEventServiceError(
      `${field} harus berupa UUID yang valid`,
      { code: "INVALID_CATALOG_PRICE_ALERT_EVENT", status: 400 }
    );
  }
  return value.trim().toLowerCase();
}

function normalizeTimestamp(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new CatalogPriceAlertEventServiceError(
      `${field} wajib berupa timestamp ISO-8601`,
      { code: "INVALID_CATALOG_PRICE_ALERT_EVENT", status: 400 }
    );
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new CatalogPriceAlertEventServiceError(
      `${field} harus berupa timestamp yang valid`,
      { code: "INVALID_CATALOG_PRICE_ALERT_EVENT", status: 400 }
    );
  }
  return parsed.toISOString();
}

export function validateCatalogPriceAlertEvent(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new CatalogPriceAlertEventServiceError(
      "Body event harus berupa object",
      { code: "INVALID_CATALOG_PRICE_ALERT_EVENT", status: 400 }
    );
  }

  if (!Object.values(CATALOG_PRICE_ALERT_SOURCE_EVENT).includes(payload.event)) {
    throw new CatalogPriceAlertEventServiceError(
      "Event katalog tidak dikenal",
      { code: "INVALID_CATALOG_PRICE_ALERT_EVENT", status: 400 }
    );
  }

  if (typeof payload.platformName !== "string" || !payload.platformName.trim() || payload.platformName.trim().length > 120) {
    throw new CatalogPriceAlertEventServiceError(
      "platformName wajib diisi dan maksimal 120 karakter",
      { code: "INVALID_CATALOG_PRICE_ALERT_EVENT", status: 400 }
    );
  }

  const event = {
    event: payload.event,
    alertId: assertUuid(payload.alertId, "alertId"),
    platformId: assertUuid(payload.platformId, "platformId"),
    platformName: payload.platformName.trim(),
    staleSince: normalizeTimestamp(payload.staleSince, "staleSince"),
    successfulUpdateAt: null,
  };

  if (payload.event === CATALOG_PRICE_ALERT_SOURCE_EVENT.RECOVERED) {
    event.successfulUpdateAt = normalizeTimestamp(
      payload.successfulUpdateAt,
      "successfulUpdateAt"
    );
    if (new Date(event.successfulUpdateAt) < new Date(event.staleSince)) {
      throw new CatalogPriceAlertEventServiceError(
        "successfulUpdateAt tidak boleh lebih awal dari staleSince",
        { code: "INVALID_CATALOG_PRICE_ALERT_EVENT", status: 400 }
      );
    }
  }

  return event;
}

export async function processCatalogPriceAlertEvent(serviceClient, payload) {
  if (!serviceClient || typeof serviceClient.rpc !== "function") {
    throw new TypeError("Trusted Supabase service client tidak valid");
  }

  const event = validateCatalogPriceAlertEvent(payload);
  const { data, error } = await serviceClient.rpc(
    "process_catalog_price_alert_event",
    {
      p_event_type: event.event,
      p_alert_id: event.alertId,
      p_platform_id: event.platformId,
      p_platform_name: event.platformName,
      p_stale_since: event.staleSince,
      p_successful_update_at: event.successfulUpdateAt,
    }
  );

  if (error) {
    const isConflict = error.code === "23505" || error.code === "P0001";
    throw new CatalogPriceAlertEventServiceError(
      "Gagal memproses event alert harga katalog",
      {
        code: isConflict ? "CATALOG_PRICE_ALERT_CONFLICT" : "CATALOG_PRICE_ALERT_EVENT_FAILED",
        status: isConflict ? 409 : 500,
        cause: error,
      }
    );
  }

  if (
    !data ||
    typeof data !== "object" ||
    data.alertId !== event.alertId ||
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
