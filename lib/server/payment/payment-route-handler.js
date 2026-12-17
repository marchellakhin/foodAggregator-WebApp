
import {
  createPromotionCheckout,
  createPromotionPaymentAttempt,
  PaymentCheckoutServiceError,
} from "./checkout.service.js";

import {
  getSubmissionDetail,
  SubmissionReadServiceError,
} from "../submission/read.service.js";

import {
  resolveAppBaseUrl,
} from "./payment-redirect.js";

import {
  createServiceClient,
} from "../../supabase/service.js";

import {
  syncPendingMidtransInvoicePaymentStatus,
} from "./midtrans-webhook.service.js";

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
  "current_attempt_number",
  "current_attempt_status",
].join(",");

const STATUS_SYNC_INVOICE_COLUMNS = [
  "id",
  "submission_id",
  "provider",
  "external_reference",
  "transaction_id",
  "amount",
  "currency",
  "payment_status",
  "due_at",
  "current_attempt_number",
  "current_attempt_status",
  "provider_transaction_status",
].join(",");

const SYNCED_INVOICE_COLUMNS = [
  ...PUBLIC_INVOICE_COLUMNS.split(","),
  "external_reference",
  "transaction_id",
  "provider_transaction_status",
].join(",");

const PAYMENT_STATUSES = new Set([
  "pending",
  "paid",
  "expired",
  "failed",
  "cancelled",
]);

const MIN_RETRY_PAGE_EXPIRY_MINUTES = 5;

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
  const attemptStatus = [
    "creating",
    "pending",
    "paid",
    "expired",
    "failed",
    "cancelled",
    "requires_reconciliation",
  ].includes(row.current_attempt_status)
    ? row.current_attempt_status
    : row.payment_url
      ? "pending"
      : "unknown";
  const remainingInvoiceMinutes = Math.floor(
    (new Date(row.due_at).getTime() - now.getTime()) / 60_000
  );
  const canRetryPayment =
    row.payment_status === "pending" &&
    !deadlinePassed &&
    remainingInvoiceMinutes >= MIN_RETRY_PAGE_EXPIRY_MINUTES &&
    ["expired", "failed", "cancelled"].includes(attemptStatus);

  return {
    invoiceId: row.id,
    submissionId: row.submission_id,
    provider: row.provider,
    amount,
    currency: row.currency,
    paymentUrl:
      row.payment_status === "pending" &&
      !deadlinePassed &&
      attemptStatus === "pending"
        ? row.payment_url ?? null
        : null,
    paymentStatus: row.payment_status,
    attemptStatus,
    attemptNumber: Number.isSafeInteger(row.current_attempt_number)
      ? row.current_attempt_number
      : 1,
    canRetryPayment,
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
    request = null,
    env = process.env,
  } = {}
) {
  try {
    const { supabaseClient } =
      await getAdminContextImpl();

    const appBaseUrl = resolveAppBaseUrl({
      request,
      env,
    });

    const result = await createPromotionCheckoutImpl({
      supabaseClient,
      submissionId,
      appBaseUrl,
    });

    return jsonOk(result, 200);
  } catch (error) {
    return toErrorResponse(
      error,
      "create promotion invoice"
    );
  }
}

function safePaymentStatusSyncErrorCode(error) {
  return typeof error?.code === "string" &&
    /^[A-Z0-9_]+$/.test(error.code)
    ? error.code
    : "PAYMENT_STATUS_SYNC_FAILED";
}

async function synchronizePendingMidtransInvoice(
  row,
  {
    createServiceClientImpl,
    syncPendingInvoiceStatusImpl,
    env,
  }
) {
  if (
    row?.provider !== "midtrans" ||
    row?.payment_status !== "pending"
  ) {
    return row;
  }

  let serviceClient;
  try {
    serviceClient = createServiceClientImpl();
  } catch (error) {
    if (error?.code !== "SERVICE_ROLE_CONFIG_INVALID") {
      console.error("Midtrans payment status sync client failed", {
        code: safePaymentStatusSyncErrorCode(error),
      });
    }
    return row;
  }

  try {
    const { data: internalInvoice, error: lookupError } =
      await serviceClient
        .from("payment_invoices")
        .select(STATUS_SYNC_INVOICE_COLUMNS)
        .eq("id", row.id)
        .maybeSingle();

    if (lookupError) {
      console.error("Midtrans payment status sync lookup failed", {
        code: "INVOICE_LOOKUP_FAILED",
      });
      return row;
    }

    if (
      !internalInvoice ||
      internalInvoice.provider !== "midtrans" ||
      internalInvoice.payment_status !== "pending"
    ) {
      return row;
    }

    await syncPendingInvoiceStatusImpl(internalInvoice, {
      env,
      serviceClient,
    });

    const { data: refreshedInvoice, error: refreshError } =
      await serviceClient
        .from("payment_invoices")
        .select(SYNCED_INVOICE_COLUMNS)
        .eq("id", row.id)
        .maybeSingle();

    if (refreshError || !refreshedInvoice) {
      console.error("Midtrans payment status sync refresh failed", {
        code: "INVOICE_REFRESH_FAILED",
      });
      return row;
    }

    return refreshedInvoice;
  } catch (error) {
    console.error("Midtrans payment status sync failed", {
      code: safePaymentStatusSyncErrorCode(error),
    });
    return row;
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
    createServiceClientImpl = createServiceClient,
    syncPendingInvoiceStatusImpl =
      syncPendingMidtransInvoicePaymentStatus,
    env = process.env,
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

    const invoiceRow = await synchronizePendingMidtransInvoice(
      data,
      {
        createServiceClientImpl,
        syncPendingInvoiceStatusImpl,
        env,
      }
    );

    return jsonOk(mapPublicInvoice(invoiceRow, now));
  } catch (error) {
    return toErrorResponse(
      error,
      "get promotion invoice"
    );
  }
}


/**
 * POST /api/umkm/submissions/[id]/invoice
 *
 * Membuat percobaan Midtrans berikutnya untuk invoice yang sama. Percobaan
 * sebelumnya harus sudah diverifikasi expired/failed/cancelled oleh Status API
 * atau webhook, dan invoice application masih berada dalam jendela tujuh hari.
 */
export async function handleCreateUserPromotionPaymentAttempt(
  submissionId,
  {
    getUserContextImpl = resolveUserContext,
    getSubmissionDetailImpl = getSubmissionDetail,
    createServiceClientImpl = createServiceClient,
    syncPendingInvoiceStatusImpl = syncPendingMidtransInvoicePaymentStatus,
    createPromotionPaymentAttemptImpl = createPromotionPaymentAttempt,
    request = null,
    env = process.env,
    now = new Date(),
  } = {}
) {
  try {
    const { supabaseClient, user } = await getUserContextImpl();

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
        "Percobaan pembayaran hanya tersedia untuk pengajuan promosi",
        400
      );
    }

    const serviceClient = createServiceClientImpl();
    const { data: invoice, error: invoiceError } = await serviceClient
      .from("payment_invoices")
      .select(STATUS_SYNC_INVOICE_COLUMNS)
      .eq("submission_id", submission.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (invoiceError) {
      throw new PaymentCheckoutServiceError(
        "Gagal mengambil invoice untuk percobaan pembayaran",
        {
          code: "INVOICE_LOOKUP_FAILED",
          status: 503,
          cause: invoiceError,
        }
      );
    }

    if (!invoice) {
      return jsonError(
        "INVOICE_NOT_FOUND",
        "Invoice pembayaran belum diterbitkan",
        404
      );
    }

    if (invoice.provider !== "midtrans" || invoice.payment_status !== "pending") {
      return jsonError(
        "INVOICE_NOT_PAYABLE",
        "Invoice tidak lagi dapat menerima pembayaran",
        409
      );
    }

    // Re-check Midtrans before allowing a new order ID. If the previous QRIS is
    // still pending at the provider, the backend must not create another one.
    try {
      await syncPendingInvoiceStatusImpl(invoice, {
        env,
        serviceClient,
      });
    } catch (syncError) {
      throw new PaymentCheckoutServiceError(
        "Status pembayaran sebelumnya belum dapat diverifikasi. Percobaan baru belum dibuat untuk mencegah pembayaran ganda.",
        {
          code: "PAYMENT_STATUS_RECONCILIATION_REQUIRED",
          status: 503,
          retryable: true,
          requiresReconciliation: true,
          cause: syncError,
        }
      );
    }

    const { data: refreshedInvoice, error: refreshError } = await serviceClient
      .from("payment_invoices")
      .select(STATUS_SYNC_INVOICE_COLUMNS)
      .eq("id", invoice.id)
      .maybeSingle();

    if (refreshError || !refreshedInvoice) {
      throw new PaymentCheckoutServiceError(
        "Gagal memperbarui status invoice setelah verifikasi Midtrans",
        {
          code: "INVOICE_REFRESH_FAILED",
          status: 503,
          retryable: true,
          requiresReconciliation: true,
          cause: refreshError,
        }
      );
    }

    if (refreshedInvoice.payment_status !== "pending") {
      return jsonError(
        "INVOICE_NOT_PAYABLE",
        "Pembayaran invoice sudah berhasil atau invoice sudah tidak aktif",
        409
      );
    }

    const appBaseUrl = resolveAppBaseUrl({ request, env });
    const result = await createPromotionPaymentAttemptImpl({
      serviceClient,
      invoice: refreshedInvoice,
      appBaseUrl,
      env,
      now,
    });

    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create user payment attempt");
  }
}
