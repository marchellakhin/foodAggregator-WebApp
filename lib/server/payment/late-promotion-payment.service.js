import { getMidtransTransactionStatus } from "./midtrans-status-client.js";

import {
  cancelMidtransTransaction,
  requestMidtransRefund,
  MidtransTransactionActionError,
} from "./midtrans-transaction-action-client.js";

const REFUND_REASON =
  "Promotion payment completed after promotion start time.";

async function createServiceClientOnDemand() {
  const { createServiceClient } = await import("../../supabase/service.js");
  return createServiceClient();
}
const RECOVERABLE_STATUSES = new Set([
  "processing",
  "submitted",
  "unknown",
]);
const ALLOWED_ACTIONS = new Set([
  "none",
  "cancel",
  "refund",
  "manual_refund",
]);
const ALLOWED_ACTION_STATUSES = new Set([
  "not_required",
  "pending",
  "processing",
  "submitted",
  "unknown",
  "succeeded",
  "failed",
  "manual_required",
]);
const MAX_REFUND_RETRY_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export class LatePromotionPaymentServiceError extends Error {
  constructor(
    message,
    {
      code = "LATE_PROMOTION_PAYMENT_ERROR",
      status = 503,
      retryable = false,
      cause,
    } = {}
  ) {
    super(message, { cause });
    this.name = "LatePromotionPaymentServiceError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

function fail(message, code, status = 503, retryable = false, cause) {
  throw new LatePromotionPaymentServiceError(message, {
    code,
    status,
    retryable,
    cause,
  });
}

function requiredString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    fail(`Field ${fieldName} tidak valid`, "INVALID_LATE_PAYMENT_INPUT", 400);
  }
  return value.trim();
}

function assertServiceClient(client) {
  if (!client || typeof client.rpc !== "function") {
    fail("Service-role Supabase client tidak tersedia", "DATABASE_CLIENT_UNAVAILABLE", 503, true);
  }
}

function unwrapRpcResult(data, functionName) {
  const result = Array.isArray(data) ? data[0] : data;
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    fail(
      `RPC ${functionName} mengembalikan hasil yang tidak valid`,
      "INVALID_LATE_PAYMENT_RPC_RESULT",
      503,
      true
    );
  }
  return result;
}

async function callRpc(client, functionName, arguments_) {
  let response;
  try {
    response = await client.rpc(functionName, arguments_);
  } catch (cause) {
    fail(
      `Gagal menjalankan RPC ${functionName}`,
      "LATE_PAYMENT_DATABASE_ERROR",
      503,
      true,
      cause
    );
  }
  if (response?.error) {
    fail(
      `Database gagal menjalankan RPC ${functionName}`,
      "LATE_PAYMENT_DATABASE_ERROR",
      503,
      true,
      response.error
    );
  }
  return unwrapRpcResult(response?.data, functionName);
}

function validatePreparedAction(result) {
  if (
    typeof result.action !== "string" ||
    !ALLOWED_ACTIONS.has(result.action) ||
    typeof result.actionStatus !== "string" ||
    !ALLOWED_ACTION_STATUSES.has(result.actionStatus)
  ) {
    fail(
      "Hasil persiapan late payment tidak valid",
      "INVALID_LATE_PAYMENT_ACTION",
      503,
      true
    );
  }

  if (
    result.action === "refund" &&
    (typeof result.refundKey !== "string" || !result.refundKey.trim())
  ) {
    fail(
      "Refund key tidak tersedia",
      "LATE_PAYMENT_REFUND_KEY_MISSING",
      503,
      true
    );
  }

  if (
    ["cancel", "refund"].includes(result.action) &&
    (typeof result.actionReference !== "string" || !result.actionReference.trim())
  ) {
    fail(
      "Action reference tidak tersedia",
      "LATE_PAYMENT_ACTION_REFERENCE_MISSING",
      503,
      true
    );
  }

  return result;
}

function validateProviderSnapshot(snapshot, orderId, transactionId) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    fail(
      "Snapshot status Midtrans yang sudah diverifikasi tidak tersedia",
      "VERIFIED_PROVIDER_STATUS_REQUIRED",
      503,
      true
    );
  }

  if (
    snapshot.orderId !== orderId ||
    snapshot.transactionId !== transactionId ||
    typeof snapshot.transactionStatus !== "string" ||
    !Number.isSafeInteger(snapshot.amount) ||
    snapshot.amount <= 0
  ) {
    fail(
      "Identitas atau nominal snapshot Midtrans tidak valid",
      "INVALID_VERIFIED_PROVIDER_STATUS",
      503,
      true
    );
  }

  return {
    ...snapshot,
    transactionStatus: snapshot.transactionStatus.toLowerCase(),
    fraudStatus: snapshot.fraudStatus ?? null,
  };
}

function validateClaimResult(result, prepared, transactionId, recovery = false) {
  if (
    typeof result.claimed !== "boolean" ||
    typeof result.duplicate !== "boolean" ||
    result.transactionId !== transactionId ||
    result.action !== prepared.action ||
    typeof result.actionStatus !== "string"
  ) {
    fail(
      "Hasil RPC claim tidak valid",
      "INVALID_LATE_PAYMENT_CLAIM_RESULT",
      503,
      true
    );
  }

  if (!result.claimed) {
    if (result.duplicate !== true) {
      fail(
        "Hasil claim yang tidak berhasil tidak konsisten",
        "INVALID_LATE_PAYMENT_CLAIM_RESULT",
        503,
        true
      );
    }
    return result;
  }

  if (
    result.duplicate !== false ||
    result.actionStatus !== "processing" ||
    typeof result.leaseToken !== "string" ||
    !result.leaseToken.trim() ||
    result.actionReference !== prepared.actionReference
  ) {
    fail(
      "Lease claim tidak memiliki token atau referensi yang valid",
      "INVALID_LATE_PAYMENT_CLAIM_RESULT",
      503,
      true
    );
  }

  if (
    prepared.action === "refund" &&
    (typeof result.refundKey !== "string" || result.refundKey !== prepared.refundKey)
  ) {
    fail(
      "Refund key RPC claim tidak cocok",
      "LATE_PAYMENT_CLAIM_REFUND_KEY_MISMATCH",
      503,
      true
    );
  }

  if (recovery && result.recovery !== true) {
    fail(
      "RPC recovery tidak mengonfirmasi bahwa claim adalah recovery",
      "INVALID_LATE_PAYMENT_RECOVERY_RESULT",
      503,
      true
    );
  }

  return result;
}

function getSafeFailureReason(error) {
  if (
    error instanceof MidtransTransactionActionError &&
    typeof error.code === "string" &&
    /^[A-Z0-9_]+$/.test(error.code)
  ) {
    return error.code;
  }
  if (typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code)) {
    return error.code;
  }
  return "MIDTRANS_ACTION_FAILED";
}

async function recordActionResult(
  client,
  {
    orderId,
    transactionId,
    actionStatus,
    leaseToken,
    failureReason = null,
    refundReference = null,
    refundedAt = null,
  }
) {
  return callRpc(client, "complete_late_promotion_payment_action", {
    p_order_id: orderId,
    p_transaction_id: transactionId,
    p_action_status: actionStatus,
    p_refund_reference: refundReference,
    p_refunded_at: refundedAt,
    p_failure_reason: failureReason,
    p_lease_token: leaseToken ?? null,
  });
}

function parseMidtransTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const normalized = value.trim();
  const local = normalized.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?$/
  );
  const parsed = local
    ? new Date(`${local[1]}T${local[2]}${local[3] ? `.${local[3]}` : ""}+07:00`)
    : new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function parseIdrAmount(value) {
  if (typeof value !== "string") return null;
  const match = value.match(/^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const minor = BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  if (minor <= 0n || minor % 100n !== 0n || minor / 100n > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  return Number(minor / 100n);
}

function findRefund(refunds, refundKey) {
  if (!Array.isArray(refunds)) {
    return { found: false, invalid: true };
  }
  const matches = refunds.filter(
    (item) => item && typeof item === "object" && item.refund_key === refundKey
  );
  if (matches.length > 1) return { found: false, duplicate: true };
  if (matches.length === 0) return { found: false };
  return { found: true, refund: matches[0] };
}

async function markManualRequired(client, identity, reason, leaseToken) {
  return recordActionResult(client, {
    ...identity,
    actionStatus: "manual_required",
    leaseToken,
    failureReason: reason,
  });
}

async function markSubmitted(client, identity, leaseToken) {
  return recordActionResult(client, {
    ...identity,
    actionStatus: "submitted",
    leaseToken,
  });
}

async function markUnknown(client, identity, leaseToken, error) {
  const failureReason = getSafeFailureReason(error);
  await recordActionResult(client, {
    ...identity,
    actionStatus: "unknown",
    leaseToken,
    failureReason,
  });
  fail(
    "Hasil permintaan Cancel/Refund Midtrans belum dapat dipastikan",
    "LATE_PAYMENT_ACTION_OUTCOME_UNKNOWN",
    503,
    true,
    error
  );
}

function isRefundRetryWindowOpen(claim) {
  const firstAttemptedAt = parseMidtransTimestamp(claim.firstAttemptedAt);
  if (!firstAttemptedAt) return false;
  return Date.now() - new Date(firstAttemptedAt).getTime() < MAX_REFUND_RETRY_AGE_MS;
}

async function reconcileOrRetryRefund(
  client,
  claim,
  identity,
  snapshot,
  {
    env,
    requestRefundImpl,
  }
) {
  const refundKey = claim.refundKey;
  if (typeof refundKey !== "string" || refundKey !== claim.actionReference) {
    return markManualRequired(
      client,
      identity,
      "LATE_REFUND_KEY_REFERENCE_MISMATCH",
      claim.leaseToken
    );
  }

  if (snapshot.transactionStatus === "partial_refund") {
    return markManualRequired(
      client,
      identity,
      "MIDTRANS_PARTIAL_REFUND_REQUIRES_MANUAL_REVIEW",
      claim.leaseToken
    );
  }

  if (snapshot.transactionStatus === "refund") {
    const match = findRefund(snapshot.refunds, refundKey);
    if (match.invalid) {
      return markManualRequired(
        client,
        identity,
        "MIDTRANS_REFUND_DETAILS_UNAVAILABLE",
        claim.leaseToken
        );
    }
    if (match.duplicate) {
      return markManualRequired(
        client,
        identity,
        "MIDTRANS_DUPLICATE_REFUND_DETAILS",
        claim.leaseToken
        );
    }
    if (!match.found) {
      return markManualRequired(
        client,
        identity,
        "MIDTRANS_REFUND_STATUS_WITHOUT_MATCHING_REFUND_KEY",
        claim.leaseToken
        );
    }

    const refundAmount = parseIdrAmount(match.refund.refund_amount);
    if (refundAmount !== snapshot.amount) {
      return markManualRequired(
        client,
        identity,
        "REFUND_AMOUNT_DOES_NOT_MATCH_FULL_INVOICE_AMOUNT",
        claim.leaseToken
        );
    }

    if (!match.refund.bank_confirmed_at) {
      const completion = await markSubmitted(
        client,
        identity,
        claim.leaseToken
      );
      return {
        action: "refund",
        actionStatus: completion.actionStatus ?? "submitted",
        awaitingBankConfirmation: true,
        reconciliationRequired: true,
        refundKey,
        completion,
      };
    }

    const refundedAt = parseMidtransTimestamp(match.refund.bank_confirmed_at);
    if (!refundedAt) {
      return markManualRequired(
        client,
        identity,
        "INVALID_MIDTRANS_REFUND_CONFIRMATION_TIMESTAMP",
        claim.leaseToken
        );
    }

    const completion = await recordActionResult(client, {
      ...identity,
      actionStatus: "succeeded",
      refundReference: refundKey,
      refundedAt,
    });
    return {
      action: "refund",
      actionStatus: completion.actionStatus ?? "succeeded",
      refundConfirmed: true,
      refundKey,
      refundedAt,
      completion,
    };
  }

  if (snapshot.transactionStatus !== "settlement") {
    return markManualRequired(
      client,
      identity,
      "MIDTRANS_TRANSACTION_NOT_SETTLED_DURING_REFUND_RECOVERY",
      claim.leaseToken
    );
  }

  if (!isRefundRetryWindowOpen(claim)) {
    return markManualRequired(
      client,
      identity,
      "MIDTRANS_REFUND_RETRY_WINDOW_EXPIRED",
      claim.leaseToken
    );
  }

  if (typeof requestRefundImpl !== "function") {
    return markManualRequired(
      client,
      identity,
      "MIDTRANS_REFUND_CLIENT_UNAVAILABLE",
      claim.leaseToken
    );
  }

  try {
    await requestRefundImpl(
      identity.transactionId,
      {
        refundKey,
        reason: REFUND_REASON,
      },
      { env }
    );
  } catch (error) {
    if (error?.outcomeUnknown === true) {
      await markUnknown(client, identity, claim.leaseToken, error);
    }

    const failureReason = getSafeFailureReason(error);
    const completion = await recordActionResult(client, {
      ...identity,
      actionStatus: "failed",
      leaseToken: claim.leaseToken,
      failureReason,
    });
    return {
      action: "refund",
      actionStatus: completion.actionStatus ?? "failed",
      failureReason,
      providerRequestSubmitted: false,
      completion,
    };
  }

  const completion = await markSubmitted(
    client,
    identity,
    claim.leaseToken
  );
  return {
    action: "refund",
    actionStatus: completion.actionStatus ?? "submitted",
    providerRequestSubmitted: true,
    retry: true,
    reconciliationRequired: true,
    refundKey,
    completion,
  };
}

async function reconcileOrRetryCancel(
  client,
  claim,
  identity,
  snapshot,
  {
    env,
    cancelTransactionImpl,
  }
) {
  if (snapshot.transactionStatus === "cancel") {
    const paymentUpdate = await callRpc(
      client,
      "process_midtrans_payment_notification",
      {
        p_order_id: snapshot.orderId,
        p_transaction_id: snapshot.transactionId,
        p_transaction_status: "cancel",
        p_fraud_status: snapshot.fraudStatus,
        p_gross_amount: snapshot.grossAmount,
        p_currency: snapshot.currency,
        p_paid_at: null,
        p_provider_event_at: snapshot.providerEventAt ?? null,
      }
    );

    if (
      paymentUpdate.paymentStatus !== "cancelled" ||
      paymentUpdate.providerTransactionStatus !== "cancel"
    ) {
      return markManualRequired(
        client,
        identity,
        "MIDTRANS_CANCEL_STATUS_COULD_NOT_BE_SYNCHRONIZED",
        claim.leaseToken
      );
    }

    const completion = await recordActionResult(client, {
      ...identity,
      actionStatus: "succeeded",
    });

    return {
      action: "cancel",
      actionStatus: completion.actionStatus ?? "succeeded",
      cancelConfirmed: true,
      duplicate: completion.duplicate === true,
      completion,
    };
  }

  if (snapshot.transactionStatus === "settlement") {
    return markManualRequired(
      client,
      identity,
      "CANCEL_NO_LONGER_ELIGIBLE_AFTER_SETTLEMENT",
      claim.leaseToken
    );
  }

  if (
    snapshot.transactionStatus !== "capture" ||
    snapshot.paymentType !== "credit_card" ||
    (snapshot.fraudStatus !== null && snapshot.fraudStatus !== "accept")
  ) {
    return markManualRequired(
      client,
      identity,
      "MIDTRANS_TRANSACTION_NOT_ELIGIBLE_FOR_CANCEL_RECOVERY",
      claim.leaseToken
    );
  }

  if (typeof cancelTransactionImpl !== "function") {
    return markManualRequired(
      client,
      identity,
      "MIDTRANS_CANCEL_CLIENT_UNAVAILABLE",
      claim.leaseToken
    );
  }

  try {
    await cancelTransactionImpl(identity.transactionId, { env });
  } catch (error) {
    if (error?.outcomeUnknown === true) {
      await markUnknown(client, identity, claim.leaseToken, error);
    }
    const failureReason = getSafeFailureReason(error);
    const completion = await recordActionResult(client, {
      ...identity,
      actionStatus: "failed",
      leaseToken: claim.leaseToken,
      failureReason,
    });
    return {
      action: "cancel",
      actionStatus: completion.actionStatus ?? "failed",
      failureReason,
      providerRequestSubmitted: false,
      completion,
    };
  }

  const completion = await markSubmitted(
    client,
    identity,
    claim.leaseToken
  );
  return {
    action: "cancel",
    actionStatus: completion.actionStatus ?? "submitted",
    providerRequestSubmitted: true,
    retry: true,
    reconciliationRequired: true,
    completion,
  };
}

async function submitInitialAction(
  client,
  claim,
  identity,
  snapshot,
  {
    env,
    requestRefundImpl,
    cancelTransactionImpl,
  }
) {
  if (claim.action === "refund") {
    if (snapshot.transactionStatus !== "settlement") {
      return markManualRequired(
        client,
        identity,
        "MIDTRANS_TRANSACTION_NOT_SETTLED_FOR_REFUND",
        claim.leaseToken
        );
    }
    if (typeof requestRefundImpl !== "function") {
      return markManualRequired(
        client,
        identity,
        "MIDTRANS_REFUND_CLIENT_UNAVAILABLE",
        claim.leaseToken
        );
    }
    try {
      await requestRefundImpl(
        identity.transactionId,
        {
          refundKey: claim.refundKey,
          reason: REFUND_REASON,
        },
        { env }
      );
    } catch (error) {
      if (error?.outcomeUnknown === true) {
        await markUnknown(client, identity, claim.leaseToken, error);
      }
      const failureReason = getSafeFailureReason(error);
      const completion = await recordActionResult(client, {
        ...identity,
        actionStatus: "failed",
        leaseToken: claim.leaseToken,
        failureReason,
      });
      return {
        action: "refund",
        actionStatus: completion.actionStatus ?? "failed",
        failureReason,
        providerRequestSubmitted: false,
        completion,
      };
    }
  } else if (claim.action === "cancel") {
    if (
      snapshot.transactionStatus !== "capture" ||
      snapshot.paymentType !== "credit_card" ||
      (snapshot.fraudStatus !== null && snapshot.fraudStatus !== "accept")
    ) {
      return markManualRequired(
        client,
        identity,
        "MIDTRANS_TRANSACTION_NOT_ELIGIBLE_FOR_CANCEL",
        claim.leaseToken
        );
    }
    if (typeof cancelTransactionImpl !== "function") {
      return markManualRequired(
        client,
        identity,
        "MIDTRANS_CANCEL_CLIENT_UNAVAILABLE",
        claim.leaseToken
        );
    }
    try {
      await cancelTransactionImpl(identity.transactionId, { env });
    } catch (error) {
      if (error?.outcomeUnknown === true) {
        await markUnknown(client, identity, claim.leaseToken, error);
      }
      const failureReason = getSafeFailureReason(error);
      const completion = await recordActionResult(client, {
        ...identity,
        actionStatus: "failed",
        leaseToken: claim.leaseToken,
        failureReason,
      });
      return {
        action: "cancel",
        actionStatus: completion.actionStatus ?? "failed",
        failureReason,
        providerRequestSubmitted: false,
        completion,
      };
    }
  } else {
    return markManualRequired(
      client,
      identity,
      "UNSUPPORTED_LATE_PAYMENT_ACTION",
      claim.leaseToken
    );
  }

  const completion = await markSubmitted(
    client,
    identity,
    claim.leaseToken
  );
  return {
    action: claim.action,
    actionStatus: completion.actionStatus ?? "submitted",
    providerRequestSubmitted: true,
    reconciliationRequired: true,
    completion,
  };
}

/**
 * Processes or recovers a late promotion payment action.
 *
 * `verifiedStatus` must be the normalized snapshot returned by the webhook
 * service only after signature, merchant, order, transaction, amount, and
 * currency checks have succeeded.
 */
export async function processLatePromotionPaymentAction(
  {
    orderId,
    transactionId,
    paymentType,
    verifiedStatus,
  },
  {
    env = process.env,
    createServiceClientImpl = createServiceClientOnDemand,
    serviceClient = null,
    requestRefundImpl = requestMidtransRefund,
    cancelTransactionImpl = cancelMidtransTransaction,
  } = {}
) {
  const verifiedOrderId = requiredString(orderId, "orderId");
  const verifiedTransactionId = requiredString(transactionId, "transactionId");
  const verifiedPaymentType = requiredString(paymentType, "paymentType").toLowerCase();

  if (!/^[a-z0-9_]+$/.test(verifiedPaymentType)) {
    fail("Payment type tidak valid", "INVALID_LATE_PAYMENT_INPUT", 400);
  }

  const snapshot = validateProviderSnapshot(
    verifiedStatus,
    verifiedOrderId,
    verifiedTransactionId
  );
  if (snapshot.paymentType !== verifiedPaymentType) {
    fail(
      "Payment type snapshot tidak cocok dengan payment type terverifikasi",
      "LATE_PAYMENT_METHOD_MISMATCH",
      503,
      true
    );
  }

  let trustedClient = serviceClient;
  if (!trustedClient) {
    try {
      trustedClient = await createServiceClientImpl();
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

  const prepared = validatePreparedAction(
    await callRpc(trustedClient, "prepare_late_promotion_payment_action", {
      p_order_id: verifiedOrderId,
      p_transaction_id: verifiedTransactionId,
      p_payment_type: verifiedPaymentType,
    })
  );

  if (
    prepared.action === "none" ||
    prepared.action === "manual_refund" ||
    prepared.actionStatus === "not_required" ||
    prepared.actionStatus === "manual_required" ||
    prepared.actionStatus === "succeeded" ||
    prepared.actionStatus === "failed"
  ) {
    return prepared;
  }

  const identity = {
    orderId: verifiedOrderId,
    transactionId: verifiedTransactionId,
  };

  if (prepared.actionStatus === "pending") {
    const claim = validateClaimResult(
      await callRpc(trustedClient, "claim_late_promotion_payment_action", {
        p_order_id: verifiedOrderId,
        p_transaction_id: verifiedTransactionId,
      }),
      prepared,
      verifiedTransactionId
    );

    if (!claim.claimed) {
      if (claim.actionStatus === "succeeded" || claim.actionStatus === "failed") {
        return {
          ...prepared,
          actionStatus: claim.actionStatus,
          claimDuplicate: true,
        };
      }
      fail(
        "Late payment action sedang diproses oleh worker lain",
        "LATE_PAYMENT_ACTION_LEASE_BUSY",
        503,
        true
      );
    }

    if (claim.action === "cancel") {
      return reconcileOrRetryCancel(
        trustedClient,
        claim,
        identity,
        snapshot,
        { env, cancelTransactionImpl }
      );
    }

    if (["refund", "partial_refund"].includes(snapshot.transactionStatus)) {
      return reconcileOrRetryRefund(
        trustedClient,
        claim,
        identity,
        snapshot,
        { env, requestRefundImpl }
      );
    }

    return submitInitialAction(
      trustedClient,
      claim,
      identity,
      snapshot,
      { env, requestRefundImpl, cancelTransactionImpl }
    );
  }

  if (!RECOVERABLE_STATUSES.has(prepared.actionStatus)) {
    return prepared;
  }

  const recoveryClaim = validateClaimResult(
    await callRpc(
      trustedClient,
      "claim_late_promotion_payment_recovery",
      {
        p_order_id: verifiedOrderId,
        p_transaction_id: verifiedTransactionId,
      }
    ),
    prepared,
    verifiedTransactionId,
    true
  );

  if (!recoveryClaim.claimed) {
    fail(
      "Late payment recovery masih memiliki lease aktif pada worker lain",
      "LATE_PAYMENT_RECOVERY_LEASE_BUSY",
      503,
      true
    );
  }

  if (recoveryClaim.action === "refund") {
    return reconcileOrRetryRefund(
      trustedClient,
      recoveryClaim,
      identity,
      snapshot,
      { env, requestRefundImpl }
    );
  }

  if (recoveryClaim.action === "cancel") {
    return reconcileOrRetryCancel(
      trustedClient,
      recoveryClaim,
      identity,
      snapshot,
      { env, cancelTransactionImpl }
    );
  }

  return markManualRequired(
    trustedClient,
    identity,
    "UNSUPPORTED_LATE_PAYMENT_ACTION",
    recoveryClaim.leaseToken
  );
}


const ADMIN_REFUND_RETRY_INVOICE_SELECT = [
  "id",
  "provider",
  "external_reference",
  "transaction_id",
  "amount",
  "currency",
  "payment_status",
  "payment_type",
  "refund_status",
  "refund_reference",
  "late_payment_action",
  "late_payment_action_status",
  "late_payment_action_reference",
  "late_payment_action_first_attempted_at",
  "late_payment_action_attempt_count",
].join(",");

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertAdminRetryUuid(value, fieldName) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    fail(`${fieldName} tidak valid`, "INVALID_ADMIN_REFUND_RETRY_INPUT", 400);
  }
  return value;
}

function validateAdminRefundRetryInvoice(invoice, invoiceId) {
  if (!invoice || typeof invoice !== "object" || Array.isArray(invoice)) {
    fail("Invoice refund tidak ditemukan", "REFUND_REVIEW_NOT_FOUND", 404);
  }

  if (
    invoice.id !== invoiceId ||
    invoice.provider !== "midtrans" ||
    invoice.payment_status !== "paid" ||
    invoice.late_payment_action !== "refund"
  ) {
    fail(
      "Invoice ini bukan refund Midtrans yang dapat diproses ulang",
      "REFUND_RETRY_NOT_ELIGIBLE",
      409
    );
  }

  if (
    invoice.late_payment_action_status === "succeeded" &&
    invoice.refund_status === "refunded"
  ) {
    return { alreadyCompleted: true };
  }

  if (
    invoice.late_payment_action_status === "succeeded" ||
    invoice.refund_status === "refunded"
  ) {
    fail(
      "Status refund dan late payment action tidak konsisten",
      "REFUND_RETRY_METADATA_INCONSISTENT",
      409
    );
  }

  if (invoice.late_payment_action_status !== "failed" || invoice.refund_status !== "failed") {
    if (["processing", "submitted", "unknown"].includes(invoice.late_payment_action_status)) {
      return { alreadyInProgress: true };
    }
    fail(
      "Hanya refund dengan status failed yang dapat dicoba ulang oleh Admin; status manual_required perlu pemeriksaan khusus",
      "REFUND_RETRY_NOT_ELIGIBLE",
      409
    );
  }

  const orderId = requiredString(invoice.external_reference, "external_reference");
  const transactionId = requiredString(invoice.transaction_id, "transaction_id");
  const refundKey = requiredString(invoice.refund_reference, "refund_reference");
  const actionReference = requiredString(
    invoice.late_payment_action_reference,
    "late_payment_action_reference"
  );
  const amount = Number(invoice.amount);
  const currency = requiredString(invoice.currency, "currency").toUpperCase();
  const attemptCount = Number(invoice.late_payment_action_attempt_count);
  const paymentType = requiredString(invoice.payment_type, "payment_type").toLowerCase();

  if (
    refundKey !== actionReference ||
    !Number.isSafeInteger(amount) || amount <= 0 ||
    currency !== "IDR" ||
    !/^[a-z0-9_]+$/.test(paymentType) ||
    !Number.isSafeInteger(attemptCount) || attemptCount < 1
  ) {
    fail(
      "Metadata refund tidak konsisten; retry otomatis diblokir",
      "REFUND_RETRY_METADATA_INCONSISTENT",
      409
    );
  }

  return {
    alreadyCompleted: false,
    alreadyInProgress: false,
    orderId,
    transactionId,
    refundKey,
    amount,
    paymentType,
    attemptCount,
  };
}

function validateAdminRefundRetryClaim(result, invoice, expectedRefundKey) {
  if (
    !result ||
    typeof result !== "object" ||
    typeof result.claimed !== "boolean" ||
    typeof result.duplicate !== "boolean" ||
    result.invoiceId !== invoice.id ||
    result.action !== "refund" ||
    typeof result.actionStatus !== "string"
  ) {
    fail(
      "Hasil claim retry refund Admin tidak valid",
      "INVALID_ADMIN_REFUND_RETRY_CLAIM",
      503,
      true
    );
  }

  if (!result.claimed) {
    if (result.duplicate !== true) {
      fail(
        "Claim retry refund Admin ditolak dengan hasil tidak konsisten",
        "INVALID_ADMIN_REFUND_RETRY_CLAIM",
        503,
        true
      );
    }
    return result;
  }

  if (
    result.duplicate !== false ||
    result.actionStatus !== "processing" ||
    result.refundKey !== expectedRefundKey ||
    result.actionReference !== expectedRefundKey ||
    typeof result.leaseToken !== "string" ||
    !result.leaseToken.trim() ||
    result.transactionId !== invoice.transaction_id ||
    !Number.isSafeInteger(Number(result.attemptCount)) ||
    Number(result.attemptCount) < 1 ||
    typeof result.firstAttemptedAt !== "string" ||
    Number.isNaN(new Date(result.firstAttemptedAt).getTime())
  ) {
    fail(
      "Lease retry refund Admin tidak memiliki identitas atau token yang valid",
      "INVALID_ADMIN_REFUND_RETRY_CLAIM",
      503,
      true
    );
  }

  return result;
}

/**
 * Admin-triggered retry for an existing failed late-promotion refund.
 * It re-verifies Midtrans status and reuses the original refund key. The
 * database claim is atomic, so concurrent Admin requests cannot submit two
 * independent refund actions.
 */
export async function retryLatePromotionRefundForAdmin(
  { invoiceId, adminUserId },
  {
    env = process.env,
    serviceClient = null,
    createServiceClientImpl = createServiceClientOnDemand,
    getTransactionStatusImpl = getMidtransTransactionStatus,
    verifyStatusImpl = null,
    requestRefundImpl = requestMidtransRefund,
    now = new Date(),
  } = {}
) {
  const verifiedInvoiceId = assertAdminRetryUuid(invoiceId, "invoiceId");
  const verifiedAdminUserId = assertAdminRetryUuid(adminUserId, "adminUserId");

  let trustedClient = serviceClient;
  if (!trustedClient) {
    try {
      trustedClient = await createServiceClientImpl();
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
  if (typeof trustedClient.from !== "function") {
    fail("Service-role database query tidak tersedia", "DATABASE_CLIENT_UNAVAILABLE", 503, true);
  }

  let invoiceResponse;
  try {
    invoiceResponse = await trustedClient
      .from("payment_invoices")
      .select(ADMIN_REFUND_RETRY_INVOICE_SELECT)
      .eq("id", verifiedInvoiceId)
      .maybeSingle();
  } catch (cause) {
    fail(
      "Gagal mengambil invoice untuk retry refund",
      "REFUND_RETRY_INVOICE_QUERY_FAILED",
      503,
      true,
      cause
    );
  }
  if (invoiceResponse?.error) {
    fail(
      "Database gagal mengambil invoice untuk retry refund",
      "REFUND_RETRY_INVOICE_QUERY_FAILED",
      503,
      true,
      invoiceResponse.error
    );
  }

  const invoice = invoiceResponse?.data;
  const eligibility = validateAdminRefundRetryInvoice(invoice, verifiedInvoiceId);

  if (eligibility.alreadyCompleted) {
    return {
      invoiceId: verifiedInvoiceId,
      action: "refund",
      actionStatus: "succeeded",
      duplicate: true,
      providerRequestSubmitted: false,
      refundConfirmed: true,
    };
  }

  if (eligibility.alreadyInProgress) {
    return {
      invoiceId: verifiedInvoiceId,
      action: "refund",
      actionStatus: invoice.late_payment_action_status,
      duplicate: true,
      providerRequestSubmitted: false,
      reconciliationRequired: true,
    };
  }

  const currentTime = now instanceof Date ? now.getTime() : Number.NaN;
  if (!Number.isFinite(currentTime)) {
    fail("Waktu retry refund tidak valid", "INVALID_ADMIN_REFUND_RETRY_INPUT", 400);
  }

  let providerResponse;
  try {
    providerResponse = await getTransactionStatusImpl(
      eligibility.transactionId,
      { env }
    );
  } catch (cause) {
    fail(
      "Status transaksi Midtrans belum dapat diverifikasi; refund tidak dikirim",
      "MIDTRANS_STATUS_VERIFICATION_FAILED",
      cause?.status >= 400 && cause?.status < 500 ? 502 : 503,
      true,
      cause
    );
  }

  let verifiedStatus;
  try {
    const verifyStatus = verifyStatusImpl ?? (
      await import("./midtrans-webhook.service.js")
    ).verifyMidtransStatusForInvoice;
    verifiedStatus = await verifyStatus(providerResponse, invoice, { env });
  } catch (cause) {
    fail(
      "Identitas atau status transaksi Midtrans tidak lolos verifikasi; refund tidak dikirim",
      "MIDTRANS_STATUS_VERIFICATION_FAILED",
      503,
      true,
      cause
    );
  }

  if (
    verifiedStatus.orderId !== eligibility.orderId ||
    verifiedStatus.transactionId !== eligibility.transactionId ||
    verifiedStatus.amount !== eligibility.amount ||
    verifiedStatus.currency !== "IDR" ||
    typeof verifiedStatus.paymentType !== "string" ||
    verifiedStatus.paymentType.toLowerCase() !== eligibility.paymentType
  ) {
    fail(
      "Status transaksi Midtrans tidak cocok dengan invoice; refund tidak dikirim",
      "MIDTRANS_STATUS_INVOICE_MISMATCH",
      409
    );
  }

  if (verifiedStatus.transactionStatus === "settlement") {
    const firstAttemptedAt = parseMidtransTimestamp(
      invoice.late_payment_action_first_attempted_at
    );
    if (
      !firstAttemptedAt ||
      new Date(firstAttemptedAt).getTime() > currentTime ||
      currentTime - new Date(firstAttemptedAt).getTime() >= MAX_REFUND_RETRY_AGE_MS
    ) {
      fail(
        "Batas waktu retry refund Midtrans selama 7 hari telah berakhir",
        "MIDTRANS_REFUND_RETRY_WINDOW_EXPIRED",
        409
      );
    }
  }

  const claim = validateAdminRefundRetryClaim(
    await callRpc(trustedClient, "claim_admin_late_promotion_refund_retry", {
      p_invoice_id: verifiedInvoiceId,
      p_admin_user_id: verifiedAdminUserId,
    }),
    invoice,
    eligibility.refundKey
  );

  if (!claim.claimed) {
    return {
      invoiceId: verifiedInvoiceId,
      action: "refund",
      actionStatus: claim.actionStatus,
      duplicate: true,
      providerRequestSubmitted: false,
      reconciliationRequired: ["processing", "submitted", "unknown"].includes(
        claim.actionStatus
      ),
    };
  }

  const outcome = await reconcileOrRetryRefund(
    trustedClient,
    claim,
    {
      orderId: eligibility.orderId,
      transactionId: eligibility.transactionId,
    },
    validateProviderSnapshot(
      {
        ...verifiedStatus,
        orderId: verifiedStatus.orderId,
        transactionId: verifiedStatus.transactionId,
      },
      eligibility.orderId,
      eligibility.transactionId
    ),
    {
      env,
      requestRefundImpl,
    }
  );

  return {
    invoiceId: verifiedInvoiceId,
    action: "refund",
    actionStatus: outcome?.actionStatus ?? "manual_required",
    duplicate: false,
    providerRequestSubmitted: outcome?.providerRequestSubmitted === true,
    refundConfirmed: outcome?.refundConfirmed === true,
    awaitingBankConfirmation: outcome?.awaitingBankConfirmation === true,
    reconciliationRequired: outcome?.reconciliationRequired === true,
    attemptCount: Number(claim.attemptCount),
    failureReason: outcome?.failureReason ?? null,
  };
}
