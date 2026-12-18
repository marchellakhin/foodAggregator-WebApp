import { createServiceClient } from "../../supabase/service.js";

import {
  getMidtransTransactionStatus,
} from "./midtrans-status-client.js";
import {
  processLatePromotionPaymentAction,
} from "./late-promotion-payment.service.js";
import {
  verifyMidtransStatusForInvoice,
} from "./midtrans-webhook.service.js";

const DEFAULT_BATCH_SIZE = 10;
const MAX_BATCH_SIZE = 50;
const DEFAULT_CONCURRENCY = 2;
const MAX_CONCURRENCY = 5;
const RECOVERABLE_ACTIONS = ["cancel", "refund"];
const RECOVERABLE_STATUSES = [
  "pending",
  "processing",
  "submitted",
  "unknown",
];

const CANDIDATE_COLUMNS = [
  "external_reference",
  "transaction_id",
  "amount",
  "currency",
  "payment_status",
  "late_payment_action",
  "late_payment_action_status",
  "late_payment_action_requested_at",
  "late_payment_action_lease_expires_at",
].join(",");

export class LatePromotionPaymentRecoveryWorkerError extends Error {
  constructor(message, {
    code = "LATE_PAYMENT_RECOVERY_WORKER_ERROR",
    status = 503,
    retryable = true,
    cause,
  } = {}) {
    super(message, { cause });
    this.name = "LatePromotionPaymentRecoveryWorkerError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

function fail(message, code, status = 503, retryable = true, cause) {
  throw new LatePromotionPaymentRecoveryWorkerError(message, {
    code,
    status,
    retryable,
    cause,
  });
}

function assertInteger(value, field, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    fail(
      `${field} tidak valid`,
      "INVALID_LATE_PAYMENT_RECOVERY_CONFIG",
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

function normalizeCandidate(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    fail(
      "Data kandidat late payment recovery tidak valid",
      "INVALID_LATE_PAYMENT_RECOVERY_CANDIDATE",
      503,
      true
    );
  }

  const required = [
    "external_reference",
    "transaction_id",
    "currency",
    "payment_status",
    "late_payment_action",
    "late_payment_action_status",
  ];

  for (const field of required) {
    if (typeof row[field] !== "string" || !row[field].trim()) {
      fail(
        `Field kandidat ${field} tidak valid`,
        "INVALID_LATE_PAYMENT_RECOVERY_CANDIDATE",
        503,
        true
      );
    }
  }

  if (!["paid", "cancelled"].includes(row.payment_status)) {
    fail(
      "Payment status kandidat tidak dapat dipulihkan",
      "INVALID_LATE_PAYMENT_RECOVERY_CANDIDATE",
      503,
      true
    );
  }

  if (
    row.payment_status === "cancelled" &&
    row.late_payment_action !== "cancel"
  ) {
    fail(
      "Invoice cancelled tidak cocok dengan late payment action",
      "INVALID_LATE_PAYMENT_RECOVERY_CANDIDATE",
      503,
      true
    );
  }

  if (!RECOVERABLE_ACTIONS.includes(row.late_payment_action)) {
    fail(
      "Jenis action kandidat tidak didukung",
      "INVALID_LATE_PAYMENT_RECOVERY_CANDIDATE",
      503,
      true
    );
  }

  if (!RECOVERABLE_STATUSES.includes(row.late_payment_action_status)) {
    fail(
      "Status kandidat tidak termasuk action yang dapat dipulihkan",
      "INVALID_LATE_PAYMENT_RECOVERY_CANDIDATE",
      503,
      true
    );
  }

  if (
    row.late_payment_action_status === "pending" &&
    row.payment_status !== "paid"
  ) {
    fail(
      "Pending action hanya dapat dipulihkan untuk invoice paid",
      "INVALID_LATE_PAYMENT_RECOVERY_CANDIDATE",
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
      "INVALID_LATE_PAYMENT_RECOVERY_CANDIDATE",
      503,
      true
    );
  }

  return {
    ...row,
    external_reference: row.external_reference.trim(),
    transaction_id: row.transaction_id.trim(),
    amount,
    currency: row.currency.trim().toUpperCase(),
  };
}

async function loadRecoveryCandidates(client, { batchSize, now }) {
  let query;

  try {
    query = client
      .from("payment_invoices")
      .select(CANDIDATE_COLUMNS)
      .eq("provider", "midtrans")
      .in("payment_status", ["paid", "cancelled"])
      .in("late_payment_action", RECOVERABLE_ACTIONS)
      .in("late_payment_action_status", RECOVERABLE_STATUSES)
      .not("transaction_id", "is", null)
      // Pending hanya dipilih untuk invoice yang masih paid.
      // Invoice cancelled dengan pending tidak termasuk jalur completion.
      .or("payment_status.eq.paid,late_payment_action_status.neq.pending")
      // Kandidat dengan lease aktif tetap dibiarkan diproses worker pemiliknya.
      .or(
        `late_payment_action_lease_expires_at.is.null,late_payment_action_lease_expires_at.lte.${now}`
      )
      .order("late_payment_action_requested_at", {
        ascending: true,
        nullsFirst: true,
      })
      .limit(batchSize);
  } catch (cause) {
    fail(
      "Gagal menyiapkan query kandidat late payment recovery",
      "LATE_PAYMENT_RECOVERY_QUERY_FAILED",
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
      "Gagal mengambil kandidat late payment recovery",
      "LATE_PAYMENT_RECOVERY_QUERY_FAILED",
      503,
      true,
      cause
    );
  }

  if (response?.error) {
    fail(
      "Database gagal mengambil kandidat late payment recovery",
      "LATE_PAYMENT_RECOVERY_QUERY_FAILED",
      503,
      true,
      response.error
    );
  }

  if (!Array.isArray(response?.data)) {
    fail(
      "Hasil query kandidat late payment recovery tidak valid",
      "INVALID_LATE_PAYMENT_RECOVERY_QUERY_RESULT",
      503,
      true
    );
  }

  return response.data;
}

function createSummary(scanned = 0) {
  return {
    scanned,
    completed: 0,
    providerRequestsSubmitted: 0,
    awaitingBankConfirmation: 0,
    manualReviewRequired: 0,
    leaseBusy: 0,
    failed: 0,
    retryableErrors: 0,
    errors: [],
  };
}

function safeErrorCode(error) {
  return typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)
    ? error.code
    : "LATE_PAYMENT_RECOVERY_FAILED";
}

function recordError(summary, candidate, error) {
  const code = safeErrorCode(error);
  const retryable = error?.retryable !== false;

  summary.failed += 1;

  if (retryable) {
    summary.retryableErrors += 1;
  }

  summary.errors.push({
    orderId: typeof candidate?.external_reference === "string"
      ? candidate.external_reference
      : null,
    code,
    retryable,
  });
}

async function completeAlreadyCancelledInvoice(
  serviceClient,
  candidate,
  verifiedStatus
) {
  if (verifiedStatus.transactionStatus !== "cancel") {
    fail(
      "Invoice berstatus cancelled tetapi Get Status API tidak mengonfirmasi cancel",
      "CANCELLED_INVOICE_PROVIDER_STATUS_MISMATCH",
      503,
      true
    );
  }

  let response;

  try {
    response = await serviceClient.rpc(
      "complete_late_promotion_payment_action",
      {
        p_order_id: candidate.external_reference,
        p_transaction_id: candidate.transaction_id,
        p_action_status: "succeeded",
        p_refund_reference: null,
        p_refunded_at: null,
        p_failure_reason: null,
        p_lease_token: null,
      }
    );
  } catch (cause) {
    fail(
      "Gagal menyelesaikan late cancel yang sudah terkonfirmasi",
      "LATE_PAYMENT_CANCEL_COMPLETION_FAILED",
      503,
      true,
      cause
    );
  }

  if (response?.error) {
    fail(
      "Database gagal menyelesaikan late cancel yang sudah terkonfirmasi",
      "LATE_PAYMENT_CANCEL_COMPLETION_FAILED",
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
    result.actionStatus !== "succeeded"
  ) {
    fail(
      "RPC penyelesaian late cancel mengembalikan hasil tidak valid",
      "INVALID_LATE_PAYMENT_CANCEL_COMPLETION_RESULT",
      503,
      true
    );
  }

  return {
    action: "cancel",
    actionStatus: "succeeded",
    cancelConfirmed: true,
    duplicate: result.duplicate === true,
    completion: result,
  };
}

function recordOutcome(summary, result, candidate) {
  const status = result?.actionStatus;

  if (status === "succeeded") {
    summary.completed += 1;
    return;
  }

  if (status === "manual_required" || result?.action === "manual_refund") {
    summary.manualReviewRequired += 1;
    return;
  }

  if (status === "failed") {
    summary.failed += 1;
    summary.errors.push({
      orderId: candidate.external_reference,
      code: result.failureReason || "LATE_PAYMENT_ACTION_FAILED",
      retryable: false,
    });
    return;
  }

  if (result?.awaitingBankConfirmation === true) {
    summary.awaitingBankConfirmation += 1;
    return;
  }

  if (result?.providerRequestSubmitted === true) {
    summary.providerRequestsSubmitted += 1;
    return;
  }

  if (
    result?.claimDuplicate === true ||
    result?.reconciliationRequired === true
  ) {
    summary.leaseBusy += 1;
    return;
  }

  summary.leaseBusy += 1;
}

async function processCandidate(
  rawCandidate,
  summary,
  {
    env,
    serviceClient,
    getTransactionStatusImpl,
    verifyStatusImpl,
    processLatePaymentActionImpl,
  }
) {
  let candidate;

  try {
    candidate = normalizeCandidate(rawCandidate);

    const providerResponse = await getTransactionStatusImpl(
      candidate.transaction_id,
      { env }
    );

    const verifiedStatus = verifyStatusImpl(
      providerResponse,
      candidate,
      { env }
    );

    const result = candidate.payment_status === "cancelled"
      ? await completeAlreadyCancelledInvoice(
          serviceClient,
          candidate,
          verifiedStatus
        )
      : await processLatePaymentActionImpl(
          {
            orderId: candidate.external_reference,
            transactionId: candidate.transaction_id,
            paymentType: verifiedStatus.paymentType,
            verifiedStatus,
          },
          {
            env,
            serviceClient,
          }
        );

    recordOutcome(summary, result, candidate);
  } catch (error) {
    if (
      error?.code === "LATE_PAYMENT_RECOVERY_LEASE_BUSY" ||
      error?.code === "LATE_PAYMENT_ACTION_LEASE_BUSY"
    ) {
      summary.leaseBusy += 1;
      return;
    }

    recordError(summary, candidate ?? rawCandidate, error);
  }
}

/**
 * Processes a bounded batch of stale late-payment actions.
 *
 * Each candidate is re-verified through Get Status API before its
 * corresponding action or recovery lease is claimed by the payment service.
 */
export async function processLatePromotionPaymentRecoveries({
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
      "Waktu batch recovery tidak valid",
      "INVALID_LATE_PAYMENT_RECOVERY_CONFIG",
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

  const candidates = await loadRecoveryCandidates(trustedClient, {
    batchSize,
    now: now.toISOString(),
  });

  const summary = createSummary(candidates.length);

  if (candidates.length === 0) {
    return summary;
  }

  let cursor = 0;

  const workerCount = Math.min(concurrency, candidates.length);

  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = cursor;
      cursor += 1;

      if (index >= candidates.length) {
        return;
      }

      await processCandidate(candidates[index], summary, {
        env,
        serviceClient: trustedClient,
        getTransactionStatusImpl,
        verifyStatusImpl,
        processLatePaymentActionImpl,
      });
    }
  });

  await Promise.all(workers);

  return summary;
}

export const latePromotionPaymentRecoveryConfig = Object.freeze({
  defaultBatchSize: DEFAULT_BATCH_SIZE,
  maxBatchSize: MAX_BATCH_SIZE,
  defaultConcurrency: DEFAULT_CONCURRENCY,
  maxConcurrency: MAX_CONCURRENCY,
});
