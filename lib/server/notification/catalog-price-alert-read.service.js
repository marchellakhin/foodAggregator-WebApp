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
    platformId: row.platform_id,
    platformName: row.platform_name,
    staleSince: row.stale_since,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listActiveCatalogPriceAlerts(serviceClient, { limit = CATALOG_PRICE_ALERT_READ_DEFAULTS.limit } = {}) {
  if (!serviceClient || typeof serviceClient.from !== "function") {
    throw new TypeError("Trusted Supabase service client tidak valid");
  }

  if (!Number.isSafeInteger(limit) || limit < 1 || limit > CATALOG_PRICE_ALERT_READ_DEFAULTS.maxLimit) {
    throw new CatalogPriceAlertReadServiceError(
      `Limit harus berupa integer 1-${CATALOG_PRICE_ALERT_READ_DEFAULTS.maxLimit}`,
      { code: "INVALID_CATALOG_PRICE_ALERT_LIMIT" }
    );
  }

  const { data, error, count } = await serviceClient
    .from("catalog_price_alerts")
    .select("alert_id,platform_id,platform_name,stale_since,status,created_at,updated_at", { count: "exact" })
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
