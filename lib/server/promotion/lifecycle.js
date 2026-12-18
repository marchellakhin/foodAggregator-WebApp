/**
 * Helper lifecycle promosi.
 *
 * Penayangan hanya dilakukan jika pembayaran berhasil tepat waktu
 * dan waktu sekarang berada dalam periode promosi.
 *
 * Pembayaran yang berhasil setelah tanggal mulai dianggap terlambat.
 * Pengajuan harus dibatalkan dan refund diproses oleh service pembayaran.
 *
 * API menurunkan status `scheduled`, `active`, dan `completed` dari jadwal
 * tanpa mengubah constraint atau nilai status pada umkm_submissions.
 */

function toValidDate(value, fieldName) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new TypeError(`${fieldName} harus berupa tanggal yang valid`);
  }

  return date;
}

function getValidPromotionPeriod({ startsAt, endsAt }) {
  const startDate = toValidDate(startsAt, "startsAt");
  const endDate = toValidDate(endsAt, "endsAt");

  if (endDate.getTime() <= startDate.getTime()) {
    throw new TypeError("endsAt harus setelah startsAt");
  }

  return { startDate, endDate };
}

export function calculatePromotionEndsAt({ startsAt, durationDays }) {
  const startDate = toValidDate(startsAt, "startsAt");

  if (!Number.isInteger(durationDays) || durationDays <= 0) {
    throw new TypeError("durationDays harus bilangan bulat positif");
  }

  const durationMs = durationDays * 24 * 60 * 60 * 1000;

  return new Date(startDate.getTime() + durationMs);
}

/**
 * Memeriksa apakah pembayaran berhasil setelah tanggal mulai promosi.
 *
 * Pembayaran tepat pada tanggal/waktu mulai masih dianggap tepat waktu.
 */
export function isPromotionPaymentLate({ paidAt, startsAt }) {
  if (paidAt === null || paidAt === undefined) {
    return false;
  }

  const paymentDate = toValidDate(paidAt, "paidAt");
  const startDate = toValidDate(startsAt, "startsAt");

  return paymentDate.getTime() > startDate.getTime();
}

/**
 * Memeriksa apakah promosi boleh ditampilkan.
 *
 * Syarat:
 * 1. Pembayaran berhasil.
 * 2. Pembayaran tidak terlambat.
 * 3. Waktu sekarang sudah mencapai tanggal mulai.
 * 4. Waktu sekarang belum mencapai tanggal akhir.
 */
export function isPromotionDisplayable({
  paidAt,
  startsAt,
  endsAt,
  now = new Date(),
}) {
  if (paidAt === null || paidAt === undefined) {
    return false;
  }

  if (isPromotionPaymentLate({ paidAt, startsAt })) {
    return false;
  }

  const currentDate = toValidDate(now, "now");
  const { startDate, endDate } = getValidPromotionPeriod({
    startsAt,
    endsAt,
  });

  return currentDate.getTime() >= startDate.getTime()
    && currentDate.getTime() < endDate.getTime();
}

/**
 * Memeriksa apakah periode promosi yang pembayarannya valid sudah selesai.
 *
 * Pembayaran terlambat tidak dianggap sebagai promosi yang selesai,
 * karena kondisinya harus ditangani sebagai pembatalan dan refund.
 */
export function isPromotionPeriodCompleted({
  paidAt,
  startsAt,
  endsAt,
  now = new Date(),
}) {
  if (paidAt === null || paidAt === undefined) {
    return false;
  }

  if (isPromotionPaymentLate({ paidAt, startsAt })) {
    return false;
  }

  const currentDate = toValidDate(now, "now");
  const { endDate } = getValidPromotionPeriod({
    startsAt,
    endsAt,
  });

  return currentDate.getTime() >= endDate.getTime();
}

/**
 * Derived lifecycle values exposed by the P3 API.
 * These are not persisted in umkm_submissions.status.
 */
export const PROMOTION_LIFECYCLE_STATUS = Object.freeze({
  PENDING_PAYMENT: "pending_payment",
  EXPIRED: "expired",
  PAYMENT_FAILED: "payment_failed",
  PAYMENT_REVIEW_REQUIRED: "payment_review_required",
  SCHEDULE_MISSING: "schedule_missing",
  SCHEDULED: "scheduled",
  ACTIVE: "active",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
  REFUND_PENDING: "refund_pending",
  REFUNDED: "refunded",
  REFUND_REVIEW_REQUIRED: "refund_review_required",
});

/**
 * Computes the promotion lifecycle without adding new submission database
 * states. In particular, `scheduled` is an API-derived status while the
 * underlying umkm_submissions.status remains `pending_payment`.
 */
export function getPromotionLifecycleStatus({
  submissionStatus = null,
  paymentStatus = null,
  paidAt = null,
  dueAt = null,
  refundStatus = "not_requested",
  promotionId = null,
  promotionCancelledAt = null,
  startsAt,
  endsAt,
  now = new Date(),
}) {
  if (submissionStatus === "cancelled" || promotionCancelledAt) {
    return PROMOTION_LIFECYCLE_STATUS.CANCELLED;
  }

  if (paymentStatus === "expired" || (submissionStatus === "expired" && paymentStatus !== "paid")) {
    return PROMOTION_LIFECYCLE_STATUS.EXPIRED;
  }

  if (paymentStatus === "failed") {
    return PROMOTION_LIFECYCLE_STATUS.PAYMENT_FAILED;
  }

  if (paymentStatus === "cancelled") {
    return PROMOTION_LIFECYCLE_STATUS.CANCELLED;
  }

  if (paymentStatus !== "paid") {
    return paymentStatus === "pending" || submissionStatus === "pending_payment"
      ? PROMOTION_LIFECYCLE_STATUS.PENDING_PAYMENT
      : null;
  }

  if (paidAt === null || paidAt === undefined) {
    return PROMOTION_LIFECYCLE_STATUS.PAYMENT_REVIEW_REQUIRED;
  }

  const paymentDate = toValidDate(paidAt, "paidAt");
  const startDate = toValidDate(startsAt, "startsAt");

  if (dueAt !== null && dueAt !== undefined) {
    const dueDate = toValidDate(dueAt, "dueAt");
    if (paymentDate.getTime() > dueDate.getTime()) {
      return PROMOTION_LIFECYCLE_STATUS.PAYMENT_REVIEW_REQUIRED;
    }
  }

  if (paymentDate.getTime() > startDate.getTime()) {
    return PROMOTION_LIFECYCLE_STATUS.CANCELLED;
  }

  if (refundStatus !== "not_requested") {
    if (refundStatus === "pending") {
      return PROMOTION_LIFECYCLE_STATUS.REFUND_PENDING;
    }
    if (refundStatus === "refunded") {
      return PROMOTION_LIFECYCLE_STATUS.REFUNDED;
    }
    return PROMOTION_LIFECYCLE_STATUS.REFUND_REVIEW_REQUIRED;
  }

  if (!promotionId || !endsAt) {
    return PROMOTION_LIFECYCLE_STATUS.SCHEDULE_MISSING;
  }

  const currentDate = toValidDate(now, "now");
  const endDate = toValidDate(endsAt, "endsAt");
  if (endDate.getTime() <= startDate.getTime()) {
    throw new TypeError("endsAt harus setelah startsAt");
  }

  if (currentDate.getTime() < startDate.getTime()) {
    return PROMOTION_LIFECYCLE_STATUS.SCHEDULED;
  }

  if (currentDate.getTime() < endDate.getTime()) {
    return PROMOTION_LIFECYCLE_STATUS.ACTIVE;
  }

  return PROMOTION_LIFECYCLE_STATUS.COMPLETED;
}
