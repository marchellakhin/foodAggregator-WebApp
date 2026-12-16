export class CatalogPriceAlertReadServiceError extends Error {
  constructor(message, { code = "CATALOG_PRICE_ALERT_READ_FAILED", cause } = {}) {
    super(message, { cause });
    this.name = "CatalogPriceAlertReadServiceError";
    this.code = code;
    this.status = 500;
  }
}

export const CATALOG_PRICE_ALERT_READ_DEFAULTS = Object.freeze({
  limit: 50,
  maxLimit: 100,
});

function mapAlert(row) {
  return {
    alertId: row.alert_id,
    eventKey: row.event_key,
    offerId: row.offer_id,
    platformId: row.source_platform_id ?? row.platform_id,
    platformCode: row.platform_code,
    platformName: row.platform_name,
    staleSince: row.stale_since,
    staleBasis: row.stale_basis,
    hoursStale: row.hours_stale === null ? null : Number(row.hours_stale),
    severity: row.severity,
    lastPriceUpdatedAt: row.last_price_updated_at,
    lastAvailabilityUpdatedAt: row.last_availability_updated_at,
    status: row.status,
    resolvedAt: row.resolved_at,
    closedReason: row.source_closed_reason,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listActiveCatalogPriceAlerts(
  serviceClient,
  { limit = CATALOG_PRICE_ALERT_READ_DEFAULTS.limit } = {}
) {
  if (!serviceClient || typeof serviceClient.from !== "function") {
    throw new TypeError("Trusted Supabase service client tidak valid");
  }

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > CATALOG_PRICE_ALERT_READ_DEFAULTS.maxLimit
  ) {
    throw new CatalogPriceAlertReadServiceError(
      `Limit harus berupa integer 1-${CATALOG_PRICE_ALERT_READ_DEFAULTS.maxLimit}`,
      { code: "INVALID_CATALOG_PRICE_ALERT_LIMIT" }
    );
  }

  const { data, error, count } = await serviceClient
    .from("catalog_price_alerts")
    .select(
      [
        "alert_id",
        "event_key",
        "offer_id",
        "source_platform_id",
        "platform_id",
        "platform_code",
        "platform_name",
        "stale_since",
        "stale_basis",
        "hours_stale",
        "severity",
        "last_price_updated_at",
        "last_availability_updated_at",
        "status",
        "resolved_at",
        "source_closed_reason",
        "created_at",
        "updated_at",
      ].join(","),
      { count: "exact" }
    )
    .eq("status", "stale")
    .order("stale_since", { ascending: true })
    .range(0, limit - 1);

  if (error) {
    throw new CatalogPriceAlertReadServiceError(
      "Gagal mengambil alert harga katalog",
      { cause: error }
    );
  }

  if (!Array.isArray(data)) {
    throw new CatalogPriceAlertReadServiceError(
      "Database mengembalikan daftar alert yang tidak valid",
      { code: "INVALID_CATALOG_PRICE_ALERT_RESULT" }
    );
  }

  return {
    items: data.map(mapAlert),
    count: Number.isSafeInteger(count) && count >= 0 ? count : data.length,
    limit,
  };
}
