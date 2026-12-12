import {
  createSubmissionAttachmentPath,
  UMKM_ATTACHMENT_BUCKET,
} from "./attachment-path.js";

const ATTACHMENT_COLUMNS = [
  "id",
  "submission_id",
  "uploaded_by",
  "bucket_id",
  "storage_path",
  "original_file_name",
  "mime_type",
  "size_bytes",
  "created_at",
].join(",");

const SIGNED_URL_TTL_SECONDS = 300;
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
    .select("id, applicant_id, submission_type, status")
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

function validateUploadFile(file) {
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

  // Belum ada allow-list MIME type atau batas ukuran yang disepakati tim.
  // Tipe kosong disimpan sebagai generic binary; file selalu diunduh sebagai attachment.
  const suppliedMimeType = typeof file.type === "string" ? file.type.trim() : "";
  const mimeType = suppliedMimeType || "application/octet-stream";

  return { originalFileName, mimeType, sizeBytes: file.size };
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
  const { originalFileName, mimeType, sizeBytes } = validateUploadFile(file);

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
