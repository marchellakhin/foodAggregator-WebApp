/**
 * Kontrak event notifikasi operasional Bite N Byte.
 * Event harus sesuai CHECK constraint pada public.notifications.
 * Payment yang kedaluwarsa tidak mengirim notifikasi khusus sesuai README;
 * statusnya cukup diperbarui pada riwayat pengajuan.
 */

export const NOTIFICATION_EVENT = Object.freeze({
  SUBMISSION_CREATED: "submission.created",
  SUBMISSION_RESUBMITTED: "submission.resubmitted",
  SUBMISSION_STATUS_CHANGED: "submission.status_changed",
  PROMOTION_STATUS_CHANGED: "promotion.status_changed",
  PRICE_UPDATE_STALE: "catalog.price_update_stale",
});

export const NOTIFICATION_DELIVERY = Object.freeze({
  [NOTIFICATION_EVENT.SUBMISSION_CREATED]: {
    recipient: "admins",
    channels: ["in_app", "email"],
  },
  [NOTIFICATION_EVENT.SUBMISSION_RESUBMITTED]: {
    recipient: "admins",
    channels: ["in_app", "email"],
  },
  [NOTIFICATION_EVENT.SUBMISSION_STATUS_CHANGED]: {
    recipient: "applicant",
    channels: ["in_app"],
  },
  [NOTIFICATION_EVENT.PROMOTION_STATUS_CHANGED]: {
    recipient: "applicant",
    channels: ["in_app"],
  },
  [NOTIFICATION_EVENT.PRICE_UPDATE_STALE]: {
    recipient: "admins",
    channels: ["dashboard", "in_app"],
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
