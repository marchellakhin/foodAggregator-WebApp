import {
  createSubmissionAttachmentPath,
  UMKM_ATTACHMENT_BUCKET,
} from "./attachment-path.js";

const ATTACHMENT_COLUMNS = [
  "id",
  "submission_id",
  "submission_version",
  "uploaded_by",
  "bucket_id",
  "storage_path",
  "original_file_name",
  "mime_type",
  "size_bytes",
  "created_at",
].join(",");

const SIGNED_URL_TTL_SECONDS = 300;
export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_ATTACHMENT_MIME_TYPES = Object.freeze([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);
const MIME_BY_EXTENSION = Object.freeze({
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
});
const ALLOWED_SUBMISSION_TYPES = new Set(["claim", "correction"]);
const UPLOADABLE_SUBMISSION_STATUSES = new Set([
  "pending_approval",
  "revision_requested",
  "rejected",
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AttachmentServiceError extends Error {
  constructor(message, { code = "ATTACHMENT_ERROR", status = 500, cause } = {}) {
    super(message);
    this.name = "AttachmentServiceError";
    this.code = code;
    this.status = status;

    if (cause) {
      this.cause = cause;
    }
  }
}

function assertClient(client) {
  if (
    !client ||
    typeof client.from !== "function" ||
    !client.storage ||
    typeof client.storage.from !== "function"
  ) {
    throw new TypeError("Supabase session client tidak valid");
  }
}

function requiredUuid(value, fieldName) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new AttachmentServiceError(`${fieldName} tidak valid`, {
      code: "INVALID_ATTACHMENT_INPUT",
      status: 400,
    });
  }

  return value;
}

function cleanFileName(value) {
  if (typeof value !== "string") return "";

  return value
    .trim()
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/]/g, "_");
}

function mapAttachment(row) {
  return {
    id: row.id,
    submissionId: row.submission_id,
    submissionVersion: row.submission_version,
    uploadedBy: row.uploaded_by,
    bucketId: row.bucket_id,
    originalFileName: row.original_file_name,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    createdAt: row.created_at,
  };
}

function mapDatabaseError(error, fallbackMessage) {
  const knownErrors = {
    "42501": ["FORBIDDEN", "Kamu tidak memiliki akses ke lampiran ini", 403],
    "23503": ["SUBMISSION_NOT_FOUND", "Pengajuan tidak ditemukan", 404],
    "23505": ["ATTACHMENT_ALREADY_EXISTS", "Lampiran dengan data tersebut sudah tercatat", 409],
    "23514": ["INVALID_ATTACHMENT_INPUT", "Data lampiran tidak memenuhi ketentuan", 400],
    "22P02": ["INVALID_ATTACHMENT_INPUT", "Format data lampiran tidak valid", 400],
  };

  const mapped = knownErrors[error?.code];
  if (mapped) {
    return new AttachmentServiceError(mapped[1], {
      code: mapped[0],
      status: mapped[2],
      cause: error,
    });
  }

  return new AttachmentServiceError(fallbackMessage, {
    code: "ATTACHMENT_DATABASE_ERROR",
    status: 500,
    cause: error,
  });
}

function mapStorageError(error, fallbackMessage) {
  const status = Number(error?.statusCode ?? error?.status);

  if (status === 401 || status === 403) {
    return new AttachmentServiceError(
      "Kamu tidak memiliki izin untuk mengakses file ini",
      { code: "ATTACHMENT_STORAGE_FORBIDDEN", status: 403, cause: error }
    );
  }

  if (status === 404) {
    return new AttachmentServiceError("File lampiran tidak ditemukan", {
      code: "ATTACHMENT_FILE_NOT_FOUND",
      status: 404,
      cause: error,
    });
  }

  if (status === 409) {
    return new AttachmentServiceError("File lampiran sudah ada", {
      code: "ATTACHMENT_FILE_CONFLICT",
      status: 409,
      cause: error,
    });
  }

  return new AttachmentServiceError(fallbackMessage, {
    code: "ATTACHMENT_STORAGE_ERROR",
    status: 500,
    cause: error,
  });
}

async function getReadableSubmission({ supabaseClient, submissionId, userId, isAdmin }) {
  const { data, error } = await supabaseClient
    .from("umkm_submissions")
    .select("id, applicant_id, submission_type, status, revision_number")
    .eq("id", submissionId)
    .maybeSingle();

  if (error) {
    throw mapDatabaseError(error, "Gagal memeriksa pengajuan");
  }

  // RLS also hides submissions that the current session cannot read.
  if (!data || (!isAdmin && data.applicant_id !== userId)) {
    throw new AttachmentServiceError("Pengajuan tidak ditemukan", {
      code: "SUBMISSION_NOT_FOUND",
      status: 404,
    });
  }

  return data;
}

async function validateUploadFile(file) {
  if (
    !file ||
    typeof file !== "object" ||
    typeof file.arrayBuffer !== "function" ||
    typeof file.name !== "string" ||
    !Number.isInteger(file.size)
  ) {
    throw new AttachmentServiceError("Field file wajib berupa file yang valid", {
      code: "INVALID_ATTACHMENT_FILE",
      status: 400,
    });
  }

  const originalFileName = cleanFileName(file.name);
  if (!originalFileName || file.size <= 0) {
    throw new AttachmentServiceError("File tidak boleh kosong dan nama file wajib diisi", {
      code: "INVALID_ATTACHMENT_FILE",
      status: 400,
    });
  }

  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new AttachmentServiceError("Ukuran lampiran maksimal 5 MB", {
      code: "ATTACHMENT_TOO_LARGE",
      status: 413,
    });
  }

  const extension = originalFileName.split(".").pop()?.toLowerCase();
  const extensionMimeType = MIME_BY_EXTENSION[extension];
  if (!extensionMimeType) {
    throw new AttachmentServiceError("Format lampiran harus PDF, JPG/JPEG, atau PNG", {
      code: "ATTACHMENT_TYPE_NOT_ALLOWED",
      status: 415,
    });
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let detectedMimeType = null;

  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 &&
    bytes[3] === 0x46 && bytes[4] === 0x2d
  ) {
    detectedMimeType = "application/pdf";
  } else if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
    bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a &&
    bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    detectedMimeType = "image/png";
  } else if (
    bytes.length >= 3 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  ) {
    detectedMimeType = "image/jpeg";
  }

  if (!detectedMimeType || !ALLOWED_ATTACHMENT_MIME_TYPES.includes(detectedMimeType)) {
    throw new AttachmentServiceError("Isi file tidak sesuai dengan format lampiran yang didukung", {
      code: "ATTACHMENT_CONTENT_TYPE_INVALID",
      status: 415,
    });
  }

  const suppliedMimeType = typeof file.type === "string" ? file.type.trim().toLowerCase() : "";
  if (
    extensionMimeType !== detectedMimeType ||
    (suppliedMimeType && suppliedMimeType !== detectedMimeType)
  ) {
    throw new AttachmentServiceError("Ekstensi atau MIME type tidak sesuai dengan isi file", {
      code: "ATTACHMENT_MIME_MISMATCH",
      status: 415,
    });
  }

  return {
    originalFileName,
    mimeType: detectedMimeType,
    sizeBytes: file.size,
  };
}

/**
 * Mengunggah satu file bukti ke private Storage dan mencatat metadatanya.
 * Memakai session client agar RLS Storage dan database tetap aktif.
 */
export async function uploadSubmissionAttachment({
  supabaseClient,
  userId,
  submissionId,
  file,
}) {
  assertClient(supabaseClient);

  if (!userId) {
    throw new AttachmentServiceError("Autentikasi diperlukan", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }

  requiredUuid(userId, "User ID");
  requiredUuid(submissionId, "Submission ID");
  const { originalFileName, mimeType, sizeBytes } = await validateUploadFile(file);

  const submission = await getReadableSubmission({
    supabaseClient,
    submissionId,
    userId,
    isAdmin: false,
  });

  if (!ALLOWED_SUBMISSION_TYPES.has(submission.submission_type)) {
    throw new AttachmentServiceError("Lampiran hanya dapat ditambahkan ke pengajuan klaim atau koreksi", {
      code: "ATTACHMENT_TYPE_NOT_ALLOWED",
      status: 409,
    });
  }

  if (!UPLOADABLE_SUBMISSION_STATUSES.has(submission.status)) {
    throw new AttachmentServiceError("Status pengajuan tidak mengizinkan unggah lampiran", {
      code: "ATTACHMENT_UPLOAD_NOT_ALLOWED",
      status: 409,
    });
  }

  // While the submission is waiting for a revision, files are attached to
  // the draft version that will become current when the applicant resubmits.
  const submissionVersion = ["revision_requested", "rejected"].includes(submission.status)
    ? Number(submission.revision_number) + 1
    : Number(submission.revision_number);

  if (!Number.isSafeInteger(submissionVersion) || submissionVersion < 1) {
    throw new AttachmentServiceError("Versi pengajuan tidak valid", {
      code: "INVALID_SUBMISSION_VERSION",
      status: 500,
    });
  }

  const storagePath = createSubmissionAttachmentPath({
    userId,
    submissionId,
    fileName: originalFileName,
  });

  const bucket = supabaseClient.storage.from(UMKM_ATTACHMENT_BUCKET);
  const { error: uploadError } = await bucket.upload(storagePath, file, {
    contentType: mimeType,
    upsert: false,
  });

  if (uploadError) {
    throw mapStorageError(uploadError, "Gagal mengunggah file lampiran");
  }

  const { data, error: metadataError } = await supabaseClient
    .from("submission_attachments")
    .insert({
      submission_id: submissionId,
      submission_version: submissionVersion,
      uploaded_by: userId,
      bucket_id: UMKM_ATTACHMENT_BUCKET,
      storage_path: storagePath,
      original_file_name: originalFileName,
      mime_type: mimeType,
      size_bytes: sizeBytes,
    })
    .select(ATTACHMENT_COLUMNS)
    .single();

  if (metadataError) {
    // Migration 004 permits removal only when the uploaded object has no
    // matching metadata row, preventing deletion of registered attachments.
    const { error: cleanupError } = await bucket.remove([storagePath]);

    if (cleanupError) {
      console.error("P3 attachment cleanup failed", {
        storagePath,
        errorCode: cleanupError.code ?? cleanupError.statusCode ?? null,
      });
    }

    throw mapDatabaseError(metadataError, "Gagal menyimpan metadata lampiran");
  }

  return mapAttachment(data);
}

/** Mengambil metadata lampiran untuk pemilik pengajuan atau Admin. */
export async function listSubmissionAttachments({
  supabaseClient,
  userId,
  submissionId,
  isAdmin = false,
}) {
  assertClient(supabaseClient);

  if (!userId) {
    throw new AttachmentServiceError("Autentikasi diperlukan", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }

  requiredUuid(userId, "User ID");
  requiredUuid(submissionId, "Submission ID");

  await getReadableSubmission({
    supabaseClient,
    submissionId,
    userId,
    isAdmin,
  });

  const { data, error } = await supabaseClient
    .from("submission_attachments")
    .select(ATTACHMENT_COLUMNS)
    .eq("submission_id", submissionId)
    .order("created_at", { ascending: false });

  if (error) {
    throw mapDatabaseError(error, "Gagal mengambil daftar lampiran");
  }

  return (data ?? []).map(mapAttachment);
}

/**
 * Membuat signed URL sementara. Metadata dan Storage SELECT policy harus
 * sama-sama mengizinkan session saat ini (pemilik pengajuan atau Admin).
 */
export async function createAttachmentDownloadUrl({
  supabaseClient,
  userId,
  attachmentId,
}) {
  assertClient(supabaseClient);

  if (!userId) {
    throw new AttachmentServiceError("Autentikasi diperlukan", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }

  requiredUuid(userId, "User ID");
  requiredUuid(attachmentId, "Attachment ID");

  const { data: attachment, error: metadataError } = await supabaseClient
    .from("submission_attachments")
    .select(ATTACHMENT_COLUMNS)
    .eq("id", attachmentId)
    .maybeSingle();

  if (metadataError) {
    throw mapDatabaseError(metadataError, "Gagal memeriksa metadata lampiran");
  }

  // RLS returns no row for a user who is neither the applicant nor an Admin.
  if (!attachment || attachment.bucket_id !== UMKM_ATTACHMENT_BUCKET) {
    throw new AttachmentServiceError("Lampiran tidak ditemukan", {
      code: "ATTACHMENT_NOT_FOUND",
      status: 404,
    });
  }

  const { data, error } = await supabaseClient.storage
    .from(UMKM_ATTACHMENT_BUCKET)
    .createSignedUrl(attachment.storage_path, SIGNED_URL_TTL_SECONDS, {
      download: attachment.original_file_name,
    });

  if (error) {
    throw mapStorageError(error, "Gagal membuat tautan download lampiran");
  }

  return {
    attachment: mapAttachment(attachment),
    downloadUrl: data.signedUrl,
    expiresInSeconds: SIGNED_URL_TTL_SECONDS,
  };
}

export { SIGNED_URL_TTL_SECONDS };
