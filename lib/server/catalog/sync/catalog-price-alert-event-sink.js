const EVENT_PATH = "/api/internal/notifications/catalog-price-alert";
const DEFAULT_TIMEOUT_MS = 15_000;

export class CatalogPriceAlertEventSinkError extends Error {
  constructor(message, { code = "CATALOG_PRICE_ALERT_EVENT_SINK_FAILED", cause } = {}) {
    super(message, { cause });
    this.name = "CatalogPriceAlertEventSinkError";
    this.code = code;
  }
}

function resolveBaseUrl(env) {
  const configured =
    env.INTERNAL_CATALOG_ALERT_BASE_URL ??
    env.APP_BASE_URL ??
    env.NEXT_PUBLIC_SITE_URL ??
    "";

  if (String(configured).trim()) {
    return String(configured).trim();
  }

  if (env.NODE_ENV !== "production") {
    const port = String(env.PORT ?? "3000").trim();
    return `http://localhost:${port}`;
  }

  return "";
}

function parseResponseBody(raw) {
  if (!raw) return null;

  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function createCatalogPriceAlertEventSink({
  env = process.env,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const secret = String(env.INTERNAL_CATALOG_ALERT_EVENT_SECRET ?? "").trim();
  const baseUrl = resolveBaseUrl(env);

  let endpoint = null;
  if (baseUrl) {
    try {
      const parsed = new URL(baseUrl);

      if (
        parsed.protocol !== "https:" &&
        !(env.NODE_ENV !== "production" && parsed.protocol === "http:")
      ) {
        throw new Error("Internal catalog alert base URL harus menggunakan HTTPS");
      }

      endpoint = new URL(EVENT_PATH, parsed).toString();
    } catch (error) {
      throw new CatalogPriceAlertEventSinkError(
        "Internal catalog alert base URL tidak valid",
        { cause: error }
      );
    }
  }

  return async function sendCatalogPriceAlertEvent(event) {
    if (!secret) {
      throw new CatalogPriceAlertEventSinkError(
        "INTERNAL_CATALOG_ALERT_EVENT_SECRET belum dikonfigurasi",
        { code: "CATALOG_PRICE_ALERT_EVENT_NOT_CONFIGURED" }
      );
    }

    if (!endpoint) {
      throw new CatalogPriceAlertEventSinkError(
        "INTERNAL_CATALOG_ALERT_BASE_URL belum dikonfigurasi",
        { code: "CATALOG_PRICE_ALERT_EVENT_NOT_CONFIGURED" }
      );
    }

    if (typeof fetchImpl !== "function") {
      throw new CatalogPriceAlertEventSinkError(
        "Fetch API tidak tersedia untuk mengirim event katalog"
      );
    }

    if (!event || typeof event !== "object" || Array.isArray(event)) {
      throw new CatalogPriceAlertEventSinkError(
        "Payload event katalog tidak valid",
        { code: "INVALID_CATALOG_PRICE_ALERT_EVENT" }
      );
    }

    const requestOptions = {
      method: "POST",
      headers: {
        authorization: `Bearer ${secret}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(event),
      cache: "no-store",
    };

    if (
      Number.isSafeInteger(timeoutMs) &&
      timeoutMs > 0 &&
      typeof AbortSignal !== "undefined" &&
      typeof AbortSignal.timeout === "function"
    ) {
      requestOptions.signal = AbortSignal.timeout(timeoutMs);
    }

    let response;
    try {
      response = await fetchImpl(endpoint, requestOptions);
    } catch (error) {
      throw new CatalogPriceAlertEventSinkError(
        "Gagal menghubungi endpoint P3 catalog price alert",
        { cause: error }
      );
    }

    let rawBody = "";
    try {
      rawBody = await response.text();
    } catch (error) {
      throw new CatalogPriceAlertEventSinkError(
        "Tidak dapat membaca response endpoint P3 catalog price alert",
        { cause: error }
      );
    }

    const body = parseResponseBody(rawBody);

    if (!response.ok) {
      const code =
        typeof body?.error?.code === "string"
          ? body.error.code
          : "CATALOG_PRICE_ALERT_EVENT_REJECTED";
      throw new CatalogPriceAlertEventSinkError(
        `Endpoint P3 menolak event catalog price alert (HTTP ${response.status}, ${code})`,
        { code }
      );
    }

    if (
      !body?.data ||
      body.data.eventKey !== event.eventKey ||
      !["stale", "resolved"].includes(body.data.status)
    ) {
      throw new CatalogPriceAlertEventSinkError(
        "Response endpoint P3 catalog price alert tidak valid",
        { code: "INVALID_CATALOG_PRICE_ALERT_RESULT" }
      );
    }

    return body.data;
  };
}
