const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class SubmissionApplicantActionError extends Error {
  constructor(message, { code = "SUBMISSION_ACTION_ERROR", status = 500, cause } = {}) {
    super(message);
    this.name = "SubmissionApplicantActionError";
    this.code = code;
    this.status = status;
    if (cause) this.cause = cause;
  }
}

function mapRpcError(error, operation) {
  const known = {
    "28000": ["UNAUTHENTICATED", "Autentikasi diperlukan", 401],
    "42501": ["FORBIDDEN", "Aksi ini hanya dapat dilakukan pemilik pengajuan", 403],
    "22023": ["VALIDATION_ERROR", "Data pengajuan tidak memenuhi ketentuan", 400],
    "22P02": ["VALIDATION_ERROR", "Format salah satu field tidak valid", 400],
    "22003": ["VALIDATION_ERROR", "Nilai angka berada di luar batas", 400],
    "23503": ["SUBMISSION_DETAILS_NOT_FOUND", "Detail pengajuan tidak ditemukan", 404],
    P0002: ["SUBMISSION_NOT_FOUND", "Pengajuan tidak ditemukan atau tidak dapat diproses", 404],
    "55000": ["INVALID_SUBMISSION_TRANSITION", "Status pengajuan tidak memungkinkan tindakan ini", 409],
  };
  const mapped = known[error?.code];
  return new SubmissionApplicantActionError(
    mapped?.[1] ?? `Gagal ${operation} pengajuan`,
    {
      code: mapped?.[0] ?? "SUBMISSION_ACTION_FAILED",
      status: mapped?.[2] ?? 500,
      cause: error,
    }
  );
}

function requiredUuid(value) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new SubmissionApplicantActionError("ID pengajuan tidak valid", {
      code: "INVALID_SUBMISSION_ID",
      status: 400,
    });
  }
  return value;
}

function normalizeResubmissionDetails(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new SubmissionApplicantActionError("details wajib berupa object", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return details;
}

/** Updates the latest form version and moves status to pending_approval atomically. */
export async function resubmitSubmission({ supabaseClient, submissionId, details }) {
  if (!supabaseClient || typeof supabaseClient.rpc !== "function") {
    throw new SubmissionApplicantActionError("Supabase server client tidak tersedia", {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      status: 500,
    });
  }

  const id = requiredUuid(submissionId);
  const normalizedDetails = normalizeResubmissionDetails(details);
  const { data, error } = await supabaseClient.rpc("resubmit_umkm_submission_with_details", {
    p_submission_id: id,
    p_details: normalizedDetails,
  });
  if (error) throw mapRpcError(error, "mengirim ulang");
  if (!data || data.id !== id || data.status !== "pending_approval") {
    throw new SubmissionApplicantActionError("Database mengembalikan hasil resubmit yang tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }
  return data;
}

/** Applicant cancellation is limited to pre-approval promotion submissions. */
export async function cancelPromotionSubmission({ supabaseClient, submissionId, reason }) {
  if (!supabaseClient || typeof supabaseClient.rpc !== "function") {
    throw new SubmissionApplicantActionError("Supabase server client tidak tersedia", {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      status: 500,
    });
  }

  const id = requiredUuid(submissionId);
  if (typeof reason !== "string" || !reason.trim()) {
    throw new SubmissionApplicantActionError("Alasan pembatalan wajib diisi", {
      code: "CANCEL_REASON_REQUIRED",
      status: 400,
    });
  }
  if (reason.trim().length > 1000) {
    throw new SubmissionApplicantActionError("Alasan pembatalan maksimal 1000 karakter", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  const { data, error } = await supabaseClient.rpc("cancel_umkm_promotion_submission", {
    p_submission_id: id,
    p_cancel_reason: reason.trim(),
  });
  if (error) throw mapRpcError(error, "membatalkan");
  if (!data || data.id !== id || data.status !== "cancelled") {
    throw new SubmissionApplicantActionError("Database mengembalikan hasil pembatalan yang tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }
  return data;
}
