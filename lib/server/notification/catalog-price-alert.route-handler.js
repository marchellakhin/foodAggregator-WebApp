import { timingSafeEqual } from "node:crypto";
import {
  processCatalogPriceAlertEvent,
  reconcileCatalogPriceAlerts,
  CatalogPriceAlertEventServiceError,
} from "./catalog-price-alert-event.service.js";
import {
  listActiveCatalogPriceAlerts,
  CATALOG_PRICE_ALERT_READ_DEFAULTS,
  CatalogPriceAlertReadServiceError,
} from "./catalog-price-alert-read.service.js";

const ADMIN_ROLE = "admin";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function isAuthorized(request, expectedSecret) {
  const authorization = request.headers.get("authorization") ?? "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const provided = Buffer.from(match[1].trim(), "utf8");
  const expected = Buffer.from(expectedSecret, "utf8");
  if (provided.length === 0 || provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

async function defaultCreateServiceClient() {
  const { createServiceClient } = await import("../../supabase/service.js");
  return createServiceClient();
}

async function getAdminServiceClient({
  createSessionClientImpl = async () => {
    const { createClient } = await import("../../supabase/server.js");
    return createClient();
  },
  getCurrentUserImpl = async (client) => {
    const { getCurrentUser } = await import("../../auth/index.js");
    return getCurrentUser(client);
  },
  getUserRoleImpl = async (userId, client) => {
    const { getUserRole } = await import("../../auth/index.js");
    return getUserRole(userId, client);
  },
  createServiceClientImpl = defaultCreateServiceClient,
}) {
  let sessionClient;
  try {
    sessionClient = await createSessionClientImpl();
  } catch {
    const error = new Error("Sesi Admin tidak dapat diverifikasi");
    error.code = "AUTHENTICATION_UNAVAILABLE";
    error.status = 503;
    throw error;
  }

  const user = await getCurrentUserImpl(sessionClient);
  if (!user?.id) {
    const error = new Error("Autentikasi diperlukan");
    error.code = "UNAUTHENTICATED";
    error.status = 401;
    throw error;
  }

  const role = await getUserRoleImpl(user.id, sessionClient);
  if (role !== ADMIN_ROLE) {
    const error = new Error("Akses khusus Admin");
    error.code = "FORBIDDEN";
    error.status = 403;
    throw error;
  }

  try {
    return await createServiceClientImpl();
  } catch {
    const error = new Error("Database operasional tidak tersedia");
    error.code = "DATABASE_CLIENT_UNAVAILABLE";
    error.status = 503;
    throw error;
  }
}

function parseLimit(request) {
  const raw = new URL(request.url).searchParams.get("limit");
  if (raw === null || raw === "") return CATALOG_PRICE_ALERT_READ_DEFAULTS.limit;
  if (!/^\d+$/.test(raw)) return Number.NaN;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > CATALOG_PRICE_ALERT_READ_DEFAULTS.maxLimit) return Number.NaN;
  return value;
}

function toInternalErrorResponse(error) {
  if (
    error instanceof CatalogPriceAlertEventServiceError ||
    (typeof error?.code === "string" && Number.isInteger(error.status))
  ) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, error.status);
  }
  console.error("P3 catalog price alert event failed", error);
  return jsonResponse({ error: { code: "CATALOG_PRICE_ALERT_EVENT_FAILED", message: "Terjadi kesalahan saat memproses event alert harga" } }, 500);
}

/** POST /api/internal/notifications/catalog-price-alert — P2 -> P3 event contract. */
export async function handlePostCatalogPriceAlertEvent(request, {
  env = process.env,
  createServiceClientImpl = defaultCreateServiceClient,
  processEventImpl = processCatalogPriceAlertEvent,
} = {}) {
  const secret = String(env.INTERNAL_CATALOG_ALERT_EVENT_SECRET ?? "").trim();
  if (!secret) {
    return jsonResponse({ error: { code: "CATALOG_ALERT_EVENT_NOT_CONFIGURED", message: "Internal catalog alert event belum dikonfigurasi" } }, 503);
  }
  if (!isAuthorized(request, secret)) {
    return jsonResponse({ error: { code: "UNAUTHORIZED", message: "Akses internal catalog alert event ditolak" } }, 401);
  }
  if (!String(env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim() || !String(env.SUPABASE_SECRET_KEY ?? "").trim()) {
    return jsonResponse({ error: { code: "CATALOG_ALERT_EVENT_CONFIG_INCOMPLETE", message: "Konfigurasi database event belum lengkap" } }, 503);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: { code: "INVALID_JSON", message: "Body request harus JSON yang valid" } }, 400);
  }

  let serviceClient;
  try {
    serviceClient = await createServiceClientImpl();
  } catch {
    return jsonResponse({ error: { code: "DATABASE_CLIENT_UNAVAILABLE", message: "Service-role Supabase client tidak dapat dibuat" } }, 503);
  }

  try {
    const result = await processEventImpl(serviceClient, payload);
    return jsonResponse({ data: result }, 202);
  } catch (error) {
    return toInternalErrorResponse(error);
  }
}

/**
 * POST /api/internal/notifications/catalog-price-alert/reconcile
 * Mirrors P2 catalog_stale_alerts into the P3 projection, including closed_at.
 */
export async function handlePostCatalogPriceAlertReconciliation(request, {
  env = process.env,
  createServiceClientImpl = defaultCreateServiceClient,
  reconcileImpl = reconcileCatalogPriceAlerts,
} = {}) {
  const secret = String(env.INTERNAL_CATALOG_ALERT_EVENT_SECRET ?? "").trim();
  if (!secret) {
    return jsonResponse({
      error: {
        code: "CATALOG_ALERT_EVENT_NOT_CONFIGURED",
        message: "Internal catalog alert event belum dikonfigurasi",
      },
    }, 503);
  }

  if (!isAuthorized(request, secret)) {
    return jsonResponse({
      error: {
        code: "UNAUTHORIZED",
        message: "Akses internal catalog alert reconciliation ditolak",
      },
    }, 401);
  }

  if (
    !String(env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim() ||
    !String(env.SUPABASE_SECRET_KEY ?? "").trim()
  ) {
    return jsonResponse({
      error: {
        code: "CATALOG_ALERT_EVENT_CONFIG_INCOMPLETE",
        message: "Konfigurasi database reconciliation belum lengkap",
      },
    }, 503);
  }

  let serviceClient;
  try {
    serviceClient = await createServiceClientImpl();
  } catch {
    return jsonResponse({
      error: {
        code: "DATABASE_CLIENT_UNAVAILABLE",
        message: "Service-role Supabase client tidak dapat dibuat",
      },
    }, 503);
  }

  try {
    const result = await reconcileImpl(serviceClient);
    return jsonResponse({ data: result }, 200);
  } catch (error) {
    return toInternalErrorResponse(error);
  }
}

function toAdminErrorResponse(error) {
  if (error instanceof CatalogPriceAlertReadServiceError) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, error.status);
  }
  if (error?.code && Number.isInteger(error.status)) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, error.status);
  }
  console.error("P3 Admin catalog price alert read failed", error);
  return jsonResponse({ error: { code: "CATALOG_PRICE_ALERT_FETCH_FAILED", message: "Terjadi kesalahan saat mengambil alert harga katalog" } }, 500);
}

/** GET /api/admin/operational/catalog-price-alerts — open stale-price alerts. */
export async function handleGetAdminCatalogPriceAlerts(request, options = {}) {
  try {
    const limit = parseLimit(request);
    if (!Number.isSafeInteger(limit)) {
      return jsonResponse({ error: { code: "INVALID_CATALOG_PRICE_ALERT_LIMIT", message: `Parameter limit harus berupa integer 1-${CATALOG_PRICE_ALERT_READ_DEFAULTS.maxLimit}` } }, 400);
    }
    const serviceClient = await getAdminServiceClient(options);
    const data = await (options.listAlertsImpl ?? listActiveCatalogPriceAlerts)(serviceClient, { limit });
    return jsonResponse({ data });
  } catch (error) {
    return toAdminErrorResponse(error);
  }
}
