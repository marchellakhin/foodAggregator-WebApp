import { randomUUID } from "node:crypto";

/**
 * Nama bucket private yang diusulkan untuk bukti klaim/koreksi UMKM.
 * Bucket dan policy Storage perlu dibuat pada migration setelah direview P2.
 */
export const UMKM_ATTACHMENT_BUCKET = "umkm-submission-attachments";

function assertUuid(value, fieldName) {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (typeof value !== "string" || !uuidPattern.test(value)) {
    throw new TypeError(`${fieldName} harus berupa UUID yang valid`);
  }
}

function safeExtension(fileName) {
  if (typeof fileName !== "string") return "";

  const match = fileName.toLowerCase().match(/\.([a-z0-9]{1,10})$/);
  return match ? `.${match[1]}` : "";
}

/**
 * Path tidak memakai nama file asli agar path konsisten dan tidak mengandung
 * karakter khusus dari nama file yang diunggah pengguna.
 * Otorisasi upload/download tetap harus dijalankan melalui private bucket policy.
 */
export function createSubmissionAttachmentPath({ userId, submissionId, fileName }) {
  assertUuid(userId, "userId");
  assertUuid(submissionId, "submissionId");

  return `${userId}/${submissionId}/${randomUUID()}${safeExtension(fileName)}`;
}
