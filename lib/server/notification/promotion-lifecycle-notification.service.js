export class PromotionLifecycleNotificationServiceError extends Error {
  constructor(message, { code = "PROMOTION_NOTIFICATION_ERROR", status = 500, cause } = {}) {
    super(message, { cause });
    this.name = "PromotionLifecycleNotificationServiceError";
    this.code = code;
    this.status = status;
  }
}

export const PROMOTION_NOTIFICATION_DEFAULTS = Object.freeze({
  batchSize: 100,
  maxBatchSize: 500,
});

export async function dispatchDuePromotionStatusNotifications(
  serviceClient,
  { batchSize = PROMOTION_NOTIFICATION_DEFAULTS.batchSize } = {}
) {
  if (!serviceClient || typeof serviceClient.rpc !== "function") {
    throw new TypeError("Trusted Supabase service client tidak valid");
  }

  if (
    !Number.isSafeInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > PROMOTION_NOTIFICATION_DEFAULTS.maxBatchSize
  ) {
    throw new PromotionLifecycleNotificationServiceError(
      `Batch size harus berupa integer 1-${PROMOTION_NOTIFICATION_DEFAULTS.maxBatchSize}`,
      { code: "INVALID_BATCH_SIZE", status: 400 }
    );
  }

  const { data, error } = await serviceClient.rpc(
    "dispatch_due_promotion_status_notifications",
    { p_batch_size: batchSize }
  );

  if (error) {
    throw new PromotionLifecycleNotificationServiceError(
      "Gagal memproses event lifecycle promosi",
      { code: "PROMOTION_NOTIFICATION_DISPATCH_FAILED", cause: error }
    );
  }

  if (!Number.isSafeInteger(data) || data < 0) {
    throw new PromotionLifecycleNotificationServiceError(
      "RPC lifecycle promosi mengembalikan jumlah yang tidak valid",
      { code: "INVALID_PROMOTION_NOTIFICATION_RESULT" }
    );
  }

  return { notificationsCreated: data, batchSize };
}
