import {
  getP3OperationalStats,
  OperationalStatsServiceError,
} from "./operational-stats.service.js";
import {
  listAdminRefundReviews,
  retryAdminRefundReview,
  AdminRefundReviewServiceError,
  ADMIN_REFUND_REVIEW_DEFAULTS,
} from "../payment/admin-refund-review.service.js";

const ADMIN_ROLE = "admin";

class AdminOperationalRouteError extends Error {
  constructor(message, { code = "ADMIN_OPERATIONAL_ERROR", status = 500, cause } = {}) {
    super(message, { cause });
    this.name = "AdminOperationalRouteError";
    this.code = code;
    this.status = status;
  }
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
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

async function defaultCreateServiceClient() {
  const { createServiceClient } = await import("../../supabase/service.js");
  return createServiceClient();
}

async function getAdminServiceContext({
  createSessionClientImpl = defaultCreateSessionClient,
  getCurrentUserImpl = defaultGetCurrentUser,
  getUserRoleImpl = defaultGetUserRole,
  createServiceClientImpl = defaultCreateServiceClient,
} = {}) {
  let sessionClient;
  try {
    sessionClient = await createSessionClientImpl();
  } catch (cause) {
    throw new AdminOperationalRouteError("Sesi Admin tidak dapat diverifikasi", {
      code: "AUTHENTICATION_UNAVAILABLE",
      status: 503,
      cause,
    });
  }

  const user = await getCurrentUserImpl(sessionClient);
  if (!user?.id) {
    throw new AdminOperationalRouteError("Autentikasi diperlukan", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }

  const role = await getUserRoleImpl(user.id, sessionClient);
  if (role !== ADMIN_ROLE) {
    throw new AdminOperationalRouteError("Akses khusus Admin", {
      code: "FORBIDDEN",
      status: 403,
    });
  }

  try {
    return {
      serviceClient: await createServiceClientImpl(),
      adminUserId: user.id,
    };
  } catch (cause) {
    throw new AdminOperationalRouteError("Database operasional tidak tersedia", {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      status: 503,
      cause,
    });
  }
}

async function getAdminServiceClient(options = {}) {
  const context = await getAdminServiceContext(options);
  return context.serviceClient;
}

function parsePositiveInteger(searchParams, key, defaultValue, maxValue = Number.MAX_SAFE_INTEGER) {
  const raw = searchParams.get(key);
  if (raw === null || raw === "") return defaultValue;
  if (!/^\d+$/.test(raw)) return Number.NaN;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > maxValue) return Number.NaN;
  return value;
}

function parseRefundReviewPagination(request) {
  const params = new URL(request.url).searchParams;
  const page = parsePositiveInteger(params, "page", ADMIN_REFUND_REVIEW_DEFAULTS.page);
  const pageSize = parsePositiveInteger(
    params,
    "pageSize",
    ADMIN_REFUND_REVIEW_DEFAULTS.pageSize,
    ADMIN_REFUND_REVIEW_DEFAULTS.maxPageSize
  );

  const offset = (page - 1) * pageSize;
  if (
    !Number.isSafeInteger(page) ||
    !Number.isSafeInteger(pageSize) ||
    !Number.isSafeInteger(offset) ||
    offset > 2_147_483_647
  ) {
    throw new AdminRefundReviewServiceError(
      `Parameter page harus integer positif, pageSize harus integer 1-${ADMIN_REFUND_REVIEW_DEFAULTS.maxPageSize}, dan offset harus valid`,
      { code: "INVALID_PAGINATION", status: 400 }
    );
  }

  return { page, pageSize };
}

function toErrorResponse(error, operation) {
  if (
    error instanceof AdminOperationalRouteError ||
    error instanceof OperationalStatsServiceError ||
    error instanceof AdminRefundReviewServiceError
  ) {
    return jsonResponse({ error: { code: error.code, message: error.message } }, error.status);
  }

  console.error(`P3 Admin operational ${operation} failed`, error);
  return jsonResponse({
    error: {
      code: "INTERNAL_ERROR",
      message: operation === "stats"
        ? "Terjadi kesalahan saat mengambil statistik operasional"
        : operation === "retry refund"
          ? "Terjadi kesalahan saat menjalankan retry refund"
          : "Terjadi kesalahan saat mengambil antrean refund review",
    },
  }, 500);
}

/** GET /api/admin/operational/stats — Admin-only P3 operational aggregates. */
export async function handleGetP3OperationalStats(options = {}) {
  try {
    const serviceClient = await getAdminServiceClient(options);
    const data = await (options.getP3OperationalStatsImpl ?? getP3OperationalStats)(serviceClient);
    return jsonResponse({ data });
  } catch (error) {
    return toErrorResponse(error, "stats");
  }
}

/** GET /api/admin/payments/refund-reviews — read-only Admin refund review queue. */
export async function handleListAdminRefundReviews(request, options = {}) {
  try {
    const pagination = parseRefundReviewPagination(request);
    const serviceClient = await getAdminServiceClient(options);
    const data = await (options.listAdminRefundReviewsImpl ?? listAdminRefundReviews)(
      serviceClient,
      pagination
    );
    return jsonResponse({ data });
  } catch (error) {
    return toErrorResponse(error, "refund reviews");
  }
}

/** POST /api/admin/payments/refund-reviews/[invoiceId]/retry — Admin-only refund retry. */
export async function handleRetryAdminRefundReview(invoiceId, options = {}) {
  try {
    const { serviceClient, adminUserId } = await getAdminServiceContext(options);
    const data = await (options.retryAdminRefundReviewImpl ?? retryAdminRefundReview)(
      serviceClient,
      { invoiceId, adminUserId },
      {
        retryLatePromotionRefundForAdminImpl: options.retryLatePromotionRefundForAdminImpl,
        retryOptions: options.retryOptions,
      }
    );
    return jsonResponse({ data });
  } catch (error) {
    return toErrorResponse(error, "retry refund");
  }
}

export const ADMIN_OPERATIONAL_ROUTE_DEFAULTS = Object.freeze({
  refundReviewPage: ADMIN_REFUND_REVIEW_DEFAULTS.page,
  refundReviewPageSize: ADMIN_REFUND_REVIEW_DEFAULTS.pageSize,
  refundReviewMaxPageSize: ADMIN_REFUND_REVIEW_DEFAULTS.maxPageSize,
});
