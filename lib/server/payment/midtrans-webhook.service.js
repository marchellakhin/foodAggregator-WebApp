
import { createServiceClient } from "../../supabase/service.js";

import {
  getMidtransTransactionStatus,
  MidtransStatusClientError,
} from "./midtrans-status-client.js";

import {
  verifyMidtransNotificationSignature,
  MidtransSignatureError,
} from "./midtrans-signature.js";

const SUPPORTED_TRANSACTION_STATUSES = new Set([
  "pending",
  "authorize",
  "capture",
  "settlement",
  "deny",
  "cancel",
  "expire",
  "failure",
]);

const SUPPORTED_FRAUD_STATUSES = new Set([
  "accept",
  "challenge",
  "deny",
]);

const SUCCESS_STATUS_CODES = new Set(["200", "201"]);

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

function requiredString(value, fieldName) {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.trim().length === 0
  ) {
    throw new MidtransWebhookServiceError(
      `Field ${fieldName} tidak valid`,
      {
        code: "INVALID_NOTIFICATION_PAYLOAD",
        status: 400,
      }
    );
  }

  return value;
}

/**
 * Parse gross_amount as an integer IDR amount without floating-point math.
 * Fractional IDR amounts are rejected because promotion prices use integer IDR.
 */
function parseIdrAmount(value, fieldName) {
  if (typeof value !== "string") {
    throw new MidtransWebhookServiceError(
      `Nominal ${fieldName} harus berupa string`,
      {
        code: "INVALID_NOTIFICATION_AMOUNT",
        status: 400,
      }
    );
  }

  const match = value.match(
    /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/
  );

  if (!match) {
    throw new MidtransWebhookServiceError(
      `Format nominal ${fieldName} tidak valid`,
      {
        code: "INVALID_NOTIFICATION_AMOUNT",
        status: 400,
      }
    );
  }

  const whole = BigInt(match[1]);
  const fraction = BigInt(
    (match[2] ?? "").padEnd(2, "0")
  );

  const amountInMinorUnits = whole * 100n + fraction;

  if (
    amountInMinorUnits <= 0n ||
    amountInMinorUnits % 100n !== 0n
  ) {
    throw new MidtransWebhookServiceError(
      `Nominal ${fieldName} bukan nominal IDR bulat yang valid`,
      {
        code: "INVALID_NOTIFICATION_AMOUNT",
        status: 400,
      }
    );
  }

  const amount = amountInMinorUnits / 100n;

  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new MidtransWebhookServiceError(
      `Nominal ${fieldName} melebihi batas yang didukung`,
      {
        code: "INVALID_NOTIFICATION_AMOUNT",
        status: 400,
      }
    );
  }

  return Number(amount);
}

function normalizeTransactionStatus(value, fieldName) {
  const status = requiredString(value, fieldName)
    .trim()
    .toLowerCase();

  if (!SUPPORTED_TRANSACTION_STATUSES.has(status)) {
    throw new MidtransWebhookServiceError(
      "Status transaksi Midtrans belum didukung oleh payment processor",
      {
        code: "UNSUPPORTED_TRANSACTION_STATUS",
        status: 503,
        retryable: true,
      }
    );
  }

  return status;
}

function normalizeFraudStatus(value) {
  if (
    value === undefined ||
    value === null ||
    value === ""
  ) {
    return null;
  }

  const fraudStatus = requiredString(
    value,
    "fraud_status"
  )
    .trim()
    .toLowerCase();

  if (!SUPPORTED_FRAUD_STATUSES.has(fraudStatus)) {
    throw new MidtransWebhookServiceError(
      "Fraud status dari Midtrans tidak dikenal",
      {
        code: "UNSUPPORTED_FRAUD_STATUS",
        status: 503,
        retryable: true,
      }
    );
  }

  return fraudStatus;
}

/**
 * Midtrans timestamps without an explicit timezone use GMT+7.
 */
function parseMidtransTimestamp(value) {
  if (
    typeof value !== "string" ||
    value.trim().length === 0
  ) {
    return null;
  }

  const normalized = value.trim();

  const localMatch = normalized.match(
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/
  );

  const date = localMatch
    ? new Date(
        `${localMatch[1]}T${localMatch[2]}+07:00`
      )
    : new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

function validateNotificationIdentity(notification) {
  const orderId = requiredString(
    notification.order_id,
    "order_id"
  );

  const transactionId = requiredString(
    notification.transaction_id,
    "transaction_id"
  );

  const merchantId = requiredString(
    notification.merchant_id,
    "merchant_id"
  );

  const statusCode = requiredString(
    notification.status_code,
    "status_code"
  );

  const grossAmount = notification.gross_amount;

  const currency =
    notification.currency === undefined ||
    notification.currency === null
      ? null
      : requiredString(
          notification.currency,
          "currency"
        )
          .trim()
          .toUpperCase();

  const amount = parseIdrAmount(
    grossAmount,
    "notification"
  );

  return {
    orderId,
    transactionId,
    merchantId,
    statusCode,
    grossAmount,
    amount,
    currency,
  };
}

function validateExpectedMerchantId(
  notificationMerchantId,
  statusMerchantId,
  env
) {
  const expectedMerchantId = String(
    env.MIDTRANS_MERCHANT_ID || ""
  ).trim();

  if (!expectedMerchantId) {
    throw new MidtransWebhookServiceError(
      "MIDTRANS_MERCHANT_ID belum dikonfigurasi",
      {
        code: "MIDTRANS_WEBHOOK_CONFIG_ERROR",
        status: 500,
      }
    );
  }

  if (
    notificationMerchantId !== expectedMerchantId ||
    statusMerchantId !== expectedMerchantId
  ) {
    throw new MidtransWebhookServiceError(
      "Merchant ID transaksi tidak sesuai konfigurasi",
      {
        code: "MIDTRANS_MERCHANT_MISMATCH",
        status: 401,
      }
    );
  }
}

function validateProviderStatusResponse(
  notificationIdentity,
  providerResponse,
  env
) {
  if (
    !providerResponse ||
    typeof providerResponse !== "object" ||
    Array.isArray(providerResponse)
  ) {
    throw new MidtransWebhookServiceError(
      "Status API Midtrans mengembalikan response tidak valid",
      {
        code: "INVALID_MIDTRANS_STATUS_RESPONSE",
        status: 503,
        retryable: true,
      }
    );
  }

  const providerStatusCode = String(
    providerResponse.status_code ?? ""
  );

  if (!SUCCESS_STATUS_CODES.has(providerStatusCode)) {
    throw new MidtransWebhookServiceError(
      "Midtrans belum mengonfirmasi transaksi",
      {
        code: "MIDTRANS_STATUS_NOT_CONFIRMED",
        status: 503,
        retryable: true,
      }
    );
  }

  const providerOrderId = requiredString(
    providerResponse.order_id,
    "status.order_id"
  );

  const providerTransactionId = requiredString(
    providerResponse.transaction_id,
    "status.transaction_id"
  );

  const providerMerchantId = requiredString(
    providerResponse.merchant_id,
    "status.merchant_id"
  );

  const providerGrossAmount = requiredString(
    providerResponse.gross_amount,
    "status.gross_amount"
  );

  const providerCurrency = requiredString(
    providerResponse.currency,
    "status.currency"
  )
    .trim()
    .toUpperCase();

  const providerAmount = parseIdrAmount(
    providerGrossAmount,
    "status API"
  );

  if (
    providerOrderId !== notificationIdentity.orderId ||
    providerTransactionId !== notificationIdentity.transactionId
  ) {
    throw new MidtransWebhookServiceError(
      "Identitas transaksi dari Status API tidak cocok dengan notifikasi",
      {
        code: "MIDTRANS_TRANSACTION_IDENTITY_MISMATCH",
        status: 401,
      }
    );
  }

  if (providerAmount !== notificationIdentity.amount) {
    throw new MidtransWebhookServiceError(
      "Nominal Status API tidak cocok dengan notifikasi",
      {
        code: "MIDTRANS_AMOUNT_MISMATCH",
        status: 400,
      }
    );
  }

  if (
    notificationIdentity.currency !== null &&
    providerCurrency !== notificationIdentity.currency
  ) {
    throw new MidtransWebhookServiceError(
      "Currency Status API tidak cocok dengan notifikasi",
      {
        code: "MIDTRANS_CURRENCY_MISMATCH",
        status: 400,
      }
    );
  }

  if (providerCurrency !== "IDR") {
    throw new MidtransWebhookServiceError(
      "Payment processor saat ini hanya mendukung IDR",
      {
        code: "UNSUPPORTED_CURRENCY",
        status: 400,
      }
    );
  }

  validateExpectedMerchantId(
    notificationIdentity.merchantId,
    providerMerchantId,
    env
  );

  const transactionStatus = normalizeTransactionStatus(
    providerResponse.transaction_status,
    "status.transaction_status"
  );

  const fraudStatus = normalizeFraudStatus(
    providerResponse.fraud_status
  );

  return {
    orderId: providerOrderId,
    transactionId: providerTransactionId,
    transactionStatus,
    fraudStatus,
    grossAmount: providerGrossAmount,
    currency: providerCurrency,

    paidAt:
      transactionStatus === "settlement"
        ? parseMidtransTimestamp(
            providerResponse.settlement_time
          )
        : null,

    providerEventAt:
      parseMidtransTimestamp(
        providerResponse.settlement_time
      ) ??
      parseMidtransTimestamp(
        providerResponse.transaction_time
      ),
  };
}

function assertServiceClient(client) {
  if (
    !client ||
    typeof client.rpc !== "function"
  ) {
    throw new MidtransWebhookServiceError(
      "Service-role Supabase client tidak tersedia",
      {
        code: "DATABASE_CLIENT_UNAVAILABLE",
        status: 500,
      }
    );
  }
}

function mapRpcResult(data) {
  const result = Array.isArray(data)
    ? data[0]
    : data;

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
    throw new MidtransWebhookServiceError(
      "RPC payment notification mengembalikan hasil yang tidak valid",
      {
        code: "INVALID_PAYMENT_PROCESSING_RESULT",
        status: 503,
        retryable: true,
      }
    );
  }

  return {
    processed: result.processed,
    duplicate: result.duplicate,
    stale: result.stale,
    invoiceId: result.invoiceId,
    submissionId: result.submissionId,
    paymentStatus: result.paymentStatus,
    providerTransactionStatus:
      result.providerTransactionStatus ?? null,
  };
}

/**
 * Processes a Midtrans notification.
 *
 * Sequence:
 * 1. Validate the notification payload.
 * 2. Verify signature_key.
 * 3. Verify the configured merchant identity.
 * 4. Fetch the latest transaction status using transaction_id.
 * 5. Compare order, transaction ID, merchant, amount, and currency.
 * 6. Persist the provider status using the service-role atomic RPC.
 *
 * The notification transaction_status is validated but is not used
 * to update the database. Get Status API is the source of truth.
 */
export async function processMidtransWebhookNotification(
  notification,
  {
    env = process.env,
    verifySignatureImpl =
      verifyMidtransNotificationSignature,
    getTransactionStatusImpl =
      getMidtransTransactionStatus,
    createServiceClientImpl =
      createServiceClient,
    serviceClient = null,
  } = {}
) {
  if (
    !notification ||
    typeof notification !== "object" ||
    Array.isArray(notification)
  ) {
    throw new MidtransWebhookServiceError(
      "Payload notifikasi Midtrans tidak valid",
      {
        code: "INVALID_NOTIFICATION_PAYLOAD",
        status: 400,
      }
    );
  }

  if (typeof verifySignatureImpl !== "function") {
    throw new MidtransWebhookServiceError(
      "Signature verifier tidak tersedia",
      {
        code: "SIGNATURE_VERIFIER_UNAVAILABLE",
        status: 500,
      }
    );
  }

  if (typeof getTransactionStatusImpl !== "function") {
    throw new MidtransWebhookServiceError(
      "Midtrans Status Client tidak tersedia",
      {
        code: "MIDTRANS_STATUS_CLIENT_UNAVAILABLE",
        status: 500,
      }
    );
  }

  const identity = validateNotificationIdentity(
    notification
  );

  normalizeTransactionStatus(
    notification.transaction_status,
    "transaction_status"
  );

  // Verify signature before calling Midtrans or Supabase.
  let signatureValid;

  try {
    signatureValid = verifySignatureImpl(
      notification,
      { env }
    );
  } catch (error) {
    if (error instanceof MidtransSignatureError) {
      throw new MidtransWebhookServiceError(
        error.message,
        {
          code: error.code,
          status: error.status,
          cause: error,
        }
      );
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
    throw new MidtransWebhookServiceError(
      "Signature notifikasi Midtrans tidak valid",
      {
        code: "INVALID_MIDTRANS_SIGNATURE",
        status: 401,
      }
    );
  }

  const expectedMerchantId = String(
    env.MIDTRANS_MERCHANT_ID || ""
  ).trim();

  if (!expectedMerchantId) {
    throw new MidtransWebhookServiceError(
      "MIDTRANS_MERCHANT_ID belum dikonfigurasi",
      {
        code: "MIDTRANS_WEBHOOK_CONFIG_ERROR",
        status: 500,
      }
    );
  }

  if (identity.merchantId !== expectedMerchantId) {
    throw new MidtransWebhookServiceError(
      "Merchant ID notifikasi tidak sesuai konfigurasi",
      {
        code: "MIDTRANS_MERCHANT_MISMATCH",
        status: 401,
      }
    );
  }

  let providerResponse;

  try {
    providerResponse = await getTransactionStatusImpl(
      identity.transactionId,
      { env }
    );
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

  const verifiedStatus = validateProviderStatusResponse(
    identity,
    providerResponse,
    env
  );

  let trustedClient = serviceClient;

  if (!trustedClient) {
    try {
      trustedClient = createServiceClientImpl();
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

  assertServiceClient(trustedClient);

  let rpcResponse;

  try {
    rpcResponse = await trustedClient.rpc(
      "process_midtrans_payment_notification",
      {
        p_order_id: verifiedStatus.orderId,
        p_transaction_id: verifiedStatus.transactionId,
        p_transaction_status:
          verifiedStatus.transactionStatus,
        p_fraud_status: verifiedStatus.fraudStatus,
        p_gross_amount: verifiedStatus.grossAmount,
        p_currency: verifiedStatus.currency,
        p_paid_at: verifiedStatus.paidAt,
        p_provider_event_at:
          verifiedStatus.providerEventAt,
      }
    );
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

  return mapRpcResult(rpcResponse?.data);
}
