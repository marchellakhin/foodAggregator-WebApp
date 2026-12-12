
/**
 * Helper lifecycle promosi.
 *
 * Penayangan hanya dilakukan jika pembayaran berhasil tepat waktu
 * dan waktu sekarang berada dalam periode promosi.
 *
 * Pembayaran yang berhasil setelah tanggal mulai dianggap terlambat.
 * Pengajuan harus dibatalkan dan refund diproses oleh service pembayaran.
 *
 * Status promosi sebelum tanggal mulai belum ditetapkan di README,
 * sehingga helper ini tidak membuat status baru.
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
