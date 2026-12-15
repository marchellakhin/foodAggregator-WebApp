
import {
  createPromotionCheckout,
  PaymentCheckoutServiceError,
} from "./checkout.service.js";

import {
  getSubmissionDetail,
  SubmissionReadServiceError,
} from "../submission/read.service.js";

const PUBLIC_INVOICE_COLUMNS = [
  "id",
  "submission_id",
  "provider",
  "amount",
  "currency",
  "payment_url",
  "payment_status",
  "issued_at",
  "due_at",
  "paid_at",
  "expired_at",
  "refund_status",
  "refunded_at",
  "created_at",
  "updated_at",
].join(",");

const PAYMENT_STATUSES = new Set([
  "pending",
  "paid",
  "expired",
  "failed",
  "cancelled",
]);

const REFUND_STATUSES = new Set([
  "not_requested",
  "pending",
  "refunded",
  "failed",
]);

function jsonOk(data, status = 200) {
  return Response.json(
    { data },
    { status }
  );
}

function jsonError(code, message, status = 400) {
  return Response.json(
    {
      error: {
        code,
        message,
      },
    },
    { status }
  );
}

async function resolveAdminContext() {
  const { getAdminContext } = await import(
    "../sprint3/context.js"
  );

  return getAdminContext();
}

async function resolveUserContext() {
  const { getUserContext } = await import(
    "../sprint3/context.js"
  );

  return getUserContext();
}

function toErrorResponse(error, operation) {
  const knownErrors = [
    PaymentCheckoutServiceError,
    SubmissionReadServiceError,
  ];

  const isKnownError = knownErrors.some(
    (ErrorType) => error instanceof ErrorType
  );

  const isAuthError =
    error?.name === "AuthError" &&
    Number.isInteger(error?.status) &&
    [401, 403].includes(error.status);

  if (isKnownError || isAuthError) {
    return jsonError(
      error.code,
      error.message,
      error.status
    );
  }

  console.error(`P3 payment ${operation} failed`, {
    code: error?.code ?? "INTERNAL_ERROR",
  });

  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat memproses pembayaran",
    500
  );
}

function mapPublicInvoice(row, now = new Date()) {
  if (
    !row?.id ||
    !row?.submission_id ||
    typeof row.provider !== "string" ||
    !PAYMENT_STATUSES.has(row.payment_status) ||
    !REFUND_STATUSES.has(row.refund_status)
  ) {
    throw new PaymentCheckoutServiceError(
      "Data invoice dari database tidak valid",
      {
        code: "INVALID_INVOICE_RESPONSE",
        status: 500,
      }
    );
  }

  const amount = Number(row.amount);

  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    typeof row.currency !== "string" ||
    !/^[A-Z]{3}$/.test(row.currency) ||
    !row.issued_at ||
    !row.due_at ||
    Number.isNaN(new Date(row.issued_at).getTime()) ||
    Number.isNaN(new Date(row.due_at).getTime())
  ) {
    throw new PaymentCheckoutServiceError(
      "Nominal atau waktu invoice tidak valid",
      {
        code: "INVALID_INVOICE_RESPONSE",
        status: 500,
      }
    );
  }

  const deadlinePassed =
    new Date(row.due_at).getTime() <= now.getTime();

  return {
    invoiceId: row.id,
    submissionId: row.submission_id,
    provider: row.provider,
    amount,
    currency: row.currency,

    paymentUrl:
      row.payment_status === "pending" && !deadlinePassed
        ? row.payment_url ?? null
        : null,

    paymentStatus: row.payment_status,
    issuedAt: row.issued_at,
    dueAt: row.due_at,
    paidAt: row.paid_at ?? null,
    expiredAt: row.expired_at ?? null,
    refundStatus: row.refund_status,
    refundedAt: row.refunded_at ?? null,
  };
}

/**
 * POST /api/admin/submissions/[id]/invoice
 *
 * Membuat checkout Midtrans dan menerbitkan invoice.
 * Context Admin harus terverifikasi sebelum service dijalankan.
 */
export async function handleCreateAdminPromotionInvoice(
  submissionId,
  {
    getAdminContextImpl = resolveAdminContext,
    createPromotionCheckoutImpl = createPromotionCheckout,
  } = {}
) {
  try {
    const { supabaseClient } =
      await getAdminContextImpl();

    const result = await createPromotionCheckoutImpl({
      supabaseClient,
      submissionId,
    });

    return jsonOk(result, 200);
  } catch (error) {
    return toErrorResponse(
      error,
      "create promotion invoice"
    );
  }
}

/**
 * GET /api/umkm/submissions/[id]/invoice
 *
 * Membaca invoice milik User yang sedang login.
 * Informasi internal provider tidak dikirim ke browser.
 */
export async function handleGetUserPromotionInvoice(
  submissionId,
  {
    getUserContextImpl = resolveUserContext,
    getSubmissionDetailImpl = getSubmissionDetail,
    now = new Date(),
  } = {}
) {
  try {
    const { supabaseClient, user } =
      await getUserContextImpl();

    if (!user?.id) {
      return jsonError(
        "UNAUTHENTICATED",
        "Autentikasi diperlukan",
        401
      );
    }

    const submission = await getSubmissionDetailImpl(
      supabaseClient,
      submissionId,
      {
        applicantId: user.id,
        isAdmin: false,
      }
    );

    if (submission.type !== "promotion") {
      return jsonError(
        "INVALID_SUBMISSION_TYPE",
        "Invoice hanya tersedia untuk pengajuan promosi",
        400
      );
    }

    const { data, error } = await supabaseClient
      .from("payment_invoices")
      .select(PUBLIC_INVOICE_COLUMNS)
      .eq("submission_id", submission.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new PaymentCheckoutServiceError(
        "Gagal mengambil informasi invoice",
        {
          code: "INVOICE_LOOKUP_FAILED",
          status: 500,
          cause: error,
        }
      );
    }

    if (!data) {
      return jsonError(
        "INVOICE_NOT_FOUND",
        "Invoice pembayaran belum diterbitkan",
        404
      );
    }

    return jsonOk(mapPublicInvoice(data, now));
  } catch (error) {
    return toErrorResponse(
      error,
      "get promotion invoice"
    );
  }
}
