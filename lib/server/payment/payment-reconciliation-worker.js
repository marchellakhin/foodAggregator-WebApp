import { createServiceClient } from "../../supabase/service.js";

import {
  getMidtransTransactionStatus,
  MidtransStatusClientError,
} from "./midtrans-status-client.js";
import {
  verifyMidtransStatusForInvoice,
  MidtransWebhookServiceError,
} from "./midtrans-webhook.service.js";
import {
  processLatePromotionPaymentAction,
  LatePromotionPaymentServiceError,
} from "./late-promotion-payment.service.js";

const DEFAULT_BATCH_SIZE = 20;
const MAX_BATCH_SIZE = 100;
const DEFAULT_CONCURRENCY = 2;
const MAX_CONCURRENCY = 5;
const PROVIDER_RECHECK_INTERVAL_MS = 15 * 60 * 1000;

const CANDIDATE_COLUMNS = [
  "id",
  "external_reference",
  "transaction_id",
  "amount",
  "currency",
  "payment_status",
  "provider_transaction_status",
  "provider_last_checked_at",
  "due_at",
].join(",");

const PROCESSABLE_STATUSES = new Set([
  "pending",
  "authorize",
  "capture",
  "settlement",
  "deny",
  "cancel",
  "expire",
  "failure",
]);

export class PaymentReconciliationWorkerError extends Error {
  constructor(
    message,
    {
      code = "PAYMENT_RECONCILIATION_WORKER_ERROR",
      status = 503,
      retryable = true,
      cause,
    } = {}
  ) {
    super(message, { cause });
    this.name = "PaymentReconciliationWorkerError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

function fail(message, code, status = 503, retryable = true, cause) {
  throw new PaymentReconciliationWorkerError(message, {
    code,
    status,
    retryable,
    cause,
  });
}

function assertInteger(value, fieldName, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    fail(
      `${fieldName} tidak valid`,
      "INVALID_PAYMENT_RECONCILIATION_CONFIG",
      400,
      false
    );
  }
  return value;
}

function assertServiceClient(client) {
  if (
    !client ||
    typeof client.from !== "function" ||
    typeof client.rpc !== "function"
  ) {
    fail(
      "Service-role Supabase client tidak tersedia",
      "DATABASE_CLIENT_UNAVAILABLE",
      503,
      true
    );
  }
}

function normalizeCandidate(row, now) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    fail(
      "Data invoice kandidat rekonsiliasi tidak valid",
      "INVALID_PAYMENT_RECONCILIATION_CANDIDATE",
      503,
      true
    );
  }

  for (const field of ["id", "external_reference", "currency", "payment_status", "due_at"]) {
    if (typeof row[field] !== "string" || !row[field].trim()) {
      fail(
        `Field kandidat ${field} tidak valid`,
        "INVALID_PAYMENT_RECONCILIATION_CANDIDATE",
        503,
        true
      );
    }
  }

  if (!["pending", "expired"].includes(row.payment_status)) {
    fail(
      "Kandidat rekonsiliasi bukan invoice pending atau expired",
      "INVALID_PAYMENT_RECONCILIATION_CANDIDATE",
      503,
      true
    );
  }

  if (
    row.payment_status === "expired" &&
    !["pending", "authorize", "capture"].includes(
      String(row.provider_transaction_status ?? "").toLowerCase()
    )
  ) {
    fail(
      "Invoice expired tidak memiliki status provider yang perlu direkonsiliasi",
      "INVALID_PAYMENT_RECONCILIATION_CANDIDATE",
      503,
      true
    );
  }

  const dueAt = new Date(row.due_at);
  if (Number.isNaN(dueAt.getTime()) || dueAt.getTime() > now.getTime()) {
    fail(
      "Deadline invoice kandidat belum terlewati atau tidak valid",
      "INVALID_PAYMENT_RECONCILIATION_CANDIDATE",
      503,
      true
    );
  }

  const amount = typeof row.amount === "number"
    ? row.amount
    : Number(row.amount);

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    fail(
      "Nominal invoice kandidat tidak valid",
      "INVALID_PAYMENT_RECONCILIATION_CANDIDATE",
      503,
      true
    );
  }

  const transactionId = row.transaction_id == null || row.transaction_id === ""
    ? null
    : String(row.transaction_id).trim();

  if (transactionId === "") {
    fail(
      "Transaction ID invoice kandidat tidak valid",
      "INVALID_PAYMENT_RECONCILIATION_CANDIDATE",
      503,
      true
    );
  }

  return {
    ...row,
    external_reference: row.external_reference.trim(),
    transaction_id: transactionId,
    amount,
    currency: row.currency.trim().toUpperCase(),
    due_at: dueAt.toISOString(),
  };
}

async function loadReconciliationCandidates(client, { batchSize, now }) {
  let query;
  try {
    query = client
      .from("payment_invoices")
      .select(CANDIDATE_COLUMNS)
      .eq("provider", "midtrans")
      .or(
        "payment_status.eq.pending,and(payment_status.eq.expired,provider_transaction_status.in.(pending,authorize,capture))"
      )
      .lte("due_at", now.toISOString())
      .order("provider_last_checked_at", {
        ascending: true,
        nullsFirst: true,
      })
      .order("due_at", { ascending: true })
      .order("id", { ascending: true })
      .limit(batchSize);
  } catch (cause) {
    fail(
      "Gagal menyiapkan query invoice untuk rekonsiliasi",
      "PAYMENT_RECONCILIATION_QUERY_FAILED",
      503,
      true,
      cause
    );
  }

  let response;
  try {
    response = await query;
  } catch (cause) {
    fail(
      "Gagal mengambil invoice untuk rekonsiliasi",
      "PAYMENT_RECONCILIATION_QUERY_FAILED",
      503,
      true,
      cause
    );
  }

  if (response?.error) {
    fail(
      "Database gagal mengambil invoice untuk rekonsiliasi",
      "PAYMENT_RECONCILIATION_QUERY_FAILED",
      503,
      true,
      response.error
    );
  }

  if (!Array.isArray(response?.data)) {
    fail(
      "Hasil query invoice rekonsiliasi tidak valid",
      "INVALID_PAYMENT_RECONCILIATION_QUERY_RESULT",
      503,
      true
    );
  }

  const recheckBefore = now.getTime() - PROVIDER_RECHECK_INTERVAL_MS;
  return response.data
    .filter((row) => {
      if (row?.provider_last_checked_at == null) return true;

      const checkedAt = new Date(row.provider_last_checked_at);
      if (Number.isNaN(checkedAt.getTime())) {
        fail(
          "Waktu pemeriksaan status provider pada invoice tidak valid",
          "INVALID_PAYMENT_RECONCILIATION_CANDIDATE",
          503,
          true
        );
      }

      return checkedAt.getTime() <= recheckBefore;
    })
    .slice(0, batchSize);
}

function parseRpcResult(data) {
  const result = Array.isArray(data) ? data[0] : data;
  if (
    !result ||
    typeof result !== "object" ||
    typeof result.processed !== "boolean" ||
    typeof result.duplicate !== "boolean" ||
    typeof result.stale !== "boolean" ||
    typeof result.invoiceId !== "string" ||
    typeof result.submissionId !== "string" ||
    typeof result.paymentStatus !== "string"
  ) {
    fail(
      "RPC payment notification mengembalikan hasil yang tidak valid",
      "INVALID_PAYMENT_PROCESSING_RESULT",
      503,
      true
    );
  }

  return result;
}

async function processVerifiedProviderStatus(
  serviceClient,
  verifiedStatus
) {
  let response;
  try {
    response = await serviceClient.rpc(
      "process_midtrans_payment_notification",
      {
        p_order_id: verifiedStatus.orderId,
        p_transaction_id: verifiedStatus.transactionId,
        p_transaction_status: verifiedStatus.transactionStatus,
        p_fraud_status: verifiedStatus.fraudStatus,
        p_gross_amount: verifiedStatus.grossAmount,
        p_currency: verifiedStatus.currency,
        p_paid_at: verifiedStatus.paidAt,
        p_provider_event_at: verifiedStatus.providerEventAt,
      }
    );
  } catch (cause) {
    fail(
      "Gagal menyimpan status transaksi Midtrans yang terverifikasi",
      "PAYMENT_NOTIFICATION_PROCESSING_FAILED",
      503,
      true,
      cause
    );
  }

  if (response?.error) {
    fail(
      "Database gagal menyimpan status transaksi Midtrans",
      "PAYMENT_NOTIFICATION_DATABASE_ERROR",
      503,
      true,
      response.error
    );
  }

  return parseRpcResult(response?.data);
}

async function expireVerifiedPendingInvoices(serviceClient, invoiceIds) {
  if (invoiceIds.length === 0) {
    return { scanned: 0, expired: 0, invoiceIds: [] };
  }

  let response;
  try {
    response = await serviceClient.rpc(
      "expire_due_promotion_invoices",
      { p_invoice_ids: invoiceIds }
    );
  } catch (cause) {
    fail(
      "Gagal menjalankan RPC expiry invoice",
      "PAYMENT_EXPIRY_RPC_FAILED",
      503,
      true,
      cause
    );
  }

  if (response?.error) {
    fail(
      "Database gagal menjalankan RPC expiry invoice",
      "PAYMENT_EXPIRY_RPC_FAILED",
      503,
      true,
      response.error
    );
  }

  const result = Array.isArray(response?.data)
    ? response.data[0]
    : response?.data;

  if (
    !result ||
    typeof result !== "object" ||
    Number(result.expired) < 0 ||
    !Number.isSafeInteger(Number(result.expired)) ||
    Number(result.scanned) < 0 ||
    !Number.isSafeInteger(Number(result.scanned)) ||
    !Array.isArray(result.invoiceIds) ||
    result.invoiceIds.length !== Number(result.expired)
  ) {
    fail(
      "RPC expiry invoice mengembalikan hasil yang tidak valid",
      "INVALID_PAYMENT_EXPIRY_RESULT",
      503,
      true
    );
  }

  return {
    scanned: Number(result.scanned),
    expired: Number(result.expired),
    invoiceIds: result.invoiceIds,
  };
}

function safeErrorCode(error) {
  return typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
    ? error.code
    : "PAYMENT_RECONCILIATION_FAILED";
}

function recordError(summary, candidate, error) {
  const retryable = error?.retryable !== false;
  summary.failed += 1;
  if (retryable) summary.retryableErrors += 1;

  summary.errors.push({
    orderId: typeof candidate?.external_reference === "string"
      ? candidate.external_reference
      : null,
    code: safeErrorCode(error),
    retryable,
  });
}

async function markProviderStatusChecked(serviceClient, invoiceId, checkedAt) {
  let response;
  try {
    response = await serviceClient
      .from("payment_invoices")
      .update({ provider_last_checked_at: checkedAt.toISOString() })
      .eq("id", invoiceId);
  } catch (cause) {
    fail(
      "Gagal memperbarui waktu pemeriksaan status provider",
      "PAYMENT_RECONCILIATION_CHECKPOINT_FAILED",
      503,
      true,
      cause
    );
  }

  if (response?.error) {
    fail(
      "Database gagal memperbarui waktu pemeriksaan status provider",
      "PAYMENT_RECONCILIATION_CHECKPOINT_FAILED",
      503,
      true,
      response.error
    );
  }
}

function isProviderStillPending(verifiedStatus) {
  if (["pending", "authorize"].includes(verifiedStatus.transactionStatus)) {
    return true;
  }

  return ["capture", "settlement"].includes(
    verifiedStatus.transactionStatus
  ) && verifiedStatus.fraudStatus === "challenge";
}

async function processCandidate(
  rawCandidate,
  summary,
  expireIds,
  {
    env,
    now,
    serviceClient,
    getTransactionStatusImpl,
    verifyStatusImpl,
    processLatePaymentActionImpl,
  }
) {
  let candidate;

  try {
    candidate = normalizeCandidate(rawCandidate, now);

    const lookupIdentifier = candidate.transaction_id ?? candidate.external_reference;
    let providerResponse;
    try {
      providerResponse = await getTransactionStatusImpl(
        lookupIdentifier,
        { env }
      );
    } catch (error) {
      // A 404 confirms that a transaction resource was not found only when
      // the lookup used a stored Midtrans transaction_id. A fallback lookup
      // by order_id is not conclusive for every supported payment method.
      if (error?.code === "MIDTRANS_TRANSACTION_NOT_FOUND") {
        await markProviderStatusChecked(
          serviceClient,
          candidate.id,
          now
        );
        summary.notFound += 1;

        if (candidate.transaction_id) {
          if (candidate.payment_status === "pending") {
            expireIds.push(candidate.id);
          }
        } else {
          // Midtrans documents that order_id lookup is not supported for
          // BI-SNAP and DANA. A 404 without a stored transaction_id is not
          // sufficient evidence that no payment exists.
          summary.unresolvedWithoutTransactionId += 1;
          summary.unresolvedInvoices.push(candidate.external_reference);
        }
        return;
      }
      throw error;
    }

    const verifiedStatus = verifyStatusImpl(
      providerResponse,
      candidate,
      { env }
    );

    if (!PROCESSABLE_STATUSES.has(verifiedStatus.transactionStatus)) {
      fail(
        "Status provider tidak dapat diproses oleh payment notification RPC",
        "UNSUPPORTED_RECONCILIATION_STATUS",
        503,
        true
      );
    }

    summary.verified += 1;

    const result = await processVerifiedProviderStatus(
      serviceClient,
      verifiedStatus
    );

    await markProviderStatusChecked(
      serviceClient,
      candidate.id,
      now
    );

    if (result.stale === true) {
      summary.skipped += 1;
      return;
    }

    if (result.paymentStatus === "paid") {
      await processLatePaymentActionImpl(
        {
          orderId: verifiedStatus.orderId,
          transactionId: verifiedStatus.transactionId,
          paymentType: verifiedStatus.paymentType,
          verifiedStatus,
        },
        { env, serviceClient }
      );
      summary.paid += 1;
      return;
    }

    if (isProviderStillPending(verifiedStatus)) {
      // Expired local invoices are deliberately rechecked. If the provider
      // later confirms an on-time payment, the webhook RPC can move the
      // invoice back to paid and the database trigger restores the submission.
      if (result.paymentStatus === "pending") {
        expireIds.push(candidate.id);
      }
      if (candidate.payment_status === "expired") {
        summary.expiredStillPending += 1;
      } else {
        summary.providerPending += 1;
      }
      return;
    }

    if (verifiedStatus.transactionStatus === "expire") {
      summary.providerExpired += 1;
      return;
    }

    if (["failed", "cancelled"].includes(result.paymentStatus)) {
      summary.providerTerminal += 1;
      return;
    }

    summary.skipped += 1;
  } catch (error) {
    if (
      error instanceof MidtransStatusClientError ||
      error instanceof MidtransWebhookServiceError ||
      error instanceof LatePromotionPaymentServiceError ||
      error instanceof PaymentReconciliationWorkerError
    ) {
      recordError(summary, candidate ?? rawCandidate, error);
      return;
    }

    recordError(summary, candidate ?? rawCandidate, error);
  }
}

/**
 * Reconciles overdue pending invoices against Midtrans before expiring them.
 * A verified payment is persisted through the same atomic RPC as webhooks.
 * Only verified-pending or transaction-ID-confirmed not-found invoices are
 * passed to the targeted expiry RPC. Expired invoices with a provider state
 * that can still become paid are also rechecked to recover delayed webhooks.
 */
export async function processOverduePromotionPayments({
  env = process.env,
  serviceClient = null,
  createServiceClientImpl = createServiceClient,
  getTransactionStatusImpl = getMidtransTransactionStatus,
  verifyStatusImpl = verifyMidtransStatusForInvoice,
  processLatePaymentActionImpl = processLatePromotionPaymentAction,
  batchSize = DEFAULT_BATCH_SIZE,
  concurrency = DEFAULT_CONCURRENCY,
  now = new Date(),
} = {}) {
  assertInteger(batchSize, "Batch size", 1, MAX_BATCH_SIZE);
  assertInteger(concurrency, "Concurrency", 1, MAX_CONCURRENCY);

  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    fail(
      "Waktu rekonsiliasi tidak valid",
      "INVALID_PAYMENT_RECONCILIATION_CONFIG",
      400,
      false
    );
  }

  let trustedClient = serviceClient;
  if (!trustedClient) {
    try {
      trustedClient = createServiceClientImpl();
    } catch (cause) {
      fail(
        "Service-role Supabase client tidak dapat dibuat",
        "DATABASE_CLIENT_UNAVAILABLE",
        503,
        true,
        cause
      );
    }
  }

  assertServiceClient(trustedClient);

  if (typeof getTransactionStatusImpl !== "function") {
    fail(
      "Midtrans Status Client tidak tersedia",
      "MIDTRANS_STATUS_CLIENT_UNAVAILABLE",
      500,
      false
    );
  }
  if (typeof verifyStatusImpl !== "function") {
    fail(
      "Midtrans Status Verifier tidak tersedia",
      "MIDTRANS_STATUS_VERIFIER_UNAVAILABLE",
      500,
      false
    );
  }
  if (typeof processLatePaymentActionImpl !== "function") {
    fail(
      "Late payment action service tidak tersedia",
      "LATE_PAYMENT_PROCESSOR_UNAVAILABLE",
      500,
      false
    );
  }

  const candidates = await loadReconciliationCandidates(trustedClient, {
    batchSize,
    now,
  });

  const summary = {
    scanned: candidates.length,
    verified: 0,
    paid: 0,
    providerPending: 0,
    providerExpired: 0,
    providerTerminal: 0,
    notFound: 0,
    unresolvedWithoutTransactionId: 0,
    unresolvedInvoices: [],
    expiredStillPending: 0,
    expired: 0,
    skipped: 0,
    failed: 0,
    retryableErrors: 0,
    errors: [],
  };

  if (candidates.length === 0) return summary;

  const expireIds = [];
  let cursor = 0;
  const workerCount = Math.min(concurrency, candidates.length);

  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= candidates.length) return;

      await processCandidate(
        candidates[index],
        summary,
        expireIds,
        {
          env,
          now,
          serviceClient: trustedClient,
          getTransactionStatusImpl,
          verifyStatusImpl,
          processLatePaymentActionImpl,
        }
      );
    }
  });

  await Promise.all(workers);

  const uniqueExpireIds = [...new Set(expireIds)];
  if (uniqueExpireIds.length > 0) {
    const expiry = await expireVerifiedPendingInvoices(
      trustedClient,
      uniqueExpireIds
    );
    summary.expired = expiry.expired;
  }

  return summary;
}

export const paymentReconciliationWorkerConfig = Object.freeze({
  defaultBatchSize: DEFAULT_BATCH_SIZE,
  maxBatchSize: MAX_BATCH_SIZE,
  defaultConcurrency: DEFAULT_CONCURRENCY,
  maxConcurrency: MAX_CONCURRENCY,
  providerRecheckIntervalMs: PROVIDER_RECHECK_INTERVAL_MS,
});
