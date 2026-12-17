import { createServiceClient } from "../../supabase/service.js";

import {
  getMidtransTransactionStatus,
  MidtransStatusClientError,
} from "./midtrans-status-client.js";
import {
  verifyMidtransNotificationSignature,
  MidtransSignatureError,
} from "./midtrans-signature.js";
import {
  processLatePromotionPaymentAction,
  LatePromotionPaymentServiceError,
} from "./late-promotion-payment.service.js";

const SUPPORTED_STATUSES = new Set([
  "pending",
  "authorize",
  "capture",
  "settlement",
  "deny",
  "cancel",
  "expire",
  "failure",
  "refund",
  "partial_refund",
]);
const REFUND_STATUSES = new Set(["refund", "partial_refund"]);
const FRAUD_STATUSES = new Set(["accept", "challenge", "deny"]);
const SUCCESS_CODES = new Set(["200", "201"]);
const LATE_ACTION_SELECT = [
  "late_payment_action",
  "late_payment_action_status",
  "late_payment_action_reference",
  "refund_reference",
].join(",");

export class MidtransWebhookServiceError extends Error {
  constructor(
    message,
    {
      code = "MIDTRANS_WEBHOOK_ERROR",
      status = 500,
      retryable = false,
      cause,
    } = {}
  ) {
    super(message, { cause });
    this.name = "MidtransWebhookServiceError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

function fail(message, code, status = 503, retryable = false, cause) {
  throw new MidtransWebhookServiceError(message, {
    code,
    status,
    retryable,
    cause,
  });
}

function requiredString(value, fieldName) {
  if (typeof value !== "string" || !value.trim()) {
    fail(
      `Field ${fieldName} tidak valid`,
      "INVALID_NOTIFICATION_PAYLOAD",
      400
    );
  }
  return value;
}

function parseIdrAmount(value, fieldName) {
  if (typeof value !== "string") {
    fail(
      `Nominal ${fieldName} harus berupa string`,
      "INVALID_NOTIFICATION_AMOUNT",
      400
    );
  }

  const match = value.match(/^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/);
  if (!match) {
    fail(
      `Format nominal ${fieldName} tidak valid`,
      "INVALID_NOTIFICATION_AMOUNT",
      400
    );
  }

  const minor = BigInt(match[1]) * 100n +
    BigInt((match[2] ?? "").padEnd(2, "0"));

  if (
    minor <= 0n ||
    minor % 100n !== 0n ||
    minor / 100n > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    fail(
      `Nominal ${fieldName} bukan nominal IDR bulat yang valid`,
      "INVALID_NOTIFICATION_AMOUNT",
      400
    );
  }

  return Number(minor / 100n);
}

function normalizeTransactionStatus(value, fieldName) {
  const status = requiredString(value, fieldName).trim().toLowerCase();
  if (!SUPPORTED_STATUSES.has(status)) {
    fail(
      "Status transaksi Midtrans belum didukung oleh payment processor",
      "UNSUPPORTED_TRANSACTION_STATUS",
      503,
      true
    );
  }
  return status;
}

function normalizeFraudStatus(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }
  const status = requiredString(value, "fraud_status").trim().toLowerCase();
  if (!FRAUD_STATUSES.has(status)) {
    fail(
      "Fraud status dari Midtrans tidak dikenal",
      "UNSUPPORTED_FRAUD_STATUS",
      503,
      true
    );
  }
  return status;
}

function parseMidtransTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  const normalized = value.trim();
  const local = normalized.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?$/
  );
  const date = local
    ? new Date(
        `${local[1]}T${local[2]}${local[3] ? `.${local[3]}` : ""}+07:00`
      )
    : new Date(normalized);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function validateNotificationIdentity(notification) {
  const orderId = requiredString(notification.order_id, "order_id");
  const transactionId = requiredString(
    notification.transaction_id,
    "transaction_id"
  );
  const merchantId = requiredString(notification.merchant_id, "merchant_id");
  const statusCode = requiredString(notification.status_code, "status_code");
  const grossAmount = notification.gross_amount;
  const currency = notification.currency == null
    ? null
    : requiredString(notification.currency, "currency").trim().toUpperCase();

  return {
    orderId,
    transactionId,
    merchantId,
    statusCode,
    grossAmount,
    amount: parseIdrAmount(grossAmount, "notification"),
    currency,
  };
}

function validateMerchant(notificationMerchantId, statusMerchantId, env) {
  const expected = String(env.MIDTRANS_MERCHANT_ID || "").trim();
  if (!expected) {
    fail(
      "MIDTRANS_MERCHANT_ID belum dikonfigurasi",
      "MIDTRANS_WEBHOOK_CONFIG_ERROR",
      500
    );
  }
  if (
    notificationMerchantId !== expected ||
    statusMerchantId !== expected
  ) {
    fail(
      "Merchant ID transaksi tidak sesuai konfigurasi",
      "MIDTRANS_MERCHANT_MISMATCH",
      401
    );
  }
}

function normalizePaymentType(value) {
  if (typeof value !== "string" || !value.trim()) {
    fail(
      "Payment type tidak tersedia pada Status API Midtrans",
      "INVALID_MIDTRANS_STATUS_RESPONSE",
      503,
      true
    );
  }

  const type = value.trim().toLowerCase();
  if (!/^[a-z0-9_]+$/.test(type)) {
    fail(
      "Format payment type dari Midtrans tidak valid",
      "INVALID_MIDTRANS_STATUS_RESPONSE",
      503,
      true
    );
  }
  return type;
}

function validateProviderStatus(identity, provider, env) {
  if (!provider || typeof provider !== "object" || Array.isArray(provider)) {
    fail(
      "Status API Midtrans mengembalikan response tidak valid",
      "INVALID_MIDTRANS_STATUS_RESPONSE",
      503,
      true
    );
  }

  if (!SUCCESS_CODES.has(String(provider.status_code ?? ""))) {
    fail(
      "Midtrans belum mengonfirmasi transaksi",
      "MIDTRANS_STATUS_NOT_CONFIRMED",
      503,
      true
    );
  }

  const orderId = requiredString(provider.order_id, "status.order_id");
  const transactionId = requiredString(
    provider.transaction_id,
    "status.transaction_id"
  );
  const merchantId = requiredString(provider.merchant_id, "status.merchant_id");
  const grossAmount = requiredString(provider.gross_amount, "status.gross_amount");
  const currency = requiredString(provider.currency, "status.currency")
    .trim()
    .toUpperCase();
  const amount = parseIdrAmount(grossAmount, "status API");
  const paymentType = normalizePaymentType(provider.payment_type);

  if (orderId !== identity.orderId || transactionId !== identity.transactionId) {
    fail(
      "Identitas transaksi dari Status API tidak cocok dengan notifikasi",
      "MIDTRANS_TRANSACTION_IDENTITY_MISMATCH",
      401
    );
  }
  if (amount !== identity.amount) {
    fail(
      "Nominal Status API tidak cocok dengan notifikasi",
      "MIDTRANS_AMOUNT_MISMATCH",
      400
    );
  }
  if (identity.currency !== null && currency !== identity.currency) {
    fail(
      "Currency Status API tidak cocok dengan notifikasi",
      "MIDTRANS_CURRENCY_MISMATCH",
      400
    );
  }
  if (currency !== "IDR") {
    fail("Payment processor saat ini hanya mendukung IDR", "UNSUPPORTED_CURRENCY", 400);
  }
  validateMerchant(identity.merchantId, merchantId, env);

  const transactionStatus = normalizeTransactionStatus(
    provider.transaction_status,
    "status.transaction_status"
  );
  const fraudStatus = normalizeFraudStatus(provider.fraud_status);
  const accepted = ["capture", "settlement"].includes(transactionStatus) &&
    (fraudStatus === null || fraudStatus === "accept");
  const transactionTime = parseMidtransTimestamp(provider.transaction_time);
  const settlementTime = parseMidtransTimestamp(provider.settlement_time);

  let paidAt = null;
  if (accepted) {
    paidAt = transactionStatus === "settlement"
      ? settlementTime ?? transactionTime
      : transactionTime;
  }

  return {
    orderId,
    transactionId,
    transactionStatus,
    fraudStatus,
    paymentType,
    grossAmount,
    amount,
    currency,
    paidAt,
    providerEventAt: settlementTime ?? transactionTime,
    refunds: Array.isArray(provider.refunds) ? provider.refunds : null,
  };
}


/**
 * Verifies a Get Status API response against a trusted payment_invoices row.
 * Used by the scheduled recovery worker, where there is no webhook payload
 * to provide the original identity fields.
 */
export function verifyMidtransStatusForInvoice(
  providerResponse,
  invoice,
  { env = process.env } = {}
) {
  if (!invoice || typeof invoice !== "object" || Array.isArray(invoice)) {
    fail(
      "Data invoice untuk rekonsiliasi tidak valid",
      "INVALID_RECOVERY_INVOICE",
      503,
      true
    );
  }

  const orderId = requiredString(
    invoice.external_reference,
    "invoice.external_reference"
  );
  // Some Snap invoices do not have a transaction_id until the customer
  // starts checkout. In that case, Get Status API may be queried by the
  // deterministic order ID (external_reference); its transaction ID becomes
  // trusted only after the remaining provider identity fields are verified.
  const transactionId = invoice.transaction_id == null ||
    invoice.transaction_id === ""
    ? requiredString(
        providerResponse?.transaction_id,
        "status.transaction_id"
      )
    : requiredString(invoice.transaction_id, "invoice.transaction_id");
  const currency = requiredString(
    invoice.currency,
    "invoice.currency"
  ).trim().toUpperCase();
  const amountValue = typeof invoice.amount === "number"
    ? String(invoice.amount)
    : invoice.amount;
  let amount;
  try {
    amount = parseIdrAmount(amountValue, "invoice");
  } catch {
    fail(
      "Nominal invoice untuk rekonsiliasi tidak valid",
      "INVALID_RECOVERY_INVOICE_AMOUNT",
      503,
      true
    );
  }
  if (!amount) {
    fail(
      "Nominal invoice untuk rekonsiliasi tidak valid",
      "INVALID_RECOVERY_INVOICE_AMOUNT",
      503,
      true
    );
  }

  const merchantId = String(env.MIDTRANS_MERCHANT_ID || "").trim();
  if (!merchantId) {
    fail(
      "MIDTRANS_MERCHANT_ID belum dikonfigurasi",
      "MIDTRANS_WEBHOOK_CONFIG_ERROR",
      500
    );
  }

  return validateProviderStatus(
    {
      orderId,
      transactionId,
      merchantId,
      amount,
      currency,
    },
    providerResponse,
    env
  );
}

function assertServiceClient(client) {
  if (
    !client ||
    typeof client.rpc !== "function" ||
    typeof client.from !== "function"
  ) {
    fail(
      "Service-role Supabase client tidak tersedia",
      "DATABASE_CLIENT_UNAVAILABLE",
      500
    );
  }
}

function mapRpcResult(data) {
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

  return {
    processed: result.processed,
    duplicate: result.duplicate,
    stale: result.stale,
    invoiceId: result.invoiceId,
    submissionId: result.submissionId,
    paymentStatus: result.paymentStatus,
    providerTransactionStatus: result.providerTransactionStatus ?? null,
  };
}

async function loadLateActionRecord(client, orderId, transactionId) {
  let response;
  try {
    response = await client
      .from("payment_invoices")
      .select(LATE_ACTION_SELECT)
      .eq("provider", "midtrans")
      .eq("external_reference", orderId)
      .eq("transaction_id", transactionId)
      .maybeSingle();
  } catch (cause) {
    fail(
      "Gagal mengambil metadata late payment action",
      "LATE_PAYMENT_ACTION_LOOKUP_FAILED",
      503,
      true,
      cause
    );
  }

  if (response?.error) {
    fail(
      "Database gagal mengambil metadata late payment action",
      "LATE_PAYMENT_ACTION_LOOKUP_FAILED",
      503,
      true,
      response.error
    );
  }
  if (response?.data == null) return null;
  if (typeof response.data !== "object" || Array.isArray(response.data)) {
    fail(
      "Metadata late payment action tidak valid",
      "INVALID_LATE_PAYMENT_ACTION_RECORD",
      503,
      true
    );
  }
  return response.data;
}

async function completeLateAction(client, {
  orderId,
  transactionId,
}) {
  let response;
  try {
    response = await client.rpc("complete_late_promotion_payment_action", {
      p_order_id: orderId,
      p_transaction_id: transactionId,
      p_action_status: "succeeded",
      p_refund_reference: null,
      p_refunded_at: null,
      p_failure_reason: null,
    });
  } catch (cause) {
    fail(
      "Gagal menyelesaikan late payment action",
      "LATE_PAYMENT_ACTION_COMPLETION_FAILED",
      503,
      true,
      cause
    );
  }
  if (response?.error) {
    fail(
      "Database gagal menyelesaikan late payment action",
      "LATE_PAYMENT_ACTION_COMPLETION_FAILED",
      503,
      true,
      response.error
    );
  }

  const result = Array.isArray(response?.data)
    ? response.data[0]
    : response?.data;
  if (!result || typeof result !== "object") {
    fail(
      "RPC penyelesaian late payment action mengembalikan hasil tidak valid",
      "INVALID_LATE_PAYMENT_COMPLETION_RESULT",
      503,
      true
    );
  }
  return result;
}

async function reconcileLateCancel(client, status) {
  const record = await loadLateActionRecord(
    client,
    status.orderId,
    status.transactionId
  );

  if (!record || record.late_payment_action !== "cancel") {
    return { matched: false, completed: false };
  }
  if (record.late_payment_action_status === "succeeded") {
    return { matched: true, completed: true, duplicate: true };
  }
  if (!["processing", "submitted", "unknown"].includes(record.late_payment_action_status)) {
    return {
      matched: true,
      completed: false,
      actionStatus: record.late_payment_action_status,
    };
  }

  const completion = await completeLateAction(client, {
    orderId: status.orderId,
    transactionId: status.transactionId,
  });
  return {
    matched: true,
    completed: completion.actionStatus === "succeeded",
    completion,
  };
}

async function runLatePaymentAction(
  processLatePaymentActionImpl,
  input,
  options,
  context = "Late promotion payment action gagal diproses"
) {
  if (typeof processLatePaymentActionImpl !== "function") {
    fail(
      "Late promotion payment processor tidak tersedia",
      "LATE_PAYMENT_PROCESSOR_UNAVAILABLE",
      503,
      true
    );
  }

  try {
    return await processLatePaymentActionImpl(input, options);
  } catch (error) {
    if (error instanceof LatePromotionPaymentServiceError) {
      throw new MidtransWebhookServiceError(error.message, {
        code: error.code,
        status: error.status,
        retryable: error.retryable,
        cause: error,
      });
    }
    throw new MidtransWebhookServiceError(context, {
      code: "LATE_PAYMENT_ACTION_PROCESSING_FAILED",
      status: 503,
      retryable: true,
      cause: error,
    });
  }
}

async function persistVerifiedPaymentStatus(
  serviceClient,
  verifiedStatus,
  env,
  processLatePaymentActionImpl
) {
  let rpcResponse;
  try {
    rpcResponse = await serviceClient.rpc("process_midtrans_payment_notification", {
      p_order_id: verifiedStatus.orderId,
      p_transaction_id: verifiedStatus.transactionId,
      p_transaction_status: verifiedStatus.transactionStatus,
      p_fraud_status: verifiedStatus.fraudStatus,
      p_gross_amount: verifiedStatus.grossAmount,
      p_currency: verifiedStatus.currency,
      p_paid_at: verifiedStatus.paidAt,
      p_provider_event_at: verifiedStatus.providerEventAt,
    });
  } catch (cause) {
    throw new MidtransWebhookServiceError(
      "Pemrosesan notifikasi pembayaran gagal",
      {
        code: "PAYMENT_NOTIFICATION_PROCESSING_FAILED",
        status: 503,
        retryable: true,
        cause,
      }
    );
  }
  if (rpcResponse?.error) {
    throw new MidtransWebhookServiceError(
      "Database gagal memproses notifikasi pembayaran",
      {
        code: "PAYMENT_NOTIFICATION_DATABASE_ERROR",
        status: 503,
        retryable: true,
        cause: rpcResponse.error,
      }
    );
  }
  const result = mapRpcResult(rpcResponse?.data);

  if (
    result.paymentStatus === "paid" &&
    ["capture", "settlement"].includes(verifiedStatus.transactionStatus)
  ) {
    const latePaymentAction = await runLatePaymentAction(
      processLatePaymentActionImpl,
      {
        orderId: verifiedStatus.orderId,
        transactionId: verifiedStatus.transactionId,
        paymentType: verifiedStatus.paymentType,
        verifiedStatus,
      },
      {
        env,
        serviceClient,
      }
    );

    return {
      ...result,
      latePaymentAction,
    };
  }

  return result;
}

/**
 * On-demand status sync for a pending invoice when HTTP notifications have not
 * been received. Uses the same Status API verification and atomic RPC as the
 * webhook so lifecycle triggers run exactly once.
 */
export async function syncPendingMidtransInvoicePaymentStatus(
  invoice,
  {
    env = process.env,
    serviceClient = null,
    createServiceClientImpl = createServiceClient,
    getTransactionStatusImpl = getMidtransTransactionStatus,
    verifyStatusImpl = verifyMidtransStatusForInvoice,
    processLatePaymentActionImpl = processLatePromotionPaymentAction,
  } = {}
) {
  if (!invoice || typeof invoice !== "object" || Array.isArray(invoice)) {
    fail(
      "Data invoice untuk sinkronisasi status tidak valid",
      "INVALID_STATUS_SYNC_INVOICE",
      500,
      true
    );
  }
  if (invoice.provider !== "midtrans") {
    fail(
      "Sinkronisasi status hanya tersedia untuk invoice Midtrans",
      "INVALID_STATUS_SYNC_PROVIDER",
      400
    );
  }
  if (invoice.payment_status !== "pending") {
    return {
      processed: false,
      skipped: true,
      paymentStatus: invoice.payment_status,
    };
  }
  if (typeof getTransactionStatusImpl !== "function") {
    fail(
      "Midtrans Status Client tidak tersedia",
      "MIDTRANS_STATUS_CLIENT_UNAVAILABLE",
      500
    );
  }
  if (typeof verifyStatusImpl !== "function") {
    fail(
      "Midtrans Status Verifier tidak tersedia",
      "MIDTRANS_STATUS_VERIFIER_UNAVAILABLE",
      500
    );
  }
  if (typeof processLatePaymentActionImpl !== "function") {
    fail(
      "Late promotion payment processor tidak tersedia",
      "LATE_PAYMENT_PROCESSOR_UNAVAILABLE",
      500
    );
  }

  let client = serviceClient;
  if (!client) {
    try {
      client = createServiceClientImpl();
    } catch (cause) {
      throw new MidtransWebhookServiceError(
        "Service-role Supabase client tidak dapat dibuat",
        {
          code: "DATABASE_CLIENT_UNAVAILABLE",
          status: 503,
          retryable: true,
          cause,
        }
      );
    }
  }
  assertServiceClient(client);

  const lookupIdentifier = requiredString(
    invoice.transaction_id || invoice.external_reference,
    "invoice.lookup_identifier"
  );

  let providerResponse;
  try {
    providerResponse = await getTransactionStatusImpl(lookupIdentifier, { env });
  } catch (error) {
    if (error instanceof MidtransStatusClientError) {
      throw new MidtransWebhookServiceError(
        "Gagal mengambil status transaksi terbaru dari Midtrans",
        {
          code: error.code,
          status: error.status,
          retryable: error.retryable,
          cause: error,
        }
      );
    }
    throw new MidtransWebhookServiceError(
      "Tidak dapat menghubungi Status API Midtrans",
      {
        code: "MIDTRANS_STATUS_LOOKUP_FAILED",
        status: 503,
        retryable: true,
        cause: error,
      }
    );
  }

  const verifiedStatus = verifyStatusImpl(providerResponse, invoice, { env });
  if (REFUND_STATUSES.has(verifiedStatus.transactionStatus)) {
    fail(
      "Status refund Midtrans tidak dapat disinkronkan dari invoice pending",
      "UNSUPPORTED_STATUS_SYNC_RESULT",
      409
    );
  }

  const result = await persistVerifiedPaymentStatus(
    client,
    verifiedStatus,
    env,
    processLatePaymentActionImpl
  );

  return {
    ...result,
    verifiedStatus,
  };
}

/**
 * Verifies Midtrans notifications, processes ordinary payment/cancel states
 * through migration 013, and runs late-promotion action recovery against the
 * already-verified Get Status API snapshot.
 */
export async function processMidtransWebhookNotification(
  notification,
  {
    env = process.env,
    verifySignatureImpl = verifyMidtransNotificationSignature,
    getTransactionStatusImpl = getMidtransTransactionStatus,
    createServiceClientImpl = createServiceClient,
    serviceClient = null,
    processLatePaymentActionImpl = processLatePromotionPaymentAction,
  } = {}
) {
  if (!notification || typeof notification !== "object" || Array.isArray(notification)) {
    fail("Payload notifikasi Midtrans tidak valid", "INVALID_NOTIFICATION_PAYLOAD", 400);
  }
  if (typeof verifySignatureImpl !== "function") {
    fail("Signature verifier tidak tersedia", "SIGNATURE_VERIFIER_UNAVAILABLE", 500);
  }
  if (typeof getTransactionStatusImpl !== "function") {
    fail("Midtrans Status Client tidak tersedia", "MIDTRANS_STATUS_CLIENT_UNAVAILABLE", 500);
  }

  const identity = validateNotificationIdentity(notification);
  normalizeTransactionStatus(notification.transaction_status, "transaction_status");

  let signatureValid;
  try {
    signatureValid = verifySignatureImpl(notification, { env });
  } catch (error) {
    if (error instanceof MidtransSignatureError) {
      throw new MidtransWebhookServiceError(error.message, {
        code: error.code,
        status: error.status,
        cause: error,
      });
    }
    throw new MidtransWebhookServiceError(
      "Gagal memverifikasi signature notifikasi Midtrans",
      {
        code: "SIGNATURE_VERIFICATION_FAILED",
        status: 500,
        cause: error,
      }
    );
  }
  if (signatureValid !== true) {
    fail("Signature notifikasi Midtrans tidak valid", "INVALID_MIDTRANS_SIGNATURE", 401);
  }

  const expectedMerchantId = String(env.MIDTRANS_MERCHANT_ID || "").trim();
  if (!expectedMerchantId) {
    fail("MIDTRANS_MERCHANT_ID belum dikonfigurasi", "MIDTRANS_WEBHOOK_CONFIG_ERROR", 500);
  }
  if (identity.merchantId !== expectedMerchantId) {
    fail("Merchant ID notifikasi tidak sesuai konfigurasi", "MIDTRANS_MERCHANT_MISMATCH", 401);
  }

  let providerResponse;
  try {
    providerResponse = await getTransactionStatusImpl(identity.transactionId, { env });
  } catch (error) {
    if (error instanceof MidtransStatusClientError) {
      throw new MidtransWebhookServiceError(
        "Gagal mengambil status transaksi terbaru dari Midtrans",
        {
          code: error.code,
          status: error.status,
          retryable: error.retryable,
          cause: error,
        }
      );
    }
    throw new MidtransWebhookServiceError(
      "Tidak dapat menghubungi Status API Midtrans",
      {
        code: "MIDTRANS_STATUS_LOOKUP_FAILED",
        status: 503,
        retryable: true,
        cause: error,
      }
    );
  }

  const verifiedStatus = validateProviderStatus(identity, providerResponse, env);
  let client = serviceClient;
  if (!client) {
    try {
      client = createServiceClientImpl();
    } catch (cause) {
      throw new MidtransWebhookServiceError(
        "Service-role Supabase client tidak dapat dibuat",
        {
          code: "DATABASE_CLIENT_UNAVAILABLE",
          status: 503,
          retryable: true,
          cause,
        }
      );
    }
  }
  assertServiceClient(client);

  // Refund notifications bypass migration 013. They are reconciled using the
  // exact late-payment invoice and the verified Get Status API refund details.
  if (REFUND_STATUSES.has(verifiedStatus.transactionStatus)) {
    const record = await loadLateActionRecord(
      client,
      verifiedStatus.orderId,
      verifiedStatus.transactionId
    );

    if (!record || record.late_payment_action !== "refund") {
      return {
        processed: true,
        eventType: "refund",
        transactionStatus: verifiedStatus.transactionStatus,
        matched: false,
        refundConfirmed: false,
        ignored: true,
      };
    }

    const latePaymentAction = await runLatePaymentAction(
      processLatePaymentActionImpl,
      {
        orderId: verifiedStatus.orderId,
        transactionId: verifiedStatus.transactionId,
        paymentType: verifiedStatus.paymentType,
        verifiedStatus,
      },
      {
        env,
        serviceClient: client,
      },
      "Late promotion refund recovery gagal diproses"
    );

    const actionStatus = latePaymentAction.actionStatus ?? null;
    return {
      processed: true,
      eventType: "refund",
      transactionStatus: verifiedStatus.transactionStatus,
      matched: true,
      refundConfirmed:
        latePaymentAction.refundConfirmed === true || actionStatus === "succeeded",
      awaitingBankConfirmation:
        latePaymentAction.awaitingBankConfirmation === true,
      requiresManualReview:
        latePaymentAction.requiresManualReview === true ||
        actionStatus === "manual_required",
      latePaymentAction,
    };
  }

  const result = await persistVerifiedPaymentStatus(
    client,
    verifiedStatus,
    env,
    processLatePaymentActionImpl
  );

  if (
    verifiedStatus.transactionStatus === "cancel" &&
    result.paymentStatus === "cancelled"
  ) {
    const cancelResult = await reconcileLateCancel(client, verifiedStatus);
    return {
      ...result,
      providerPaymentType: verifiedStatus.paymentType,
      ...(cancelResult.matched ? { latePaymentAction: cancelResult } : {}),
    };
  }

  return {
    ...result,
    providerPaymentType: verifiedStatus.paymentType,
  };
}
