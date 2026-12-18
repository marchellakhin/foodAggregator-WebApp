import {
  retryLatePromotionRefundForAdmin,
  LatePromotionPaymentServiceError,
} from "./late-promotion-payment.service.js";

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REVIEW_ACTIONS = new Set(["refund", "manual_refund"]);
const REVIEW_STATUSES = new Set(["failed", "manual_required"]);
const REFUND_STATUSES = new Set(["not_requested", "pending", "refunded", "failed"]);

export class AdminRefundReviewServiceError extends Error {
  constructor(message, { code = "ADMIN_REFUND_REVIEW_ERROR", status = 500, cause } = {}) {
    super(message, { cause });
    this.name = "AdminRefundReviewServiceError";
    this.code = code;
    this.status = status;
  }
}

function fail(message, code, status = 500, cause) {
  throw new AdminRefundReviewServiceError(message, { code, status, cause });
}

function assertClient(client) {
  if (!client || typeof client.rpc !== "function") {
    fail("Service database client tidak tersedia", "DATABASE_CLIENT_UNAVAILABLE", 503);
  }
}

function validatePagination({ page = DEFAULT_PAGE, pageSize = DEFAULT_PAGE_SIZE } = {}) {
  if (!Number.isSafeInteger(page) || page < 1) {
    fail("Parameter page harus berupa integer mulai dari 1", "INVALID_PAGINATION", 400);
  }
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    fail(`Parameter pageSize harus berupa integer 1-${MAX_PAGE_SIZE}`, "INVALID_PAGINATION", 400);
  }
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(offset) || offset > 2_147_483_647) {
    fail("Rentang pagination tidak valid", "INVALID_PAGINATION", 400);
  }
  return { page, pageSize, offset };
}

function requiredUuid(value, fieldName) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    fail(`Database mengembalikan ${fieldName} yang tidak valid`, "INVALID_REFUND_REVIEW_RESPONSE", 503);
  }
  return value;
}

function requiredString(value, fieldName) {
  if (typeof value !== "string" || value.trim() === "") {
    fail(`Database mengembalikan ${fieldName} yang tidak valid`, "INVALID_REFUND_REVIEW_RESPONSE", 503);
  }
  return value.trim();
}

function nullableString(value) {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : null;
}

function nullableIsoDate(value, fieldName) {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || Number.isNaN(new Date(value).getTime())) {
    fail(`Database mengembalikan ${fieldName} yang tidak valid`, "INVALID_REFUND_REVIEW_RESPONSE", 503);
  }
  return new Date(value).toISOString();
}

function mapReviewRow(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    fail("Database mengembalikan item refund review yang tidak valid", "INVALID_REFUND_REVIEW_RESPONSE", 503);
  }

  const action = requiredString(row.action, "action");
  const actionStatus = requiredString(row.actionStatus, "actionStatus");
  const refundStatus = requiredString(row.refundStatus, "refundStatus");
  const amount = Number(row.amount);
  const attemptCount = Number(row.attemptCount);

  if (
    !REVIEW_ACTIONS.has(action) ||
    !REVIEW_STATUSES.has(actionStatus) ||
    !REFUND_STATUSES.has(refundStatus) ||
    !Number.isFinite(amount) || amount <= 0 ||
    !Number.isSafeInteger(attemptCount) || attemptCount < 0
  ) {
    fail("Database mengembalikan field refund review yang tidak valid", "INVALID_REFUND_REVIEW_RESPONSE", 503);
  }

  return {
    invoiceId: requiredUuid(row.invoiceId, "invoiceId"),
    submissionId: requiredUuid(row.submissionId, "submissionId"),
    restaurantId: requiredUuid(row.restaurantId, "restaurantId"),
    restaurantName: requiredString(row.restaurantName, "restaurantName"),
    submissionStatus: requiredString(row.submissionStatus, "submissionStatus"),
    promotionTitle: nullableString(row.promotionTitle),
    provider: requiredString(row.provider, "provider"),
    externalReference: requiredString(row.externalReference, "externalReference"),
    amount,
    currency: requiredString(row.currency, "currency"),
    paymentStatus: requiredString(row.paymentStatus, "paymentStatus"),
    paymentType: nullableString(row.paymentType),
    paidAt: nullableIsoDate(row.paidAt, "paidAt"),
    refundStatus,
    action,
    actionStatus,
    failureReason: nullableString(row.failureReason),
    requestedAt: nullableIsoDate(row.requestedAt, "requestedAt"),
    completedAt: nullableIsoDate(row.completedAt, "completedAt"),
    attemptCount,
    canRetry: row.provider === "midtrans" && row.paymentStatus === "paid" && action === "refund" && actionStatus === "failed" && refundStatus === "failed",
    createdAt: nullableIsoDate(row.createdAt, "createdAt"),
  };
}

/** Read-only queue for refund actions that failed or require manual handling. */
export async function listAdminRefundReviews(serviceClient, options = {}) {
  assertClient(serviceClient);
  const pagination = validatePagination(options);

  let response;
  try {
    response = await serviceClient.rpc("get_p3_refund_review_queue", {
      p_limit: pagination.pageSize,
      p_offset: pagination.offset,
    });
  } catch (cause) {
    fail("Gagal mengambil antrean refund review", "REFUND_REVIEW_QUERY_FAILED", 503, cause);
  }

  if (response?.error) {
    fail("Database gagal mengambil antrean refund review", "REFUND_REVIEW_QUERY_FAILED", 503, response.error);
  }

  const payload = response?.data;
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Array.isArray(payload.items)) {
    fail("Database mengembalikan antrean refund review yang tidak valid", "INVALID_REFUND_REVIEW_RESPONSE", 503);
  }

  const total = Number(payload.count);
  if (!Number.isSafeInteger(total) || total < 0 || payload.limit !== pagination.pageSize || payload.offset !== pagination.offset) {
    fail("Database mengembalikan metadata refund review yang tidak valid", "INVALID_REFUND_REVIEW_RESPONSE", 503);
  }

  return {
    items: payload.items.map(mapReviewRow),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.ceil(total / pagination.pageSize),
    },
  };
}

/**
 * Runs an Admin-requested retry for one failed Midtrans refund.
 * The payment service re-verifies provider status and claims the invoice
 * atomically before it can reuse the stable refund key.
 */
export async function retryAdminRefundReview(
  serviceClient,
  { invoiceId, adminUserId } = {},
  {
    retryLatePromotionRefundForAdminImpl = retryLatePromotionRefundForAdmin,
    retryOptions = {},
  } = {}
) {
  assertClient(serviceClient);

  if (typeof retryLatePromotionRefundForAdminImpl !== "function") {
    fail(
      "Service retry refund Admin tidak tersedia",
      "REFUND_RETRY_SERVICE_UNAVAILABLE",
      503
    );
  }

  try {
    return await retryLatePromotionRefundForAdminImpl(
      { invoiceId, adminUserId },
      { ...retryOptions, serviceClient }
    );
  } catch (error) {
    if (error instanceof AdminRefundReviewServiceError) throw error;
    if (error instanceof LatePromotionPaymentServiceError) {
      fail(error.message, error.code, error.status, error);
    }
    fail(
      "Gagal menjalankan retry refund Midtrans",
      "REFUND_RETRY_FAILED",
      500,
      error
    );
  }
}

export const ADMIN_REFUND_REVIEW_DEFAULTS = Object.freeze({
  page: DEFAULT_PAGE,
  pageSize: DEFAULT_PAGE_SIZE,
  maxPageSize: MAX_PAGE_SIZE,
});
