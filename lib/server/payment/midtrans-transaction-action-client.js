const MIDTRANS_API_BASE_URLS = Object.freeze({
  sandbox: "https://api.sandbox.midtrans.com",
  production: "https://api.midtrans.com",
});

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 60_000;
const MAX_IDENTIFIER_LENGTH = 128;
const MAX_REFUND_KEY_LENGTH = 128;
const MAX_REASON_LENGTH = 255;

export class MidtransTransactionActionError extends Error {
  constructor(
    message,
    {
      code = "MIDTRANS_TRANSACTION_ACTION_ERROR",
      status = 500,
      retryable = false,
      outcomeUnknown = false,
      providerStatus = null,
      cause,
    } = {}
  ) {
    super(message, { cause });

    this.name = "MidtransTransactionActionError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.outcomeUnknown = outcomeUnknown;
    this.providerStatus = providerStatus;
  }
}

function getConfiguration(env) {
  const environment = (
    env.MIDTRANS_ENVIRONMENT ?? "sandbox"
  )
    .trim()
    .toLowerCase();

  if (!Object.hasOwn(MIDTRANS_API_BASE_URLS, environment)) {
    throw new MidtransTransactionActionError(
      "Environment Midtrans tidak valid",
      {
        code: "INVALID_MIDTRANS_ENVIRONMENT",
        status: 500,
      }
    );
  }

  const serverKey = env.MIDTRANS_SERVER_KEY;

  if (
    typeof serverKey !== "string" ||
    serverKey.trim().length === 0
  ) {
    throw new MidtransTransactionActionError(
      "Midtrans Server Key belum dikonfigurasi",
      {
        code: "MIDTRANS_SERVER_KEY_MISSING",
        status: 500,
      }
    );
  }

  return {
    baseUrl: MIDTRANS_API_BASE_URLS[environment],
    serverKey,
  };
}

function validateIdentifier(value) {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_IDENTIFIER_LENGTH ||
    value.trim() !== value ||
    !/^[a-zA-Z0-9._~-]+$/.test(value)
  ) {
    throw new MidtransTransactionActionError(
      "Transaction identifier tidak valid",
      {
        code: "INVALID_TRANSACTION_IDENTIFIER",
        status: 400,
      }
    );
  }

  return value;
}

function validateTimeout(timeoutMs) {
  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1000 ||
    timeoutMs > MAX_TIMEOUT_MS
  ) {
    throw new MidtransTransactionActionError(
      "Timeout request tidak valid",
      {
        code: "INVALID_TIMEOUT",
        status: 500,
      }
    );
  }
}

function validateRefundInput({ refundKey, reason }) {
  if (
    typeof refundKey !== "string" ||
    refundKey.length === 0 ||
    refundKey.length > MAX_REFUND_KEY_LENGTH ||
    !/^[a-zA-Z0-9_-]+$/.test(refundKey)
  ) {
    throw new MidtransTransactionActionError(
      "Refund key tidak valid",
      {
        code: "INVALID_REFUND_KEY",
        status: 400,
      }
    );
  }

  if (
    typeof reason !== "string" ||
    reason.trim().length === 0 ||
    reason.length > MAX_REASON_LENGTH
  ) {
    throw new MidtransTransactionActionError(
      "Alasan refund tidak valid",
      {
        code: "INVALID_REFUND_REASON",
        status: 400,
      }
    );
  }
}

async function executeTransactionAction(
  identifier,
  action,
  {
    body,
    env = process.env,
    fetchImpl = globalThis.fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = {}
) {
  const transactionIdentifier = validateIdentifier(identifier);

  if (typeof fetchImpl !== "function") {
    throw new MidtransTransactionActionError(
      "Fetch API tidak tersedia",
      {
        code: "FETCH_UNAVAILABLE",
        status: 500,
      }
    );
  }

  validateTimeout(timeoutMs);

  const configuration = getConfiguration(env);

  const authorization = Buffer.from(
    `${configuration.serverKey}:`,
    "utf8"
  ).toString("base64");

  const hasBody = body !== undefined;

  let response;

  try {
    response = await fetchImpl(
      `${configuration.baseUrl}/v2/${encodeURIComponent(
        transactionIdentifier
      )}/${action}`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Basic ${authorization}`,
          ...(hasBody
            ? { "Content-Type": "application/json" }
            : {}),
        },
        ...(hasBody
          ? { body: JSON.stringify(body) }
          : {}),
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      }
    );
  } catch (cause) {
    throw new MidtransTransactionActionError(
      "Hasil permintaan transaksi Midtrans belum dapat dipastikan",
      {
        code: "MIDTRANS_ACTION_OUTCOME_UNKNOWN",
        status: 503,
        retryable: true,
        outcomeUnknown: true,
        cause,
      }
    );
  }

  let payload;

  try {
    payload = await response.json();
  } catch (cause) {
    throw new MidtransTransactionActionError(
      "Respons transaksi Midtrans bukan JSON yang valid",
      {
        code: "MIDTRANS_INVALID_RESPONSE",
        status: 503,
        retryable: true,
        outcomeUnknown: true,
        providerStatus: response.status,
        cause,
      }
    );
  }

  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    throw new MidtransTransactionActionError(
      "Format respons transaksi Midtrans tidak valid",
      {
        code: "MIDTRANS_INVALID_RESPONSE",
        status: 503,
        retryable: true,
        outcomeUnknown: true,
        providerStatus: response.status,
      }
    );
  }

  const providerStatusCode = String(
    payload.status_code ?? ""
  );

  if (
    !response.ok ||
    !providerStatusCode.startsWith("2")
  ) {
    const duplicateRefund =
      action === "refund" &&
      (
        response.status === 406 ||
        providerStatusCode === "406"
      );

    const retryable =
      response.status >= 500 ||
      duplicateRefund;

    throw new MidtransTransactionActionError(
      duplicateRefund
        ? "Refund key sudah pernah digunakan; status refund harus direkonsiliasi"
        : "Midtrans menolak permintaan transaksi",
      {
        code: duplicateRefund
          ? "MIDTRANS_DUPLICATE_REFUND_KEY"
          : action === "refund"
            ? "MIDTRANS_REFUND_REJECTED"
            : "MIDTRANS_CANCEL_REJECTED",
        status: retryable ? 503 : 400,
        retryable,
        outcomeUnknown: duplicateRefund || response.status >= 500,
        providerStatus: response.status,
      }
    );
  }

  return payload;
}

/**
 * Mengajukan full refund untuk transaksi yang sudah settlement.
 *
 * Refund key harus stabil untuk retry atas permintaan yang sama.
 * Fungsi ini tidak menganggap respons awal sebagai konfirmasi uang
 * sudah diterima kembali oleh pelanggan.
 */
export async function requestMidtransRefund(
  transactionIdentifier,
  {
    refundKey,
    reason,
  },
  options = {}
) {
  validateRefundInput({ refundKey, reason });

  return executeTransactionAction(
    transactionIdentifier,
    "refund",
    {
      ...options,
      body: {
        refund_key: refundKey,
        reason: reason.trim(),
      },
    }
  );
}

/**
 * Membatalkan transaksi yang masih memenuhi syarat Cancel API.
 */
export async function cancelMidtransTransaction(
  transactionIdentifier,
  options = {}
) {
  return executeTransactionAction(
    transactionIdentifier,
    "cancel",
    options
  );
}
