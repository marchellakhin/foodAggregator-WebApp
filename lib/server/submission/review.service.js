import { SUBMISSION_ACTION, SUBMISSION_TYPE } from "./constants.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REVIEW_ACTIONS = new Set([
  SUBMISSION_ACTION.APPROVE,
  SUBMISSION_ACTION.REJECT,
  SUBMISSION_ACTION.REQUEST_REVISION,
]);
const CORRECTION_RESOLUTIONS = new Set(["automatic", "manual"]);

export class SubmissionReviewServiceError extends Error {
  constructor(message, { code = "SUBMISSION_REVIEW_ERROR", status = 500, cause } = {}) {
    super(message);
    this.name = "SubmissionReviewServiceError";
    this.code = code;
    this.status = status;
    if (cause) this.cause = cause;
  }
}

function mapRpcError(error) {
  const known = {
    "28000": ["UNAUTHENTICATED", "Autentikasi diperlukan", 401],
    "42501": ["FORBIDDEN", "Aksi ini hanya dapat dilakukan Admin", 403],
    "22023": ["VALIDATION_ERROR", "Data review tidak memenuhi ketentuan", 400],
    "23505": ["RESTAURANT_ALREADY_VERIFIED", "Bisnis sudah memiliki klaim kepemilikan yang disetujui", 409],
    P0002: ["SUBMISSION_NOT_FOUND", "Pengajuan tidak ditemukan", 404],
    "55000": ["INVALID_SUBMISSION_TRANSITION", "Status pengajuan tidak memungkinkan tindakan ini", 409],
  };
  const mapped = known[error?.code];
  return new SubmissionReviewServiceError(
    mapped?.[1] ?? "Gagal memproses review pengajuan",
    {
      code: mapped?.[0] ?? "SUBMISSION_REVIEW_FAILED",
      status: mapped?.[2] ?? 500,
      cause: error,
    }
  );
}

function validateReviewInput({ submissionId, action, note, correctionResolution }) {
  if (typeof submissionId !== "string" || !UUID_PATTERN.test(submissionId)) {
    throw new SubmissionReviewServiceError("ID pengajuan tidak valid", {
      code: "INVALID_SUBMISSION_ID",
      status: 400,
    });
  }
  if (!REVIEW_ACTIONS.has(action)) {
    throw new SubmissionReviewServiceError("Action review harus approve, reject, atau request_revision", {
      code: "INVALID_REVIEW_ACTION",
      status: 400,
    });
  }
  const normalizedNote = typeof note === "string" ? note.trim() : "";
  if ([SUBMISSION_ACTION.REJECT, SUBMISSION_ACTION.REQUEST_REVISION].includes(action) && !normalizedNote) {
    throw new SubmissionReviewServiceError("Catatan wajib diisi untuk penolakan atau permintaan revisi", {
      code: "REVIEW_NOTE_REQUIRED",
      status: 400,
    });
  }
  if (correctionResolution !== undefined && correctionResolution !== null && !CORRECTION_RESOLUTIONS.has(correctionResolution)) {
    throw new SubmissionReviewServiceError("correctionResolution harus automatic atau manual", {
      code: "INVALID_CORRECTION_RESOLUTION",
      status: 400,
    });
  }
  return normalizedNote || null;
}

/**
 * Creates an atomic Admin review through the guarded P3 database RPC.
 * For an approved correction, the API requires an explicit apply mode.
 */
export async function reviewSubmission({
  supabaseClient,
  submissionId,
  action,
  note,
  correctionResolution = null,
}) {
  if (!supabaseClient || typeof supabaseClient.rpc !== "function") {
    throw new SubmissionReviewServiceError("Supabase server client tidak tersedia", {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      status: 500,
    });
  }

  const normalizedNote = validateReviewInput({
    submissionId,
    action,
    note,
    correctionResolution,
  });

  const { data, error } = await supabaseClient.rpc("review_umkm_submission", {
    p_submission_id: submissionId,
    p_action: action,
    p_note: normalizedNote,
    p_visible_to_applicant: true,
    p_correction_resolution: correctionResolution,
  });

  if (error) throw mapRpcError(error);
  if (!data || data.submissionId !== submissionId || !data.status || !data.reviewId) {
    throw new SubmissionReviewServiceError("Database mengembalikan hasil review yang tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  return {
    submissionId: data.submissionId,
    status: data.status,
    reviewId: data.reviewId,
    reviewedAt: data.reviewedAt ?? null,
    correctionResolution: data.correctionResolution ?? null,
  };
}

export function requiresCorrectionResolution({ submissionType, action }) {
  return submissionType === SUBMISSION_TYPE.CORRECTION && action === SUBMISSION_ACTION.APPROVE;
}
