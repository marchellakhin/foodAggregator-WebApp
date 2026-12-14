import {
  ADMIN_ROLE,
  AuthError,
  getCurrentUser,
  getUserRole,
  USER_ROLE,
} from "@/lib/auth";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";
import { createClient } from "@/lib/supabase/server";
import {
  cancelPromotionSubmission,
  resubmitSubmission,
  SubmissionApplicantActionError,
} from "./applicant-action.service.js";
import {
  applyApprovedCorrection,
  buildRestaurantPatch,
  CorrectionApplicationError,
} from "./correction-application.service.js";
import {
  getSubmissionDetail,
  SubmissionReadServiceError,
} from "./read.service.js";
import {
  requiresCorrectionResolution,
  reviewSubmission,
  SubmissionReviewServiceError,
} from "./review.service.js";

async function getActionContext(allowedRoles) {
  const supabaseClient = await createClient();
  const user = await getCurrentUser(supabaseClient);

  if (!user) {
    throw new AuthError("Autentikasi diperlukan", {
      status: 401,
      code: "UNAUTHENTICATED",
    });
  }

  const role = await getUserRole(user.id, supabaseClient);
  if (!allowedRoles.includes(role)) {
    throw new AuthError("Kamu tidak memiliki akses untuk melakukan tindakan ini", {
      status: 403,
      code: "FORBIDDEN",
    });
  }

  return { supabaseClient, user, role };
}

function toErrorResponse(error, operation) {
  const knownErrors = [
    AuthError,
    SubmissionApplicantActionError,
    SubmissionReadServiceError,
    SubmissionReviewServiceError,
    CorrectionApplicationError,
  ];
  if (knownErrors.some((ErrorType) => error instanceof ErrorType)) {
    return jsonError(error.code, error.message, error.status);
  }

  console.error(`P3 submission ${operation} failed`, error);
  return jsonError("INTERNAL_ERROR", "Terjadi kesalahan saat memproses pengajuan", 500);
}

export async function handleResubmitSubmission(request, submissionId) {
  try {
    const { supabaseClient } = await getActionContext([USER_ROLE]);
    const { body, error: parseError } = await readJsonBody(request);
    if (parseError) return parseError;

    const result = await resubmitSubmission({
      supabaseClient,
      submissionId,
      details: body?.details,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "resubmit");
  }
}

export async function handleCancelPromotionSubmission(request, submissionId) {
  try {
    const { supabaseClient } = await getActionContext([USER_ROLE]);
    const { body, error: parseError } = await readJsonBody(request);
    if (parseError) return parseError;

    const result = await cancelPromotionSubmission({
      supabaseClient,
      submissionId,
      reason: body?.reason,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "cancel");
  }
}

export async function handleReviewSubmission(request, submissionId) {
  try {
    const { supabaseClient } = await getActionContext([ADMIN_ROLE]);
    const { body, error: parseError } = await readJsonBody(request);
    if (parseError) return parseError;

    const current = await getSubmissionDetail(supabaseClient, submissionId, { isAdmin: true });
    const correctionResolution = body?.correctionResolution ?? null;

    if (requiresCorrectionResolution({ submissionType: current.type, action: body?.action })) {
      if (correctionResolution !== "automatic" && correctionResolution !== "manual") {
        return jsonError(
          "CORRECTION_RESOLUTION_REQUIRED",
          "Pilih penerapan otomatis atau pembaruan manual untuk koreksi yang disetujui",
          400
        );
      }
      if (correctionResolution === "automatic") {
        // Fail before changing the submission status if one of the requested
        // fields cannot be passed safely to P2's restaurant update service.
        buildRestaurantPatch(current.details?.correction?.items);
      }
    } else if (correctionResolution !== null) {
      return jsonError(
        "INVALID_CORRECTION_RESOLUTION",
        "correctionResolution hanya berlaku saat menyetujui pengajuan koreksi",
        400
      );
    }

    const reviewed = await reviewSubmission({
      supabaseClient,
      submissionId,
      action: body?.action,
      note: body?.note,
      correctionResolution,
    });

    if (requiresCorrectionResolution({ submissionType: current.type, action: body?.action })) {
      if (correctionResolution === "manual") {
        return jsonOk({
          ...reviewed,
          correctionApplication: { mode: "manual", status: "manual_update_required" },
        });
      }

      try {
        const correctionApplication = await applyApprovedCorrection({
          supabaseClient,
          submissionId,
        });
        return jsonOk({ ...reviewed, correctionApplication });
      } catch (applicationError) {
        // Approval/review is already committed atomically. Keep it approved and
        // expose a retryable application state rather than falsely rolling back
        // the review or reporting that the catalog update succeeded.
        console.error("P3 automatic correction application pending", {
          submissionId,
          code: applicationError?.code ?? "CORRECTION_APPLICATION_FAILED",
        });
        return jsonOk({
          ...reviewed,
          correctionApplication: {
            mode: "automatic",
            status: "pending",
            retryable: true,
            errorCode: applicationError?.code ?? "CORRECTION_APPLICATION_FAILED",
          },
        });
      }
    }

    return jsonOk(reviewed);
  } catch (error) {
    return toErrorResponse(error, "review");
  }
}

export async function handleApplyCorrection(submissionId) {
  try {
    const { supabaseClient } = await getActionContext([ADMIN_ROLE]);
    const result = await applyApprovedCorrection({ supabaseClient, submissionId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "apply correction");
  }
}
