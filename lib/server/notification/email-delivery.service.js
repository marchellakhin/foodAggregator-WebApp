
const DEFAULT_BATCH_SIZE = 10;
const MAX_BATCH_SIZE = 50;
const DEFAULT_LEASE_SECONDS = 120;
const DEFAULT_MAX_ATTEMPTS = 5;
const MAX_ERROR_LENGTH = 1000;

export class EmailDeliveryServiceError extends Error {
  constructor(message, {
    code = "EMAIL_DELIVERY_ERROR",
    status = 500,
    cause,
  } = {}) {
    super(message);
    this.name = "EmailDeliveryServiceError";
    this.code = code;
    this.status = status;

    if (cause) {
      this.cause = cause;
    }
  }
}

function assertRpcClient(client) {
  if (!client || typeof client.rpc !== "function") {
    throw new TypeError("Supabase service client tidak valid");
  }
}

function assertEmailAdapter(adapter) {
  if (!adapter || typeof adapter.sendEmail !== "function") {
    throw new TypeError("Email adapter tidak valid");
  }
}

function assertInteger(value, field, min, max) {
  if (
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new EmailDeliveryServiceError(
      `${field} tidak valid`,
      {
        code: "INVALID_EMAIL_DELIVERY_CONFIG",
        status: 400,
      }
    );
  }

  return value;
}

function normalizeDelivery(row) {
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    throw new EmailDeliveryServiceError(
      "Data email delivery tidak valid",
      { code: "INVALID_DELIVERY_ROW" }
    );
  }

  const requiredFields = [
    "delivery_id",
    "notification_id",
    "recipient_id",
    "recipient_email",
    "title",
    "body",
    "event",
    "lease_token",
  ];

  for (const field of requiredFields) {
    if (
      typeof row[field] !== "string" ||
      !row[field].trim()
    ) {
      throw new EmailDeliveryServiceError(
        `Field delivery ${field} tidak valid`,
        { code: "INVALID_DELIVERY_ROW" }
      );
    }
  }

  return row;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildEmailHtml({ title, body }) {
  return `
    <!DOCTYPE html>
    <html lang="id">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>${escapeHtml(title)}</title>
      </head>
      <body style="font-family: Arial, sans-serif; color: #222; line-height: 1.6;">
        <main style="max-width: 600px; margin: 0 auto; padding: 24px;">
          <h2>${escapeHtml(title)}</h2>
          <p>${escapeHtml(body).replace(/\r?\n/g, "<br />")}</p>
          <hr style="border: 0; border-top: 1px solid #eee;" />
          <p style="font-size: 12px; color: #777;">
            Email otomatis dari Bite N Byte. Mohon tidak membalas email ini.
          </p>
        </main>
      </body>
    </html>
  `;
}

function normalizeErrorMessage(error) {
  const message =
    typeof error?.message === "string" && error.message.trim()
      ? error.message.trim()
      : "Pengiriman email gagal";

  return message
    .replace(/[\r\n]+/g, " ")
    .slice(0, MAX_ERROR_LENGTH);
}

function isRetryableError(error) {
  if (error?.retryable === false) {
    return false;
  }

  return true;
}

function createResult() {
  return {
    claimed: 0,
    delivered: 0,
    retryScheduled: 0,
    permanentlyFailed: 0,
    leaseLost: 0,
    errors: [],
  };
}

function recordError(result, deliveryId, error) {
  result.errors.push({
    deliveryId,
    code: error?.code ?? "EMAIL_DELIVERY_ERROR",
    message: normalizeErrorMessage(error),
  });
}

/**
 * Mengirim seluruh email pending yang berhasil di-claim.
 *
 * RPC yang digunakan:
 * - claim_notification_email_deliveries
 * - complete_notification_email_delivery
 * - fail_notification_email_delivery
 *
 * Ketiga RPC tersebut disediakan oleh migration email worker.
 */
export async function processPendingEmailDeliveries({
  serviceClient,
  emailAdapter,
  batchSize = DEFAULT_BATCH_SIZE,
  leaseSeconds = DEFAULT_LEASE_SECONDS,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
}) {
  assertRpcClient(serviceClient);
  assertEmailAdapter(emailAdapter);

  assertInteger(batchSize, "Batch size", 1, MAX_BATCH_SIZE);
  assertInteger(leaseSeconds, "Lease seconds", 30, 3600);
  assertInteger(maxAttempts, "Max attempts", 1, 20);

  const result = createResult();

  // Claim dilakukan secara atomik oleh PostgreSQL.
  // Setiap delivery mendapatkan lease token tersendiri.
  const { data: claimedDeliveries, error: claimError } =
    await serviceClient.rpc(
      "claim_notification_email_deliveries",
      {
        p_batch_size: batchSize,
        p_lease_seconds: leaseSeconds,
        p_max_attempts: maxAttempts,
      }
    );

  if (claimError) {
    throw new EmailDeliveryServiceError(
      "Gagal mengambil email dari notification outbox",
      {
        code: "EMAIL_DELIVERY_CLAIM_FAILED",
        cause: claimError,
      }
    );
  }

  if (!Array.isArray(claimedDeliveries)) {
    throw new EmailDeliveryServiceError(
      "Response claim email delivery tidak valid",
      { code: "INVALID_CLAIM_RESPONSE" }
    );
  }

  result.claimed = claimedDeliveries.length;

  // Proses satu per satu untuk membatasi request ke provider.
  for (const rawDelivery of claimedDeliveries) {
    let delivery;

    try {
      delivery = normalizeDelivery(rawDelivery);
    } catch (error) {
      recordError(result, rawDelivery?.delivery_id ?? null, error);
      continue;
    }

    try {
      const emailResult = await emailAdapter.sendEmail({
        to: delivery.recipient_email,
        subject: delivery.title,
        text: delivery.body,
        html: buildEmailHtml({
          title: delivery.title,
          body: delivery.body,
        }),
        idempotencyKey: `notification-delivery-${delivery.delivery_id}`,
        tags: [
          {
            name: "event",
            value: delivery.event.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 50),
          },
        ],
      });

      if (
        !emailResult ||
        emailResult.provider !== "resend" ||
        typeof emailResult.messageId !== "string" ||
        !emailResult.messageId.trim()
      ) {
        throw new EmailDeliveryServiceError(
          "Email adapter memberikan response yang tidak valid",
          { code: "INVALID_EMAIL_PROVIDER_RESPONSE" }
        );
      }

      // Jika provider sudah menerima email tetapi RPC ini gagal,
      // lease akan kedaluwarsa dan email dapat dicoba kembali
      // dengan idempotency key yang sama.
      const { data: completed, error: completeError } =
        await serviceClient.rpc(
          "complete_notification_email_delivery",
          {
            p_delivery_id: delivery.delivery_id,
            p_lease_token: delivery.lease_token,
            p_provider_message_id: emailResult.messageId,
          }
        );

      if (completeError) {
        result.leaseLost += 1;

        recordError(
          result,
          delivery.delivery_id,
          new EmailDeliveryServiceError(
            "Email terkirim tetapi status delivery gagal diperbarui",
            {
              code: "EMAIL_DELIVERY_COMPLETION_FAILED",
              cause: completeError,
            }
          )
        );

        continue;
      }

      if (completed !== true) {
        result.leaseLost += 1;

        recordError(
          result,
          delivery.delivery_id,
          new EmailDeliveryServiceError(
            "Lease delivery sudah tidak valid",
            { code: "EMAIL_DELIVERY_LEASE_LOST" }
          )
        );

        continue;
      }

      result.delivered += 1;
    } catch (error) {
      recordError(result, delivery.delivery_id, error);

      // Kegagalan pengiriman disimpan melalui RPC.
      // Database menentukan apakah email akan di-retry atau
      // berakhir dengan status failed.
      try {
        const { data: failureStatus, error: failureError } =
          await serviceClient.rpc(
            "fail_notification_email_delivery",
            {
              p_delivery_id: delivery.delivery_id,
              p_lease_token: delivery.lease_token,
              p_error: normalizeErrorMessage(error),
              p_retryable: isRetryableError(error),
              p_max_attempts: maxAttempts,
            }
          );

        if (failureError) {
          recordError(
            result,
            delivery.delivery_id,
            new EmailDeliveryServiceError(
              "Gagal memperbarui status email yang tidak terkirim",
              {
                code: "EMAIL_DELIVERY_FAILURE_UPDATE_FAILED",
                cause: failureError,
              }
            )
          );

          continue;
        }

        if (failureStatus === "pending") {
          result.retryScheduled += 1;
        } else if (failureStatus === "failed") {
          result.permanentlyFailed += 1;
        } else if (failureStatus === "lease_lost") {
          result.leaseLost += 1;
        } else {
          recordError(
            result,
            delivery.delivery_id,
            new EmailDeliveryServiceError(
              "Response failure handler tidak dikenal",
              { code: "INVALID_FAILURE_RESPONSE" }
            )
          );
        }
      } catch (failureUpdateError) {
        recordError(
          result,
          delivery.delivery_id,
          failureUpdateError
        );
      }
    }
  }

  return result;
}
