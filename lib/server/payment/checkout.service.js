
import { createServiceClient } from "../../supabase/service.js";

import {
  getSubmissionDetail,
  SubmissionReadServiceError,
} from "../submission/read.service.js";

import {
  createSnapTransaction,
  MidtransClientError,
} from "./midtrans-client.js";

import {
  buildPromotionReturnUrl,
  resolveAppBaseUrl,
} from "./payment-redirect.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const INVOICE_COLUMNS = [
  "id",
  "submission_id",
  "provider",
  "provider_invoice_id",
  "external_reference",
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
  "provider_payload",
  "created_at",
  "updated_at",
].join(",");

const ALLOWED_PAYMENT_STATUSES = [
  "pending",
  "paid",
  "expired",
  "failed",
  "cancelled",
];

export class PaymentCheckoutServiceError extends Error {
  constructor(
    message,
    {
      code = "PAYMENT_CHECKOUT_ERROR",
      status = 500,
      retryable = false,
      outcomeUnknown = false,
      requiresReconciliation = false,
      externalReference = null,
      cause,
    } = {}
  ) {
    super(message, { cause });

    this.name = "PaymentCheckoutServiceError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.outcomeUnknown = outcomeUnknown;
    this.requiresReconciliation = requiresReconciliation;
    this.externalReference = externalReference;
  }
}

function assertSupabaseClient(client, name) {
  if (
    !client ||
    typeof client.from !== "function"
  ) {
    throw new PaymentCheckoutServiceError(
      `${name} Supabase client tidak tersedia`,
      {
        code: "DATABASE_CLIENT_UNAVAILABLE",
        status: 500,
      }
    );
  }
}

function validateSubmissionId(submissionId) {
  if (
    typeof submissionId !== "string" ||
    !UUID_PATTERN.test(submissionId)
  ) {
    throw new PaymentCheckoutServiceError(
      "Submission ID tidak valid",
      {
        code: "INVALID_SUBMISSION_ID",
        status: 400,
      }
    );
  }

  return submissionId.toLowerCase();
}

function createExternalReference(submissionId) {
  const reference = `BNB-PROMO-${submissionId}`;

  if (reference.length > 46) {
    throw new PaymentCheckoutServiceError(
      "External reference melebihi batas Midtrans",
      {
        code: "INVALID_EXTERNAL_REFERENCE",
        status: 500,
      }
    );
  }

  return reference;
}

function validatePromotionSubmission(
  submission,
  { allowPendingPayment = false } = {}
) {
  if (submission.type !== "promotion") {
    throw new PaymentCheckoutServiceError(
      "Invoice hanya dapat diterbitkan untuk pengajuan promosi",
      {
        code: "INVALID_SUBMISSION_TYPE",
        status: 400,
      }
    );
  }

  const allowedStatuses = allowPendingPayment
    ? ["approved", "pending_payment"]
    : ["approved"];

  if (!allowedStatuses.includes(submission.status)) {
    throw new PaymentCheckoutServiceError(
      "Pengajuan promosi belum siap untuk diterbitkan invoice",
      {
        code: "SUBMISSION_NOT_READY_FOR_PAYMENT",
        status: 409,
      }
    );
  }

  if (!submission.details?.promotion) {
    throw new PaymentCheckoutServiceError(
      "Snapshot pengajuan promosi tidak tersedia",
      {
        code: "PROMOTION_DETAILS_NOT_FOUND",
        status: 500,
      }
    );
  }

  return submission.details.promotion;
}

function validatePromotionAmount(promotion) {
  const amount = promotion?.package?.priceAmount;
  const currency = promotion?.package?.currency;

  if (currency !== "IDR") {
    throw new PaymentCheckoutServiceError(
      "Pembayaran promosi saat ini hanya mendukung IDR",
      {
        code: "UNSUPPORTED_CURRENCY",
        status: 400,
      }
    );
  }

  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0
  ) {
    throw new PaymentCheckoutServiceError(
      "Harga snapshot paket tidak valid",
      {
        code: "INVALID_PROMOTION_AMOUNT",
        status: 400,
      }
    );
  }

  return amount;
}

function mapInvoice(row) {
  if (
    !row ||
    !row.id ||
    !row.submission_id ||
    !row.external_reference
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
    amount <= 0
  ) {
    throw new PaymentCheckoutServiceError(
      "Nominal invoice dari database tidak valid",
      {
        code: "INVALID_INVOICE_RESPONSE",
        status: 500,
      }
    );
  }

  return {
    invoiceId: row.id,
    submissionId: row.submission_id,
    provider: row.provider,
    amount,
    currency: row.currency,
    paymentUrl:
      row.payment_status === "pending"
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

function mapRpcInvoice(data) {
  const result = Array.isArray(data)
    ? data[0]
    : data;

  if (
    !result ||
    typeof result !== "object"
  ) {
    throw new PaymentCheckoutServiceError(
      "RPC penerbitan invoice tidak mengembalikan data yang valid",
      {
        code: "INVALID_INVOICE_RESPONSE",
        status: 500,
      }
    );
  }

  const amount = Number(result.amount);

  if (
    !result.invoiceId ||
    !result.submissionId ||
    !result.paymentStatus ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  ) {
    throw new PaymentCheckoutServiceError(
      "Hasil RPC invoice tidak lengkap",
      {
        code: "INVALID_INVOICE_RESPONSE",
        status: 500,
      }
    );
  }

  return {
    invoiceId: result.invoiceId,
    submissionId: result.submissionId,
    provider: result.provider,
    amount,
    currency: result.currency,
    paymentUrl: result.paymentUrl ?? null,
    paymentStatus: result.paymentStatus,
    issuedAt: result.issuedAt,
    dueAt: result.dueAt,
    paidAt: result.paidAt ?? null,
    expiredAt: result.expiredAt ?? null,
    refundStatus: result.refundStatus ?? "not_requested",
    refundedAt: result.refundedAt ?? null,
  };
}

async function findInvoiceBySubmission(
  serviceClient,
  submissionId
) {
  assertSupabaseClient(serviceClient, "Service");

  const { data, error } = await serviceClient
    .from("payment_invoices")
    .select(INVOICE_COLUMNS)
    .eq("submission_id", submissionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new PaymentCheckoutServiceError(
      "Gagal memeriksa invoice yang sudah diterbitkan",
      {
        code: "INVOICE_LOOKUP_FAILED",
        status: 500,
        retryable: true,
        cause: error,
      }
    );
  }

  return data ?? null;
}

function validateExistingInvoice(
  invoice,
  submissionId,
  promotion,
  now
) {
  if (invoice.provider !== "midtrans") {
    throw new PaymentCheckoutServiceError(
      "Invoice menggunakan provider pembayaran yang berbeda",
      {
        code: "PAYMENT_PROVIDER_MISMATCH",
        status: 409,
      }
    );
  }

  if (invoice.submission_id !== submissionId) {
    throw new PaymentCheckoutServiceError(
      "Invoice tidak sesuai dengan pengajuan",
      {
        code: "INVOICE_SUBMISSION_MISMATCH",
        status: 500,
      }
    );
  }

  if (
    !ALLOWED_PAYMENT_STATUSES.includes(
      invoice.payment_status
    )
  ) {
    throw new PaymentCheckoutServiceError(
      "Status invoice tidak dikenal",
      {
        code: "INVALID_INVOICE_STATUS",
        status: 500,
      }
    );
  }

  const snapshotAmount = validatePromotionAmount(promotion);
  const invoiceAmount = Number(invoice.amount);

  if (
    invoiceAmount !== snapshotAmount ||
    invoice.currency !== promotion.package.currency
  ) {
    throw new PaymentCheckoutServiceError(
      "Nominal invoice tidak sesuai dengan snapshot paket",
      {
        code: "INVOICE_SNAPSHOT_MISMATCH",
        status: 500,
      }
    );
  }

  if (
    invoice.payment_status === "pending" &&
    invoice.due_at &&
    new Date(invoice.due_at).getTime() <= now.getTime()
  ) {
    throw new PaymentCheckoutServiceError(
      "Invoice telah melewati batas waktu pembayaran dan memerlukan proses expiry",
      {
        code: "INVOICE_DEADLINE_PASSED",
        status: 409,
      }
    );
  }

  if (
    invoice.payment_status === "pending" &&
    (!invoice.payment_url || !invoice.provider_invoice_id)
  ) {
    throw new PaymentCheckoutServiceError(
      "Data checkout invoice belum lengkap. Rekonsiliasi pembayaran diperlukan sebelum mencoba kembali.",
      {
        code: "CHECKOUT_REQUIRES_RECONCILIATION",
        status: 503,
        requiresReconciliation: true,
        externalReference: invoice.external_reference,
      }
    );
  }
}

function mapRpcError(error) {
  if (error?.code === "28000") {
    return new PaymentCheckoutServiceError(
      "Autentikasi diperlukan untuk menerbitkan invoice",
      {
        code: "UNAUTHENTICATED",
        status: 401,
        cause: error,
      }
    );
  }

  if (error?.code === "42501") {
    return new PaymentCheckoutServiceError(
      "Hanya Admin yang dapat menerbitkan invoice",
      {
        code: "FORBIDDEN",
        status: 403,
        cause: error,
      }
    );
  }

  if (error?.code === "P0002") {
    return new PaymentCheckoutServiceError(
      "Pengajuan promosi tidak ditemukan",
      {
        code: "SUBMISSION_NOT_FOUND",
        status: 404,
        cause: error,
      }
    );
  }

  if (error?.code === "55000") {
    return new PaymentCheckoutServiceError(
      "Pengajuan promosi tidak lagi dapat diterbitkan invoice",
      {
        code: "SUBMISSION_NOT_READY_FOR_PAYMENT",
        status: 409,
        cause: error,
      }
    );
  }

  return new PaymentCheckoutServiceError(
    "Gagal menyimpan invoice pembayaran",
    {
      code: "INVOICE_PERSIST_FAILED",
      status: 500,
      cause: error,
    }
  );
}

async function requestSnapCheckout({
  externalReference,
  grossAmount,
  createSnapTransactionImpl,
  now,
  callbacks,
}) {
  try {
    return await createSnapTransactionImpl(
      {
        orderId: externalReference,
        idempotencyKey: externalReference,
        grossAmount,
        expiryStartTime: now,
        callbacks,
      }
    );
  } catch (error) {
    if (error instanceof MidtransClientError) {
      if (error.outcomeUnknown) {
        throw new PaymentCheckoutServiceError(
          "Hasil pembuatan transaksi Midtrans belum dapat dipastikan. Jangan membuat transaksi baru sebelum rekonsiliasi status dilakukan.",
          {
            code: "PAYMENT_OUTCOME_UNKNOWN",
            status: 503,
            outcomeUnknown: true,
            requiresReconciliation: true,
            externalReference,
            cause: error,
          }
        );
      }

      throw new PaymentCheckoutServiceError(
        "Midtrans menolak pembuatan sesi pembayaran",
        {
          code: error.code,
          status: error.status,
          cause: error,
        }
      );
    }

    throw new PaymentCheckoutServiceError(
      "Terjadi kesalahan saat menghubungi payment gateway",
      {
        code: "MIDTRANS_REQUEST_FAILED",
        status: 502,
        outcomeUnknown: true,
        requiresReconciliation: true,
        externalReference,
        cause: error,
      }
    );
  }
}

/**
 * Menerbitkan checkout promosi menggunakan Midtrans Snap.
 *
 * Session client:
 * - Membaca submission dengan kebijakan RLS Admin.
 * - Memanggil RPC yang menggunakan auth.uid().
 *
 * Service-role client:
 * - Hanya digunakan setelah pemeriksaan submission melalui session.
 * - Membaca invoice internal untuk idempotency dan pemulihan.
 *
 * Harga selalu bersumber dari snapshot paket promosi.
 */
export async function createPromotionCheckout({
  supabaseClient,
  serviceClient = null,
  submissionId,
  createSnapTransactionImpl = createSnapTransaction,
  appBaseUrl = null,
  env = process.env,
  now = new Date(),
}) {
  assertSupabaseClient(supabaseClient, "Session");

  if (typeof supabaseClient.rpc !== "function") {
    throw new PaymentCheckoutServiceError(
      "Session Supabase RPC tidak tersedia",
      {
        code: "DATABASE_RPC_UNAVAILABLE",
        status: 500,
      }
    );
  }

  const normalizedSubmissionId =
    validateSubmissionId(submissionId);

  if (
    typeof createSnapTransactionImpl !== "function"
  ) {
    throw new PaymentCheckoutServiceError(
      "Midtrans client tidak tersedia",
      {
        code: "MIDTRANS_CLIENT_UNAVAILABLE",
        status: 500,
      }
    );
  }

  if (
    !(now instanceof Date) ||
    Number.isNaN(now.getTime())
  ) {
    throw new PaymentCheckoutServiceError(
      "Waktu penerbitan invoice tidak valid",
      {
        code: "INVALID_ISSUED_AT",
        status: 400,
      }
    );
  }

  // PENTING:
  // Baca submission melalui session terlebih dahulu.
  // RLS policy P3 admins read submissions memastikan
  // pengguna yang bukan Admin tidak dapat melanjutkan.
  let submission;

  try {
    submission = await getSubmissionDetail(
      supabaseClient,
      normalizedSubmissionId,
      { isAdmin: true }
    );
  } catch (error) {
    if (error instanceof SubmissionReadServiceError) {
      throw error;
    }

    throw new PaymentCheckoutServiceError(
      "Gagal membaca detail pengajuan promosi",
      {
        code: "SUBMISSION_FETCH_FAILED",
        status: 500,
        cause: error,
      }
    );
  }

  // Service role baru boleh digunakan setelah session Admin lolos RLS.
  let trustedClient;

  try {
    trustedClient =
      serviceClient ?? createServiceClient();
  } catch (error) {
    throw new PaymentCheckoutServiceError(
      "Konfigurasi service-role Supabase belum tersedia",
      {
        code: "SERVICE_CLIENT_UNAVAILABLE",
        status: 500,
        cause: error,
      }
    );
  }

  assertSupabaseClient(trustedClient, "Service");

  // Cek invoice sebelum memanggil Midtrans.
  // Ini mencegah pembuatan transaksi berulang untuk checkout yang lengkap.
  const existingInvoice = await findInvoiceBySubmission(
    trustedClient,
    normalizedSubmissionId
  );

  const promotion = validatePromotionSubmission(
    submission,
    {
      allowPendingPayment: Boolean(existingInvoice),
    }
  );

  const grossAmount = validatePromotionAmount(promotion);

  if (existingInvoice) {
    validateExistingInvoice(
      existingInvoice,
      normalizedSubmissionId,
      promotion,
      now
    );

    // Invoice yang sudah ada tidak boleh diterbitkan ulang.
    return mapInvoice(existingInvoice);
  }

  const externalReference = createExternalReference(
    normalizedSubmissionId
  );

  const returnUrl = buildPromotionReturnUrl({
    appBaseUrl:
      appBaseUrl ?? resolveAppBaseUrl({ env }),
    submissionId: normalizedSubmissionId,
    env,
  });

  if (!returnUrl) {
    throw new PaymentCheckoutServiceError(
      "URL kembali ke aplikasi Rasora belum dikonfigurasi dengan benar",
      {
        code: "PAYMENT_REDIRECT_URL_UNAVAILABLE",
        status: 500,
      }
    );
  }

  // Buat transaksi provider hanya jika submission approved
  // dan belum memiliki invoice.
  const snap = await requestSnapCheckout({
    externalReference,
    grossAmount,
    createSnapTransactionImpl,
    now,
    callbacks: {
      finish: returnUrl,
      error: returnUrl,
    },
  });

  if (
    !snap ||
    snap.orderId !== externalReference ||
    typeof snap.token !== "string" ||
    typeof snap.redirectUrl !== "string"
  ) {
    throw new PaymentCheckoutServiceError(
      "Respons checkout Midtrans tidak lengkap",
      {
        code: "INVALID_MIDTRANS_RESPONSE",
        status: 502,
        requiresReconciliation: true,
        externalReference,
      }
    );
  }

  // Simpan invoice memakai session Admin.
  // RPC mengambil amount dan currency dari snapshot database.
  const { data, error } = await supabaseClient.rpc(
    "issue_umkm_promotion_invoice",
    {
      p_submission_id: normalizedSubmissionId,
      p_provider: "midtrans",
      p_provider_invoice_id: snap.token,
      p_external_reference: externalReference,
      p_payment_url: snap.redirectUrl,
    }
  );

  if (error) {
    // RPC dapat gagal menerima respons walaupun transaksi database
    // sudah selesai. Periksa invoice sebelum menyatakan gagal.
    let persistedInvoice;

    try {
      persistedInvoice = await findInvoiceBySubmission(
        trustedClient,
        normalizedSubmissionId
      );
    } catch (lookupError) {
      console.error("P3 invoice persistence lookup failed", {
        submissionId: normalizedSubmissionId,
        externalReference,
        code: lookupError.code ?? "INVOICE_LOOKUP_FAILED",
      });

      throw new PaymentCheckoutServiceError(
        "Transaksi provider sudah dibuat, tetapi hasil penyimpanan invoice belum dapat dipastikan. Rekonsiliasi diperlukan.",
        {
          code: "INVOICE_PERSISTENCE_UNKNOWN",
          status: 503,
          requiresReconciliation: true,
          externalReference,
          cause: lookupError,
        }
      );
    }

    if (persistedInvoice) {
      validateExistingInvoice(
        persistedInvoice,
        normalizedSubmissionId,
        promotion,
        now
      );

      return mapInvoice(persistedInvoice);
    }

    // Jangan otomatis membuat Snap transaction baru.
    // Referensi yang sama harus diperiksa menggunakan Get Status API
    // pada implementasi rekonsiliasi berikutnya.
    const mappedError = mapRpcError(error);

    throw new PaymentCheckoutServiceError(
      "Transaksi Midtrans berhasil dibuat, tetapi invoice lokal belum tersimpan. Rekonsiliasi diperlukan sebelum mencoba kembali.",
      {
        code: "PROVIDER_TRANSACTION_REQUIRES_RECONCILIATION",
        status: 503,
        requiresReconciliation: true,
        externalReference,
        cause: mappedError,
      }
    );
  }

  return mapRpcInvoice(data);
}
