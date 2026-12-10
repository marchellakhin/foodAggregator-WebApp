/**
 * Kontrak event notifikasi operasional Rasora.
 * Event ini mendefinisikan pemicu dan penerima; provider email/realtime
 * belum diikat agar implementasinya dapat disepakati bersama.
 */

export const NOTIFICATION_EVENT = Object.freeze({
  SUBMISSION_CREATED: "submission.created",
  SUBMISSION_STATUS_CHANGED: "submission.status_changed",
  PROMOTION_PAYMENT_EXPIRED: "promotion.payment_expired",
  PRICE_UPDATE_STALE: "catalog.price_update_stale",
  PROMOTION_STATUS_CHANGED: "promotion.status_changed",
});

export const NOTIFICATION_DELIVERY = Object.freeze({
  [NOTIFICATION_EVENT.SUBMISSION_CREATED]: {
    recipient: "admins",
    channels: ["in_app", "email"],
  },
  [NOTIFICATION_EVENT.SUBMISSION_STATUS_CHANGED]: {
    recipient: "applicant",
    channels: ["in_app"],
  },
  // Sesuai README: status diperbarui di riwayat tanpa notifikasi khusus.
  [NOTIFICATION_EVENT.PROMOTION_PAYMENT_EXPIRED]: {
    recipient: "applicant",
    channels: [],
  },
  [NOTIFICATION_EVENT.PRICE_UPDATE_STALE]: {
    recipient: "admins",
    channels: ["dashboard", "in_app"],
  },
  [NOTIFICATION_EVENT.PROMOTION_STATUS_CHANGED]: {
    recipient: "applicant",
    channels: ["in_app"],
  },
});

export function buildNotificationEvent({
  event,
  recipientId = null,
  submissionId = null,
  promotionId = null,
  status = null,
  occurredAt = new Date(),
  metadata = {},
}) {
  if (!Object.values(NOTIFICATION_EVENT).includes(event)) {
    throw new TypeError("Event notifikasi tidak dikenal");
  }

  if (!(occurredAt instanceof Date) || Number.isNaN(occurredAt.getTime())) {
    throw new TypeError("occurredAt harus berupa Date yang valid");
  }

  return {
    event,
    recipientId,
    submissionId,
    promotionId,
    status,
    occurredAt: occurredAt.toISOString(),
    metadata,
  };
}
