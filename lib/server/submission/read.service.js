import { SUBMISSION_STATUS, SUBMISSION_TYPE } from "./constants.js";
import { getPromotionLifecycleStatus } from "../promotion/lifecycle.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SUBMISSION_TYPES = new Set(Object.values(SUBMISSION_TYPE));
const SUBMISSION_STATUSES = new Set(Object.values(SUBMISSION_STATUS));
const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 50;

const SUBMISSION_LIST_COLUMNS = [
  "id",
  "restaurant_id",
  "submission_type",
  "status",
  "submitted_at",
  "resubmitted_at",
  "created_at",
  "updated_at",
  "restaurant:restaurants(id,name,address,image_url)",
].join(",");

const ADMIN_SUBMISSION_LIST_COLUMNS = [
  "applicant_id",
  SUBMISSION_LIST_COLUMNS,
].join(",");

const SUBMISSION_DETAIL_COLUMNS = [
  "id",
  "applicant_id",
  "restaurant_id",
  "submission_type",
  "status",
  "submitted_at",
  "resubmitted_at",
  "cancelled_at",
  "cancel_reason",
  "correction_resolution",
  "correction_applied_at",
  "created_at",
  "updated_at",
  "restaurant:restaurants(id,name,address,image_url)",
].join(",");

export class SubmissionReadServiceError extends Error {
  constructor(message, { code = "SUBMISSION_READ_ERROR", status = 500, cause } = {}) {
    super(message);
    this.name = "SubmissionReadServiceError";
    this.code = code;
    this.status = status;

    if (cause) {
      this.cause = cause;
    }
  }
}

function assertSupabaseClient(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw new SubmissionReadServiceError("Supabase server client tidak tersedia", {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      status: 500,
    });
  }
}

function requiredUuid(value, fieldName) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new SubmissionReadServiceError(`${fieldName} tidak valid`, {
      code: fieldName === "Submission ID" ? "INVALID_SUBMISSION_ID" : "UNAUTHENTICATED",
      status: fieldName === "Submission ID" ? 400 : 401,
    });
  }

  return value;
}

function mapDatabaseError(error, operation) {
  if (error?.code === "28000") {
    return new SubmissionReadServiceError("Autentikasi diperlukan", {
      code: "UNAUTHENTICATED",
      status: 401,
      cause: error,
    });
  }

  if (error?.code === "42501") {
    return new SubmissionReadServiceError("Kamu tidak memiliki akses untuk membaca pengajuan ini", {
      code: "FORBIDDEN",
      status: 403,
      cause: error,
    });
  }

  return new SubmissionReadServiceError(
    operation === "detail"
      ? "Gagal mengambil detail pengajuan"
      : "Gagal mengambil daftar pengajuan",
    {
      code: "SUBMISSION_FETCH_FAILED",
      status: 500,
      cause: error,
    }
  );
}

function mapRestaurant(row) {
  const restaurant = row?.restaurant;
  if (!restaurant || typeof restaurant !== "object") {
    return null;
  }

  return {
    id: restaurant.id ?? row.restaurant_id,
    name: restaurant.name ?? null,
    address: restaurant.address ?? null,
    imageUrl: restaurant.image_url ?? null,
  };
}

function mapSubmissionSummary(row) {
  if (!row?.id || !row?.restaurant_id || !SUBMISSION_TYPES.has(row.submission_type) || !SUBMISSION_STATUSES.has(row.status)) {
    throw new SubmissionReadServiceError("Database mengembalikan data pengajuan yang tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  return {
    id: row.id,
    type: row.submission_type,
    status: row.status,
    restaurantId: row.restaurant_id,
    restaurant: mapRestaurant(row),
    submittedAt: row.submitted_at ?? null,
    resubmittedAt: row.resubmitted_at ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

function mapClaimDetails(row) {
  if (!row) {
    throw new SubmissionReadServiceError("Detail pengajuan klaim tidak ditemukan", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  return {
    applicantFullName: row.applicant_full_name,
    applicantPhone: row.applicant_phone,
    businessRelationship: row.business_relationship,
    socialMediaUrl: row.social_media_url ?? null,
    officialContact: row.official_contact ?? null,
    additionalInformation: row.additional_information ?? null,
  };
}

function mapCorrectionDetails(detailRow, itemRows) {
  if (!detailRow || !Array.isArray(itemRows)) {
    throw new SubmissionReadServiceError("Detail pengajuan koreksi tidak lengkap", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  return {
    additionalInformation: detailRow.additional_information ?? null,
    items: itemRows.map((item) => ({
      id: item.id,
      fieldKey: item.field_key,
      fieldLabel: item.field_label,
      currentValue: item.current_value ?? null,
      proposedValue: item.proposed_value,
      reason: item.reason,
      sortOrder: item.sort_order,
    })),
  };
}

function mapPromotionDetails(row) {
  if (!row) {
    throw new SubmissionReadServiceError("Detail pengajuan promosi tidak ditemukan", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  const priceAmount = Number(row.package_price_snapshot);
  const durationDays = Number(row.package_duration_days_snapshot);

  if (!Number.isFinite(priceAmount) || !Number.isInteger(durationDays)) {
    throw new SubmissionReadServiceError("Snapshot paket promosi tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  return {
    package: {
      id: row.package_id,
      name: row.package_name_snapshot,
      priceAmount,
      currency: row.package_currency_snapshot,
      durationDays,
      terms: row.package_terms_snapshot ?? "",
    },
    promotionTitle: row.promotion_title,
    promotionDescription: row.promotion_description ?? null,
    startsAt: row.starts_at,
  };
}

async function loadPromotionLifecycle(
  supabaseClient,
  submission,
  promotionDetails,
  now,
  operation = "detail"
) {
  const [invoiceResponse, promotionResponse] = await Promise.all([
    supabaseClient
      .from("payment_invoices")
      .select("payment_status,due_at,paid_at,refund_status")
      .eq("submission_id", submission.id)
      .order("issued_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabaseClient
      .from("promotions")
      .select("id,starts_at,ends_at,cancelled_at")
      .eq("submission_id", submission.id)
      .maybeSingle(),
  ]);

  if (invoiceResponse?.error) {
    throw mapDatabaseError(invoiceResponse.error, operation);
  }
  if (promotionResponse?.error) {
    throw mapDatabaseError(promotionResponse.error, operation);
  }

  const invoice = invoiceResponse?.data ?? null;
  const schedule = promotionResponse?.data ?? null;
  let startsAt = schedule?.starts_at ?? promotionDetails?.startsAt ?? null;

  if (
    startsAt === null &&
    invoice?.payment_status === "paid" &&
    invoice?.paid_at
  ) {
    const { data: detail, error: detailError } = await supabaseClient
      .from("promotion_submission_details")
      .select("starts_at")
      .eq("submission_id", submission.id)
      .maybeSingle();

    if (detailError) {
      throw mapDatabaseError(detailError, operation);
    }
    startsAt = detail?.starts_at ?? null;
  }

  return {
    status: getPromotionLifecycleStatus({
      submissionStatus: submission.status,
      paymentStatus: invoice?.payment_status ?? null,
      paidAt: invoice?.paid_at ?? null,
      dueAt: invoice?.due_at ?? null,
      refundStatus: invoice?.refund_status ?? "not_requested",
      promotionId: schedule?.id ?? null,
      promotionCancelledAt: schedule?.cancelled_at ?? null,
      startsAt,
      endsAt: schedule?.ends_at ?? null,
      now,
    }),
    promotionId: schedule?.id ?? null,
    startsAt,
    endsAt: schedule?.ends_at ?? null,
    paymentStatus: invoice?.payment_status ?? null,
    paidAt: invoice?.paid_at ?? null,
    dueAt: invoice?.due_at ?? null,
    refundStatus: invoice?.refund_status ?? null,
  };
}

function mapReview(row) {
  return {
    id: row.id,
    action: row.action,
    note: row.note ?? null,
    reviewedAt: row.reviewed_at,
  };
}

function validateListOptions(options = {}) {
  const page = options.page ?? DEFAULT_PAGE;
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;

  if (!Number.isSafeInteger(page) || page < 1) {
    throw new SubmissionReadServiceError("Parameter page harus berupa integer mulai dari 1", {
      code: "INVALID_PAGINATION",
      status: 400,
    });
  }

  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    throw new SubmissionReadServiceError(`Parameter pageSize harus berupa integer 1-${MAX_PAGE_SIZE}`, {
      code: "INVALID_PAGINATION",
      status: 400,
    });
  }

  if (options.type != null && !SUBMISSION_TYPES.has(options.type)) {
    throw new SubmissionReadServiceError("Filter type tidak valid", {
      code: "INVALID_SUBMISSION_TYPE",
      status: 400,
    });
  }

  if (options.status != null && !SUBMISSION_STATUSES.has(options.status)) {
    throw new SubmissionReadServiceError("Filter status tidak valid", {
      code: "INVALID_SUBMISSION_STATUS",
      status: 400,
    });
  }

  const from = (page - 1) * pageSize;
  if (!Number.isSafeInteger(from)) {
    throw new SubmissionReadServiceError("Rentang pagination tidak valid", {
      code: "INVALID_PAGINATION",
      status: 400,
    });
  }

  return { page, pageSize, from, to: from + pageSize - 1 };
}

/**
 * Mengambil daftar pengajuan milik User yang sedang login.
 * Identitas pemohon wajib berasal dari session terverifikasi pada route handler.
 */
export async function listUserSubmissions(supabaseClient, applicantId, options = {}) {
  assertSupabaseClient(supabaseClient);
  requiredUuid(applicantId, "Applicant ID");
  const pagination = validateListOptions(options);

  let query = supabaseClient
    .from("umkm_submissions")
    .select(SUBMISSION_LIST_COLUMNS, { count: "exact" })
    .eq("applicant_id", applicantId);

  if (options.type) {
    query = query.eq("submission_type", options.type);
  }

  if (options.status) {
    query = query.eq("status", options.status);
  }

  const { data, error, count } = await query
    .order("submitted_at", { ascending: false })
    .range(pagination.from, pagination.to);

  if (error) {
    throw mapDatabaseError(error, "list");
  }

  if (!Array.isArray(data)) {
    throw new SubmissionReadServiceError("Database mengembalikan daftar pengajuan yang tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  const total = Number.isInteger(count) && count >= 0 ? count : data.length;
  const now = options.now instanceof Date ? options.now : new Date();

  return {
    items: await Promise.all(data.map(async (row) => {
      const summary = mapSubmissionSummary(row);

      if (summary.type !== SUBMISSION_TYPE.PROMOTION) {
        return summary;
      }

      const lifecycle = await loadPromotionLifecycle(
        supabaseClient,
        row,
        null,
        now,
        "list"
      );

      return {
        ...summary,
        status: lifecycle.status ?? summary.status,
      };
    })),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.ceil(total / pagination.pageSize),
    },
  };
}

/**
 * Mengambil daftar seluruh pengajuan untuk panel Admin.
 * Route handler wajib memastikan role Admin dari session terverifikasi;
 * RLS database tetap menjadi lapisan otorisasi tambahan.
 */
export async function listAdminSubmissions(supabaseClient, options = {}) {
  assertSupabaseClient(supabaseClient);
  const pagination = validateListOptions(options);

  let query = supabaseClient
    .from("umkm_submissions")
    .select(ADMIN_SUBMISSION_LIST_COLUMNS, { count: "exact" });

  if (options.type) {
    query = query.eq("submission_type", options.type);
  }

  if (options.status) {
    query = query.eq("status", options.status);
  }

  const { data, error, count } = await query
    .order("submitted_at", { ascending: false })
    .range(pagination.from, pagination.to);

  if (error) {
    throw mapDatabaseError(error, "list");
  }

  if (!Array.isArray(data)) {
    throw new SubmissionReadServiceError("Database mengembalikan daftar pengajuan yang tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  const total = Number.isInteger(count) && count >= 0 ? count : data.length;
  const now = options.now instanceof Date ? options.now : new Date();

  return {
    items: await Promise.all(data.map(async (row) => {
      if (typeof row.applicant_id !== "string" || !UUID_PATTERN.test(row.applicant_id)) {
        throw new SubmissionReadServiceError("Database mengembalikan identitas pemohon yang tidak valid", {
          code: "INVALID_DATABASE_RESPONSE",
          status: 500,
        });
      }

      const summary = mapSubmissionSummary(row);

      if (summary.type !== SUBMISSION_TYPE.PROMOTION) {
        return {
          ...summary,
          applicantId: row.applicant_id,
        };
      }

      const lifecycle = await loadPromotionLifecycle(
        supabaseClient,
        row,
        null,
        now,
        "list"
      );

      return {
        ...summary,
        status: lifecycle.status ?? summary.status,
        applicantId: row.applicant_id,
      };
    })),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.ceil(total / pagination.pageSize),
    },
  };
}

/**
 * Mengambil detail pengajuan milik pemohon atau detail penuh untuk Admin.
 * RLS tetap menjadi lapisan pembatasan akses database.
 */
export async function getSubmissionDetail(
  supabaseClient,
  submissionId,
  { applicantId = null, isAdmin = false, now = new Date() } = {}
) {
  assertSupabaseClient(supabaseClient);
  requiredUuid(submissionId, "Submission ID");

  if (!isAdmin) {
    requiredUuid(applicantId, "Applicant ID");
  }

  let submissionQuery = supabaseClient
    .from("umkm_submissions")
    .select(SUBMISSION_DETAIL_COLUMNS)
    .eq("id", submissionId);

  if (!isAdmin) {
    submissionQuery = submissionQuery.eq("applicant_id", applicantId);
  }

  const { data: submission, error: submissionError } = await submissionQuery.maybeSingle();

  if (submissionError) {
    throw mapDatabaseError(submissionError, "detail");
  }

  if (!submission) {
    throw new SubmissionReadServiceError("Pengajuan tidak ditemukan", {
      code: "SUBMISSION_NOT_FOUND",
      status: 404,
    });
  }

  if (!SUBMISSION_TYPES.has(submission.submission_type) || !SUBMISSION_STATUSES.has(submission.status)) {
    throw new SubmissionReadServiceError("Database mengembalikan jenis atau status pengajuan yang tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  let details;
  let effectiveStatus = null;
  if (submission.submission_type === SUBMISSION_TYPE.CLAIM) {
    const { data, error } = await supabaseClient
      .from("claim_submission_details")
      .select("applicant_full_name,applicant_phone,business_relationship,social_media_url,official_contact,additional_information")
      .eq("submission_id", submissionId)
      .maybeSingle();

    if (error) {
      throw mapDatabaseError(error, "detail");
    }
    details = { claim: mapClaimDetails(data) };
  } else if (submission.submission_type === SUBMISSION_TYPE.CORRECTION) {
    const { data: correctionDetails, error: correctionError } = await supabaseClient
      .from("correction_submission_details")
      .select("additional_information")
      .eq("submission_id", submissionId)
      .maybeSingle();

    if (correctionError) {
      throw mapDatabaseError(correctionError, "detail");
    }

    const { data: correctionItems, error: itemsError } = await supabaseClient
      .from("correction_submission_items")
      .select("id,field_key,field_label,current_value,proposed_value,reason,sort_order")
      .eq("correction_submission_id", submissionId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (itemsError) {
      throw mapDatabaseError(itemsError, "detail");
    }

    details = { correction: mapCorrectionDetails(correctionDetails, correctionItems) };
  } else {
    const { data, error } = await supabaseClient
      .from("promotion_submission_details")
      .select("package_id,package_name_snapshot,package_price_snapshot,package_currency_snapshot,package_duration_days_snapshot,package_terms_snapshot,promotion_title,promotion_description,starts_at")
      .eq("submission_id", submissionId)
      .maybeSingle();

    if (error) {
      throw mapDatabaseError(error, "detail");
    }
    const promotionDetails = mapPromotionDetails(data);
    promotionDetails.lifecycle = await loadPromotionLifecycle(
      supabaseClient,
      submission,
      promotionDetails,
      now
    );
    details = { promotion: promotionDetails };
    if (promotionDetails.lifecycle.status) {
      effectiveStatus = promotionDetails.lifecycle.status;
    }
  }

  let reviewsQuery = supabaseClient
    .from("submission_reviews")
    .select("id,action,note,reviewed_at")
    .eq("submission_id", submissionId);

  if (!isAdmin) {
    reviewsQuery = reviewsQuery.eq("visible_to_applicant", true);
  }

  reviewsQuery = reviewsQuery.order("reviewed_at", { ascending: false });
  if (isAdmin) {
    // Admin detail follows README section 11.3: show the latest review context,
    // not the applicant's older revision history.
    reviewsQuery = reviewsQuery.limit(1);
  }

  const { data: reviews, error: reviewsError } = await reviewsQuery;

  if (reviewsError) {
    throw mapDatabaseError(reviewsError, "detail");
  }

  if (!Array.isArray(reviews)) {
    throw new SubmissionReadServiceError("Database mengembalikan riwayat review yang tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  return {
    ...mapSubmissionSummary(submission),
    ...(effectiveStatus ? { status: effectiveStatus } : {}),
    cancelledAt: submission.cancelled_at ?? null,
    cancelReason: submission.cancel_reason ?? null,
    correctionApplication: submission.submission_type === SUBMISSION_TYPE.CORRECTION
      && submission.correction_resolution
      ? {
          mode: submission.correction_resolution,
          status: submission.correction_resolution === "manual"
            ? "manual_update_required"
            : submission.correction_applied_at
              ? "applied"
              : "pending",
          appliedAt: submission.correction_applied_at ?? null,
        }
      : null,
    details,
    reviews: reviews.map(mapReview),
  };
}

export const SUBMISSION_READ_DEFAULTS = Object.freeze({
  page: DEFAULT_PAGE,
  pageSize: DEFAULT_PAGE_SIZE,
  maxPageSize: MAX_PAGE_SIZE,
});
