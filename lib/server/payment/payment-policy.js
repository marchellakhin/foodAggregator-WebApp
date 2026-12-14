/**
 * Aturan deadline pembayaran yang sudah ditetapkan pada README Bite N Byte:
 * 7 x 24 jam sejak instruksi pembayaran diterbitkan.
 */

export const PAYMENT_DEADLINE_HOURS = 7 * 24;
export const PAYMENT_DEADLINE_MS = PAYMENT_DEADLINE_HOURS * 60 * 60 * 1000;

function toValidDate(value, fieldName) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new TypeError(`${fieldName} harus berupa tanggal yang valid`);
  }

  return date;
}

export function calculatePaymentDueAt(issuedAt = new Date()) {
  const issuedDate = toValidDate(issuedAt, "issuedAt");
  return new Date(issuedDate.getTime() + PAYMENT_DEADLINE_MS);
}

/**
 * Deadline dianggap terlewati saat now >= dueAt.
 */
export function isPaymentDeadlinePassed(dueAt, now = new Date()) {
  const dueDate = toValidDate(dueAt, "dueAt");
  const currentDate = toValidDate(now, "now");
  return currentDate.getTime() >= dueDate.getTime();
}

/**
 * README menentukan pembayaran yang berhasil setelah tanggal mulai promosi
 * terlewati harus dibatalkan dan direfund otomatis.
 */
export function shouldCancelAndRefundLatePayment({ paidAt, promotionStartsAt }) {
  const paidDate = toValidDate(paidAt, "paidAt");
  const startDate = toValidDate(promotionStartsAt, "promotionStartsAt");
  return paidDate.getTime() > startDate.getTime();
}
