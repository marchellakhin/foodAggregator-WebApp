
import {
  createHash,
  timingSafeEqual,
} from "node:crypto";

const SIGNATURE_SECRET_ENV = "MIDTRANS_SIGNATURE_SECRET_KEY";
const PREVIOUS_SIGNATURE_SECRET_ENV =
  "MIDTRANS_PREVIOUS_SIGNATURE_SECRET_KEY";

const SHA512_HEX_PATTERN = /^[a-f0-9]{128}$/i;

export class MidtransSignatureError extends Error {
  constructor(
    message,
    {
      code = "MIDTRANS_SIGNATURE_ERROR",
      status = 400,
      cause,
    } = {}
  ) {
    super(message, { cause });

    this.name = "MidtransSignatureError";
    this.code = code;
    this.status = status;
  }
}

function getSignatureSecrets(env) {
  const currentSecret = env[SIGNATURE_SECRET_ENV];

  if (
    typeof currentSecret !== "string" ||
    !currentSecret.trim()
  ) {
    throw new MidtransSignatureError(
      `${SIGNATURE_SECRET_ENV} belum dikonfigurasi`,
      {
        code: "MIDTRANS_SIGNATURE_CONFIG_ERROR",
        status: 500,
      }
    );
  }

  const previousSecret =
    env[PREVIOUS_SIGNATURE_SECRET_ENV];

  if (
    previousSecret !== undefined &&
    typeof previousSecret !== "string"
  ) {
    throw new MidtransSignatureError(
      `${PREVIOUS_SIGNATURE_SECRET_ENV} harus berupa string`,
      {
        code: "MIDTRANS_SIGNATURE_CONFIG_ERROR",
        status: 500,
      }
    );
  }

  const secrets = [
    currentSecret.trim(),
    ...(previousSecret?.trim()
      ? [previousSecret.trim()]
      : []),
  ];

  return [...new Set(secrets)];
}

function readSignatureField(notification, field) {
  const value = notification[field];

  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.trim().length === 0
  ) {
    throw new MidtransSignatureError(
      `Field notifikasi ${field} tidak valid`,
      {
        code: "INVALID_NOTIFICATION_SIGNATURE_INPUT",
        status: 400,
      }
    );
  }

  // Do not trim or normalize the value.
  // Midtrans signature calculation uses the exact original payload value.
  return value;
}

function createExpectedSignature({
  orderId,
  statusCode,
  grossAmount,
  secret,
}) {
  const signatureInput =
    orderId +
    statusCode +
    grossAmount +
    secret;

  return createHash("sha512")
    .update(signatureInput, "utf8")
    .digest();
}

/**
 * Memverifikasi signature HTTP notification Midtrans.
 *
 * Rumus:
 * SHA512(order_id + status_code + gross_amount + SignatureSecretKey)
 *
 * Signature Secret Key harus disimpan di server environment.
 * Previous key bersifat opsional dan hanya digunakan selama rotasi key.
 *
 * Mengembalikan:
 * - true: signature cocok dengan salah satu secret aktif.
 * - false: signature tidak cocok atau format signature tidak valid.
 *
 * Melempar MidtransSignatureError jika payload atau konfigurasi tidak valid.
 */
export function verifyMidtransNotificationSignature(
  notification,
  {
    env = process.env,
  } = {}
) {
  if (
    !notification ||
    typeof notification !== "object" ||
    Array.isArray(notification)
  ) {
    throw new MidtransSignatureError(
      "Payload notifikasi Midtrans tidak valid",
      {
        code: "INVALID_NOTIFICATION_SIGNATURE_INPUT",
        status: 400,
      }
    );
  }

  const orderId = readSignatureField(
    notification,
    "order_id"
  );

  const statusCode = readSignatureField(
    notification,
    "status_code"
  );

  // Keep the exact string representation supplied by Midtrans.
  // Never parse this value into Number before calculating the signature.
  const grossAmount = readSignatureField(
    notification,
    "gross_amount"
  );

  const receivedSignature = notification.signature_key;

  if (
    typeof receivedSignature !== "string" ||
    !SHA512_HEX_PATTERN.test(receivedSignature)
  ) {
    return false;
  }

  const secrets = getSignatureSecrets(env);

  const receivedDigest = Buffer.from(
    receivedSignature,
    "hex"
  );

  let signatureMatches = false;

  // Evaluate every configured secret so rotation does not disclose
  // which key matched through short-circuit comparison.
  for (const secret of secrets) {
    const expectedDigest = createExpectedSignature({
      orderId,
      statusCode,
      grossAmount,
      secret,
    });

    const matches = timingSafeEqual(
      expectedDigest,
      receivedDigest
    );

    signatureMatches = matches || signatureMatches;
  }

  return signatureMatches;
}
