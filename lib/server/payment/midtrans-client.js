
const MIDTRANS_BASE_URLS = Object.freeze({
  sandbox: "https://app.sandbox.midtrans.com",
  production: "https://app.midtrans.com",
});

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_ORDER_ID_LENGTH = 50;
const MAX_IDEMPOTENCY_KEY_LENGTH = 46;
const MAX_TIMEOUT_MS = 60_000;
const MAX_EXPIRY_DAYS = 7;
const MAX_CALLBACK_URL_LENGTH = 255;

export class MidtransClientError extends Error {
  constructor(
    message,
    {
      code = "MIDTRANS_ERROR",
      status = 502,
      providerStatus = null,
      outcomeUnknown = false,
      cause,
    } = {}
  ) {
    super(message, { cause });

    this.name = "MidtransClientError";
    this.code = code;
    this.status = status;
    this.providerStatus = providerStatus;
    this.outcomeUnknown = outcomeUnknown;
  }
}

function getConfiguration(env = process.env) {
  const environment = String(
    env.MIDTRANS_ENVIRONMENT || "sandbox"
  )
    .trim()
    .toLowerCase();

  if (!Object.hasOwn(MIDTRANS_BASE_URLS, environment)) {
    throw new MidtransClientError(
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
    throw new MidtransClientError(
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
    baseUrl: MIDTRANS_BASE_URLS[environment],
  };
}

function validateOrderId(value) {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_ORDER_ID_LENGTH ||
    !/^[A-Za-z0-9._~-]+$/.test(value)
  ) {
    throw new MidtransClientError(
      "Order ID Midtrans tidak valid",
      {
        code: "INVALID_ORDER_ID",
        status: 400,
      }
    );
  }

  return value;
}

function validateIdempotencyKey(value) {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_IDEMPOTENCY_KEY_LENGTH ||
    !/^[A-Za-z0-9._~-]+$/.test(value)
  ) {
    throw new MidtransClientError(
      "Idempotency key Midtrans tidak valid",
      {
        code: "INVALID_IDEMPOTENCY_KEY",
        status: 400,
      }
    );
  }

  return value;
}

function validateGrossAmount(value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new MidtransClientError(
      "Gross amount harus berupa integer positif",
      {
        code: "INVALID_GROSS_AMOUNT",
        status: 400,
      }
    );
  }

  return value;
}

function formatMidtransStartTime(value = new Date()) {
  const date =
    value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new MidtransClientError(
      "Waktu mulai expiry tidak valid",
      {
        code: "INVALID_EXPIRY_START_TIME",
        status: 400,
      }
    );
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}:${values.second} +0700`;
}

function normalizeItemDetails(items, grossAmount) {
  if (items === undefined) {
    return undefined;
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new MidtransClientError(
      "Item details harus berupa array yang tidak kosong",
      {
        code: "INVALID_ITEM_DETAILS",
        status: 400,
      }
    );
  }

  let total = 0;

  const normalized = items.map((item) => {
    if (
      !item ||
      typeof item.id !== "string" ||
      !item.id.trim() ||
      typeof item.name !== "string" ||
      !item.name.trim() ||
      !Number.isSafeInteger(item.price) ||
      item.price <= 0 ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity <= 0
    ) {
      throw new MidtransClientError(
        "Format item details tidak valid",
        {
          code: "INVALID_ITEM_DETAILS",
          status: 400,
        }
      );
    }

    total += item.price * item.quantity;

    if (!Number.isSafeInteger(total)) {
      throw new MidtransClientError(
        "Total item details terlalu besar",
        {
          code: "INVALID_ITEM_DETAILS",
          status: 400,
        }
      );
    }

    return {
      id: item.id.trim(),
      price: item.price,
      quantity: item.quantity,
      name: item.name.trim(),
    };
  });

  if (total !== grossAmount) {
    throw new MidtransClientError(
      "Total item details harus sama dengan gross amount",
      {
        code: "ITEM_TOTAL_MISMATCH",
        status: 400,
      }
    );
  }

  return normalized;
}

function normalizeCustomerDetails(details) {
  if (details === undefined || details === null) {
    return undefined;
  }

  if (
    typeof details !== "object" ||
    Array.isArray(details)
  ) {
    throw new MidtransClientError(
      "Customer details tidak valid",
      {
        code: "INVALID_CUSTOMER_DETAILS",
        status: 400,
      }
    );
  }

  const normalized = {};

  for (const field of [
    "first_name",
    "last_name",
    "email",
    "phone",
  ]) {
    const value = details[field];

    if (value === undefined || value === null) {
      continue;
    }

    if (typeof value !== "string") {
      throw new MidtransClientError(
        `Customer field ${field} tidak valid`,
        {
          code: "INVALID_CUSTOMER_DETAILS",
          status: 400,
        }
      );
    }

    const trimmedValue = value.trim();

    if (trimmedValue) {
      normalized[field] = trimmedValue;
    }
  }

  return Object.keys(normalized).length > 0
    ? normalized
    : undefined;
}

function normalizeCallbacks(callbacks) {
  if (callbacks === undefined) {
    return undefined;
  }

  if (
    !callbacks ||
    typeof callbacks !== "object" ||
    Array.isArray(callbacks)
  ) {
    throw new MidtransClientError(
      "Callbacks transaksi tidak valid",
      {
        code: "INVALID_CALLBACKS",
        status: 400,
      }
    );
  }

  const unsupported = Object.keys(callbacks).filter(
    (key) => !["finish", "error"].includes(key)
  );

  if (unsupported.length > 0) {
    throw new MidtransClientError(
      `Callback transaksi tidak didukung: ${unsupported.join(", ")}`,
      {
        code: "INVALID_CALLBACKS",
        status: 400,
      }
    );
  }

  const normalized = {};

  for (const key of ["finish", "error"]) {
    const value = callbacks[key];

    if (value === undefined) {
      continue;
    }

    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > MAX_CALLBACK_URL_LENGTH
    ) {
      throw new MidtransClientError(
        `Callback ${key} tidak valid`,
        {
          code: "INVALID_CALLBACKS",
          status: 400,
        }
      );
    }

    let parsed;
    try {
      parsed = new URL(value.trim());
    } catch {
      throw new MidtransClientError(
        `Callback ${key} harus berupa URL absolut`,
        {
          code: "INVALID_CALLBACKS",
          status: 400,
        }
      );
    }

    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new MidtransClientError(
        `Callback ${key} harus menggunakan HTTP atau HTTPS`,
        {
          code: "INVALID_CALLBACKS",
          status: 400,
        }
      );
    }

    normalized[key] = parsed.toString();
  }

  if (Object.keys(normalized).length === 0) {
    throw new MidtransClientError(
      "Callbacks transaksi tidak berisi URL",
      {
        code: "INVALID_CALLBACKS",
        status: 400,
      }
    );
  }

  return normalized;
}

function validateRedirectUrl(value, environment) {
  if (typeof value !== "string" || !value.trim()) {
    throw new MidtransClientError(
      "Midtrans tidak mengembalikan redirect URL yang valid",
      {
        code: "INVALID_MIDTRANS_RESPONSE",
        status: 502,
        outcomeUnknown: true,
      }
    );
  }

  let redirectUrl;

  try {
    redirectUrl = new URL(value);
  } catch {
    throw new MidtransClientError(
      "Format redirect URL Midtrans tidak valid",
      {
        code: "INVALID_MIDTRANS_RESPONSE",
        status: 502,
        outcomeUnknown: true,
      }
    );
  }

  const expectedHost =
    environment === "sandbox"
      ? "app.sandbox.midtrans.com"
      : "app.midtrans.com";

  if (
    redirectUrl.protocol !== "https:" ||
    redirectUrl.hostname !== expectedHost
  ) {
    throw new MidtransClientError(
      "Host redirect URL tidak sesuai environment Midtrans",
      {
        code: "INVALID_MIDTRANS_RESPONSE",
        status: 502,
        outcomeUnknown: true,
      }
    );
  }

  return redirectUrl.toString();
}

export async function createSnapTransaction(
  input,
  {
    env = process.env,
    fetchImpl = globalThis.fetch,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = {}
) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) {
    throw new MidtransClientError(
      "Parameter transaksi tidak valid",
      {
        code: "INVALID_TRANSACTION",
        status: 400,
      }
    );
  }

  const configuration = getConfiguration(env);

  const orderId = validateOrderId(input.orderId);

  const idempotencyKey = validateIdempotencyKey(
    input.idempotencyKey
  );

  const grossAmount = validateGrossAmount(
    input.grossAmount
  );

  if (typeof fetchImpl !== "function") {
    throw new MidtransClientError(
      "Fetch API tidak tersedia",
      {
        code: "HTTP_CLIENT_UNAVAILABLE",
        status: 500,
      }
    );
  }

  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1000 ||
    timeoutMs > MAX_TIMEOUT_MS
  ) {
    throw new MidtransClientError(
      "Timeout request tidak valid",
      {
        code: "INVALID_TIMEOUT",
        status: 500,
      }
    );
  }

  const expiryStartTime = formatMidtransStartTime(
    input.expiryStartTime ?? new Date()
  );

  const itemDetails = normalizeItemDetails(
    input.itemDetails,
    grossAmount
  );

  const customerDetails = normalizeCustomerDetails(
    input.customerDetails
  );

  const callbacks = normalizeCallbacks(input.callbacks);

  const requestBody = {
    transaction_details: {
      order_id: orderId,
      gross_amount: grossAmount,
    },

    credit_card: {
      secure: true,
    },

    expiry: {
      start_time: expiryStartTime,
      duration: MAX_EXPIRY_DAYS,
      unit: "day",
    },

    page_expiry: {
      duration: MAX_EXPIRY_DAYS,
      unit: "day",
    },
  };

  if (itemDetails) {
    requestBody.item_details = itemDetails;
  }

  if (customerDetails) {
    requestBody.customer_details = customerDetails;
  }

  if (callbacks) {
    requestBody.callbacks = callbacks;
  }

  const authorization = Buffer.from(
    `${configuration.serverKey}:`,
    "utf8"
  ).toString("base64");

  let response;

  try {
    response = await fetchImpl(
      `${configuration.baseUrl}/snap/v1/transactions`,
      {
        method: "POST",

        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${authorization}`,
          "Idempotency-Key": idempotencyKey,
        },

        body: JSON.stringify(requestBody),

        signal: AbortSignal.timeout(timeoutMs),

        cache: "no-store",
      }
    );
  } catch (cause) {
    throw new MidtransClientError(
      "Tidak dapat memastikan hasil pembuatan transaksi Midtrans",
      {
        code: "MIDTRANS_NETWORK_ERROR",
        status: 502,
        outcomeUnknown: true,
        cause,
      }
    );
  }

  // HTTP 202 berarti request dengan idempotency key
  // yang sama masih diproses oleh Midtrans.
  if (response.status === 202) {
    throw new MidtransClientError(
      "Permintaan transaksi Midtrans masih diproses",
      {
        code: "MIDTRANS_REQUEST_IN_PROGRESS",
        status: 502,
        providerStatus: 202,
        outcomeUnknown: true,
      }
    );
  }

  let responseBody;

  try {
    responseBody = await response.json();
  } catch (cause) {
    throw new MidtransClientError(
      "Respons Midtrans bukan JSON yang valid",
      {
        code: "INVALID_MIDTRANS_RESPONSE",
        status: 502,
        providerStatus: response.status,
        outcomeUnknown:
          response.ok || response.status >= 500,
        cause,
      }
    );
  }

  if (!response.ok) {
    throw new MidtransClientError(
      response.status === 401
        ? "Autentikasi Midtrans gagal"
        : "Midtrans gagal membuat transaksi",
      {
        code:
          response.status === 401
            ? "MIDTRANS_AUTH_FAILED"
            : "MIDTRANS_REQUEST_FAILED",

        status: 502,
        providerStatus: response.status,
        outcomeUnknown: response.status >= 500,
      }
    );
  }

  if (
    typeof responseBody?.token !== "string" ||
    !responseBody.token.trim()
  ) {
    throw new MidtransClientError(
      "Midtrans tidak mengembalikan Snap token",
      {
        code: "INVALID_MIDTRANS_RESPONSE",
        status: 502,
        providerStatus: response.status,
        outcomeUnknown: true,
      }
    );
  }

  const redirectUrl = validateRedirectUrl(
    responseBody.redirect_url,
    configuration.environment
  );

  return {
    orderId,
    token: responseBody.token,
    redirectUrl,
    environment: configuration.environment,
  };
}
