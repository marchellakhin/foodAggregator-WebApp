import {
  ServiceRoleConfigError,
  createServiceRoleClient,
} from "../../supabase/service.js";
import { CatalogServiceError } from "./errors.js";
import {
  AdminStatsServiceError,
  getAdminCoreStats,
} from "./admin-stats.service.js";

const ADMIN_ROLE = "admin";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function jsonOk(data = {}, status = 200) {
  return jsonResponse({ data }, status);
}

function jsonError(code, message, status = 400, details) {
  const error = { code, message };

  if (details !== undefined) {
    error.details = details;
  }

  return jsonResponse({ error }, status);
}

async function defaultCreateSessionClient() {
  const { createClient } = await import("../../supabase/server.js");
  return createClient();
}

async function defaultGetCurrentUser(client) {
  const { getCurrentUser } = await import("../../auth/index.js");
  return getCurrentUser(client);
}

async function defaultGetUserRole(userId, client) {
  const { getUserRole } = await import("../../auth/index.js");
  return getUserRole(userId, client);
}

async function getAdminServiceClient({
  createSessionClientImpl = defaultCreateSessionClient,
  getCurrentUserImpl = defaultGetCurrentUser,
  getUserRoleImpl = defaultGetUserRole,
  createServiceClientImpl = createServiceRoleClient,
} = {}) {
  let sessionClient;

  try {
    sessionClient = await createSessionClientImpl();
  } catch (cause) {
    throw new AdminStatsServiceError("Sesi Admin tidak dapat diverifikasi", {
      code: "AUTHENTICATION_UNAVAILABLE",
      status: 503,
      cause,
    });
  }

  const user = await getCurrentUserImpl(sessionClient);

  if (!user?.id) {
    throw new AdminStatsServiceError("Autentikasi diperlukan", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }

  const role = await getUserRoleImpl(user.id, sessionClient);

  if (role !== ADMIN_ROLE) {
    throw new AdminStatsServiceError("Akses khusus Admin", {
      code: "FORBIDDEN",
      status: 403,
    });
  }

  return createServiceClientImpl();
}

function toErrorResponse(error, operation) {
  if (
    error instanceof CatalogServiceError ||
    error instanceof AdminStatsServiceError ||
    error?.code === "UNAUTHENTICATED" ||
    error?.code === "FORBIDDEN"
  ) {
    return jsonError(error.code, error.message, error.status);
  }

  if (error instanceof ServiceRoleConfigError) {
    return jsonError(error.code, error.message, 503, {
      missing: error.missing,
    });
  }

  console.error(`P2 admin core ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat mengambil statistik inti",
    500
  );
}

/** GET /api/admin/stats — Admin-only P2 core aggregates (users, restaurants, products). */
export async function handleGetAdminCoreStats(options = {}) {
  try {
    const serviceClient = await getAdminServiceClient(options);
    const data = await (
      options.getAdminCoreStatsImpl ?? getAdminCoreStats
    )(serviceClient);

    return jsonOk(data);
  } catch (error) {
    return toErrorResponse(error, "stats");
  }
}
