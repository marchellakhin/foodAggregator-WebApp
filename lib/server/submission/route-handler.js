import { getCurrentUser, getUserRole, USER_ROLE, AuthError } from "@/lib/auth";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";
import { createClient } from "@/lib/supabase/server";
import { SubmissionServiceError } from "./submission.service.js";

/**
 * Shared handler for applicant-facing submission creation endpoints.
 * Identity and role always come from the verified Supabase cookie session.
 */
export async function handleApplicantSubmission(request, createSubmission) {
  try {
    const supabase = await createClient();
    const user = await getCurrentUser(supabase);

    if (!user) {
      return jsonError("UNAUTHENTICATED", "Autentikasi diperlukan", 401);
    }

    const role = await getUserRole(user.id, supabase);
    if (role !== USER_ROLE) {
      return jsonError("FORBIDDEN", "Pengajuan UMKM hanya dapat dibuat oleh akun User", 403);
    }

    const { body, error: parseError } = await readJsonBody(request);
    if (parseError) {
      return parseError;
    }

    const data = await createSubmission(supabase, body);
    return jsonOk(data, 201);
  } catch (error) {
    if (error instanceof AuthError) {
      return jsonError(error.code, error.message, error.status);
    }

    if (error instanceof SubmissionServiceError) {
      return jsonError(error.code, error.message, error.status);
    }

    // Do not expose raw database/provider errors to the browser.
    console.error("P3 submission endpoint failed", error);
    return jsonError("INTERNAL_ERROR", "Terjadi kesalahan saat memproses pengajuan", 500);
  }
}
