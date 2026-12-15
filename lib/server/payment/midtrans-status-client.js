
const MIDTRANS_STATUS_BASE_URLS = Object.freeze({
  sandbox: "https://api.sandbox.midtrans.com",
  production: "https://api.midtrans.com",
});

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_TIMEOUT_MS = 60_000;
const MAX_TRANSACTION_IDENTIFIER_LENGTH = 128;

export class MidtransStatusClientError extends Error {
  constructor(
    message,
    {
      code = "MIDTRANS_STATUS_ERROR",
      status = 502,
      providerStatus = null,
      retryable = false,
      outcomeUnknown = false,
      cause,
    } = {}
  ) {
    super(message, { cause });

    this.name = "MidtransStatusClientError";
    this.code = code;
    this.status = status;
    this.providerStatus = providerStatus;
    this.retryable = retryable;
    this.outcomeUnknown = outcomeUnknown;
  }
}

function getConfiguration(env = process.env) {
  const environment = String(
    env.MIDTRANS_ENVIRONMENT || "sandbox"
  )
    .trim()
    .toLowerCase();

  if (!Object.hasOwn(MIDTRANS_STATUS_BASE_URLS, environment)) {
    throw new MidtransStatusClientError(
      "Konfigurasi environment Midtrans tidak valid",
      {
        code: "MIDTRANS_CONFIG_ERROR",
        status: 500,
      }
    );
  }

  const serverKey = String(
    env.MIDTRANS_SERVER_KEY || ""
  ).trim();

  if (!serverKey) {
    throw new MidtransStatusClientError(
      "MIDTRANS_SERVER_KEY belum dikonfigurasi",
      {
        code: "MIDTRANS_CONFIG_ERROR",
        status: 500,
      }
    );
  }

  return {
    environment,
    serverKey,
    baseUrl: MIDTRANS_STATUS_BASE_URLS[environment],
  };
}

function validateTransactionIdentifier(value) {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_TRANSACTION_IDENTIFIER_LENGTH ||
    value !== value.trim() ||
    !/^[A-Za-z0-9._~-]+$/.test(value)
  ) {
    throw new MidtransStatusClientError(
      "Transaction ID Midtrans tidak valid",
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
    throw new MidtransStatusClientError(
      "Timeout request Midtrans tidak valid",
      {
        code: "INVALID_TIMEOUT",
        status: 500,
      }
    );
  }

  return timeoutMs;
}

function createAuthorizationHeader(serverKey) {
  const credentials = Buffer.from(
    `${serverKey}:`,
    "utf8"
  ).toString("base64");

  return `Basic ${credentials}`;
}

async function parseResponseBody(response) {
  let responseText;

  try {
    responseText = await response.text();
  } catch (cause) {
    throw new MidtransStatusClientError(
      "Tidak dapat membaca respons Status API Midtrans",
      {
        code: "MIDTRANS_INVALID_STATUS_RESPONSE",
        status: 502,
        providerStatus: response.status,
        retryable: true,
        outcomeUnknown: true,
        cause,
      }
    );
  }

  try {
    return JSON.parse(responseText);
  } catch (cause) {
    if (!response.ok) {
      return null;
    }

    throw new MidtransStatusClientError(
      "Respons Status API Midtrans bukan JSON yang valid",
      {
        code: "MIDTRANS_INVALID_STATUS_RESPONSE",
        status: 502,
        providerStatus: response.status,
        retryable: true,
        outcomeUnknown: true,
        cause,
      }
    );
  }
}

function mapProviderError(response, body) {
  if (response.status === 404) {
    return new MidtransStatusClientError(
      "Transaksi belum ditemukan pada Midtrans",
      {
        code: "MIDTRANS_TRANSACTION_NOT_FOUND",
        status: 503,
        providerStatus: 404,
        retryable: true,
        outcomeUnknown: true,
      }
    );
  }

  if ([401, 403].includes(response.status)) {
    return new MidtransStatusClientError(
      "Midtrans menolak autentikasi atau permission Status API",
      {
        code: "MIDTRANS_STATUS_AUTH_FAILED",
        status: 503,
        providerStatus: response.status,
        retryable: true,
        outcomeUnknown: false,
      }
    );
  }

  const retryable =
    response.status === 408 ||
    response.status === 409 ||
    response.status === 425 ||
    response.status === 429 ||
    response.status >= 500;

  return new MidtransStatusClientError(
    "Midtrans gagal mengembalikan status transaksi",
    {
      code: "MIDTRANS_STATUS_REQUEST_FAILED",
      status: retryable ? 503 : 502,
      providerStatus: response.status,
      retryable,
      outcomeUnknown: retryable,
      cause: body?.status_message
        ? new Error(String(body.status_message).slice(0, 300))
        : undefined,
    }
  );
}

/**
 * Mengambil status transaksi langsung dari Midtrans Core API.
 *
 * Parameter identifier dapat berupa:
 * - transaction_id
 * - order_id
 *
 * Untuk webhook Bite N Byte, gunakan transaction_id dari notifikasi.
 * Ini juga mendukung metode yang mensyaratkan lookup menggunakan transaction ID.
 *
 * Hasil fungsi belum dianggap valid untuk memperbarui database.
 * Webhook service tetap harus memeriksa merchant_id, order_id,
 * transaction_id, gross_amount, currency, dan status response.
 */
export async function getMidtransTransactionStatus(
  identifier,
  {
    env = process.env,
    fetchImpl = globalThis.fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = {}
) {
  const configuration = getConfiguration(env);

  const transactionIdentifier =
    validateTransactionIdentifier(identifier);

  validateTimeout(timeoutMs);

  if (typeof fetchImpl !== "function") {
    throw new MidtransStatusClientError(
      "Fetch API tidak tersedia",
      {
        code: "HTTP_CLIENT_UNAVAILABLE",
        status: 500,
      }
    );
  }

  const url =
    `${configuration.baseUrl}/v2/` +
    `${encodeURIComponent(transactionIdentifier)}/status`;

  let response;

  try {
    response = await fetchImpl(url, {
      method: "GET",

      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: createAuthorizationHeader(
          configuration.serverKey
        ),
      },

      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (cause) {
    throw new MidtransStatusClientError(
      "Tidak dapat memastikan status transaksi dari Midtrans",
      {
        code: "MIDTRANS_STATUS_NETWORK_ERROR",
        status: 503,
        retryable: true,
        outcomeUnknown: true,
        cause,
      }
    );
  }

  const responseBody = await parseResponseBody(response);

  if (!response.ok) {
    throw mapProviderError(response, responseBody);
  }

  if (
    !responseBody ||
    typeof responseBody !== "object" ||
    Array.isArray(responseBody)
  ) {
    throw new MidtransStatusClientError(
      "Format respons Status API Midtrans tidak valid",
      {
        code: "MIDTRANS_INVALID_STATUS_RESPONSE",
        status: 502,
        providerStatus: response.status,
        retryable: true,
        outcomeUnknown: true,
      }
    );
  }

  return responseBody;
}
