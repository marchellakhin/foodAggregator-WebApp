/**
 * Konstanta workflow pengajuan UMKM Bite N Byte.
 *
 * Nilai status menggunakan snake_case untuk penyimpanan/API.
 * Label UI Indonesia dapat dipetakan oleh frontend P1.
 */

export const SUBMISSION_TYPE = Object.freeze({
  CLAIM: "claim",
  CORRECTION: "correction",
  PROMOTION: "promotion",
});

export const SUBMISSION_STATUS = Object.freeze({
  PENDING_APPROVAL: "pending_approval",
  REVISION_REQUESTED: "revision_requested",
  APPROVED: "approved",
  REJECTED: "rejected",
  PENDING_PAYMENT: "pending_payment",
  EXPIRED: "expired",
  CANCELLED: "cancelled",
});

export const SUBMISSION_ACTION = Object.freeze({
  APPROVE: "approve",
  REJECT: "reject",
  REQUEST_REVISION: "request_revision",
  RESUBMIT: "resubmit",
  CANCEL: "cancel",
  ISSUE_PAYMENT: "issue_payment",
  EXPIRE_PAYMENT: "expire_payment",
  CANCEL_LATE_PAYMENT: "cancel_late_payment",
});

export const SUBMISSION_STATUS_LABEL = Object.freeze({
  [SUBMISSION_STATUS.PENDING_APPROVAL]: "Menunggu Persetujuan",
  [SUBMISSION_STATUS.REVISION_REQUESTED]: "Ditunda",
  [SUBMISSION_STATUS.APPROVED]: "Disetujui",
  [SUBMISSION_STATUS.REJECTED]: "Ditolak",
  [SUBMISSION_STATUS.PENDING_PAYMENT]: "Menunggu Pembayaran",
  [SUBMISSION_STATUS.EXPIRED]: "Kedaluwarsa",
  [SUBMISSION_STATUS.CANCELLED]: "Dibatalkan",
});
