import {
  MidtransWebhookServiceError,
  processMidtransWebhookNotification,
} from "./midtrans-webhook.service.js";

function jsonError(code, message, status) {
  return Response.json(
    {
      error: {
        code,
        message,
      },
    },
    { status }
  );
}

function getSafeErrorCode(error) {
  if (
    typeof error?.code === "string" &&
    /^[A-Z0-9_]+$/.test(error.code)
  ) {
    return error.code;
  }

  return "MIDTRANS_WEBHOOK_PROCESSING_FAILED";
}

function getHttpStatus(error) {
  if (!(error instanceof MidtransWebhookServiceError)) {
    return 503;
  }

  if (error.retryable) {
    return 503;
  }

  if (
    Number.isInteger(error.status) &&
    error.status >= 400 &&
    error.status < 500
  ) {
    return 400;
  }

  if (error.status === 500) {
    return 500;
  }

  return 400;
}

export async function handleMidtransWebhookRequest(
  request,
  dependencies = {}
) {
  if (!request || typeof request.json !== "function") {
    return jsonError(
      "INVALID_REQUEST",
      "Request webhook tidak valid.",
      400
    );
  }

  let notification;

  try {
    notification = await request.json();
  } catch {
    return jsonError(
      "INVALID_JSON",
      "Body notifikasi harus berupa JSON yang valid.",
      400
    );
  }

  const processNotification =
    dependencies.processNotification ??
    processMidtransWebhookNotification;

  if (typeof processNotification !== "function") {
    return jsonError(
      "WEBHOOK_HANDLER_UNAVAILABLE",
      "Webhook belum dapat diproses.",
      503
    );
  }

  try {
    await processNotification(notification);

    return Response.json(
      {
        message: "OK",
      },
      { status: 200 }
    );
  } catch (error) {
    const status = getHttpStatus(error);
    const code = getSafeErrorCode(error);

    const message =
      status >= 500
        ? "Notifikasi belum dapat diproses. Silakan coba kembali."
        : "Notifikasi pembayaran tidak valid.";

    return jsonError(code, message, status);
  }
}
