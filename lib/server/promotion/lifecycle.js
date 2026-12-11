/**
 * Helper lifecycle promosi.
 *
 * Penayangan hanya dilakukan jika pembayaran sukses dan waktu sekarang
 * berada dalam periode promosi. Status bisnis sebelum tanggal mulai
 * belum ditetapkan di README, jadi helper ini tidak membuat status baru.
 */

function toValidDate(value, fieldName) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new TypeError(`${fieldName} harus berupa tanggal yang valid`);
  }

  return date;
}

export function calculatePromotionEndsAt({ startsAt, durationDays }) {
  const startDate = toValidDate(startsAt, "startsAt");

  if (!Number.isInteger(durationDays) || durationDays <= 0) {
    throw new TypeError("durationDays harus bilangan bulat positif");
  }

  const durationMs = durationDays * 24 * 60 * 60 * 1000;
  return new Date(startDate.getTime() + durationMs);
}

export function isPromotionDisplayable({ paidAt, startsAt, endsAt, now = new Date() }) {
  if (!paidAt) return false;

  const currentDate = toValidDate(now, "now");
  const startDate = toValidDate(startsAt, "startsAt");
  const endDate = toValidDate(endsAt, "endsAt");

  return currentDate.getTime() >= startDate.getTime()
    && currentDate.getTime() < endDate.getTime();
}

export function isPromotionPeriodCompleted({ paidAt, endsAt, now = new Date() }) {
  if (!paidAt) return false;

  const currentDate = toValidDate(now, "now");
  const endDate = toValidDate(endsAt, "endsAt");

  return currentDate.getTime() >= endDate.getTime();
}
