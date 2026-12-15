import { Resend } from "resend";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class EmailAdapterError extends Error {
  constructor(message, {
    code = "EMAIL_SEND_FAILED",
    status = 502,
    retryable = true,
    cause,
  } = {}) {
    super(message);
    this.name = "EmailAdapterError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;

    if (cause) {
      this.cause = cause;
    }
  }
}

function assertText(value, field) {
  if (typeof value !== "string" || !value.trim()) {
    throw new EmailAdapterError(
      `${field} wajib diisi`,
      {
        code: "INVALID_EMAIL_INPUT",
        status: 400,
        retryable: false,
      }
    );
  }

  return value.trim();
}

function normalizeRecipients(value) {
  const recipients = Array.isArray(value) ? value : [value];

  if (recipients.length === 0) {
    throw new EmailAdapterError(
      "Penerima email wajib diisi",
      {
        code: "INVALID_EMAIL_RECIPIENT",
        status: 400,
        retryable: false,
      }
    );
  }

  return recipients.map((recipient) => {
    const email = assertText(recipient, "Recipient");

    if (!EMAIL_PATTERN.test(email)) {
      throw new EmailAdapterError(
        "Format alamat email penerima tidak valid",
        {
          code: "INVALID_EMAIL_RECIPIENT",
          status: 400,
          retryable: false,
        }
      );
    }

    return email;
  });
}

function mapProviderError(error) {
  const statusCode = Number(error?.statusCode ?? error?.status ?? 502);
  const errorMessage = String(error?.message ?? "");

  const isInvalidIdempotency =
    errorMessage.toLowerCase().includes("invalid_idempotent_request") ||
    errorMessage.toLowerCase().includes("invalid_idempotency_key");

  const retryable =
    !isInvalidIdempotency &&
    (
      statusCode === 408 ||
      statusCode === 409 ||
      statusCode === 429 ||
      statusCode >= 500 ||
      !Number.isFinite(statusCode)
    );

  return new EmailAdapterError(
    "Provider gagal mengirim email",
    {
      code: "EMAIL_PROVIDER_FAILED",
      status: Number.isFinite(statusCode) ? statusCode : 502,
      retryable,
      cause: error,
    }
  );
}

/**
 * Membuat adapter pengiriman email menggunakan Resend.
 *
 * resendClient dapat diinjeksi untuk unit testing tanpa request jaringan.
 * API key dan alamat pengirim diambil dari environment jika tidak diberikan.
 */
export function createResendEmailAdapter({
  apiKey = process.env.RESEND_API_KEY,
  from = process.env.RESEND_FROM_EMAIL,
  resendClient = null,
} = {}) {
  const normalizedFrom = assertText(from, "Sender");

  if (!EMAIL_PATTERN.test(
    normalizedFrom.match(/<([^<>]+)>/)?.[1] ?? normalizedFrom
  )) {
    throw new EmailAdapterError(
      "Format alamat email pengirim tidak valid",
      {
        code: "INVALID_EMAIL_SENDER",
        status: 400,
        retryable: false,
      }
    );
  }

  if (!resendClient && !apiKey) {
    throw new EmailAdapterError(
      "RESEND_API_KEY belum dikonfigurasi",
      {
        code: "EMAIL_PROVIDER_NOT_CONFIGURED",
        status: 503,
        retryable: false,
      }
    );
  }

  const client = resendClient ?? new Resend(apiKey);

  if (!client?.emails || typeof client.emails.send !== "function") {
    throw new TypeError("Resend client tidak valid");
  }

  return {
    /**
     * Mengirim satu email melalui Resend.
     *
     * Idempotency key harus stabil untuk event yang sama.
     */
    async sendEmail({
      to,
      subject,
      html,
      text,
      replyTo,
      idempotencyKey,
      tags,
    }) {
      const recipients = normalizeRecipients(to);
      const normalizedSubject = assertText(subject, "Subject");

      if (
        (!html || typeof html !== "string" || !html.trim()) &&
        (!text || typeof text !== "string" || !text.trim())
      ) {
        throw new EmailAdapterError(
          "Email harus memiliki HTML atau plain text",
          {
            code: "INVALID_EMAIL_CONTENT",
            status: 400,
            retryable: false,
          }
        );
      }

      const payload = {
        from: normalizedFrom,
        to: recipients,
        subject: normalizedSubject,
      };

      if (html?.trim()) {
        payload.html = html;
      }

      if (text?.trim()) {
        payload.text = text;
      }

      if (replyTo) {
        payload.replyTo = assertText(replyTo, "Reply-to");
      }

      if (tags !== undefined) {
        if (!Array.isArray(tags)) {
          throw new EmailAdapterError(
            "Email tags harus berupa array",
            {
              code: "INVALID_EMAIL_TAGS",
              status: 400,
              retryable: false,
            }
          );
        }

        payload.tags = tags;
      }

      const normalizedIdempotencyKey = idempotencyKey
        ? assertText(idempotencyKey, "Idempotency key")
        : null;

      if (
        normalizedIdempotencyKey &&
        normalizedIdempotencyKey.length > 256
      ) {
        throw new EmailAdapterError(
          "Idempotency key maksimal 256 karakter",
          {
            code: "INVALID_IDEMPOTENCY_KEY",
            status: 400,
            retryable: false,
          }
        );
      }

      let result;

      try {
        result = await client.emails.send(
          payload,
          normalizedIdempotencyKey
            ? { idempotencyKey: normalizedIdempotencyKey }
            : undefined
        );
      } catch (error) {
        throw mapProviderError(error);
      }

      if (result?.error) {
        throw mapProviderError(result.error);
      }

      if (!result?.data?.id) {
        throw new EmailAdapterError(
          "Provider tidak mengembalikan email ID",
          {
            code: "EMAIL_PROVIDER_INVALID_RESPONSE",
            retryable: true,
          }
        );
      }

      return {
        provider: "resend",
        messageId: result.data.id,
      };
    },
  };
}
