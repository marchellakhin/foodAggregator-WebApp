import {
  ADMIN_ROLE,
  AuthError,
  getCurrentUser,
  getUserRole,
  USER_ROLE,
} from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api/response";
import { createClient } from "@/lib/supabase/server";
import {
  AttachmentServiceError,
  createAttachmentDownloadUrl,
  listSubmissionAttachments,
  uploadSubmissionAttachment,
} from "./attachment.service.js";

async function getAttachmentContext() {
  const supabaseClient = await createClient();
  const user = await getCurrentUser(supabaseClient);

  if (!user) {
    throw new AuthError("Autentikasi diperlukan", {
      status: 401,
      code: "UNAUTHENTICATED",
    });
  }

  const role = await getUserRole(user.id, supabaseClient);
  if (![USER_ROLE, ADMIN_ROLE].includes(role)) {
    throw new AuthError("Akses lampiran hanya tersedia untuk User dan Admin", {
      status: 403,
      code: "FORBIDDEN",
    });
  }

  return { supabaseClient, user, role };
}

function toErrorResponse(error, operation) {
  if (error instanceof AuthError || error instanceof AttachmentServiceError) {
    return jsonError(error.code, error.message, error.status);
  }

  console.error(`P3 attachment ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat memproses lampiran",
    500
  );
}

/** GET /api/umkm/submissions/[id]/attachments */
export async function handleListSubmissionAttachments(submissionId) {
  try {
    const { supabaseClient, user, role } = await getAttachmentContext();
    const items = await listSubmissionAttachments({
      supabaseClient,
      userId: user.id,
      submissionId,
      isAdmin: role === ADMIN_ROLE,
    });

    return jsonOk({ items });
  } catch (error) {
    return toErrorResponse(error, "list");
  }
}

/** POST /api/umkm/submissions/[id]/attachments, multipart field: file */
export async function handleUploadSubmissionAttachment(request, submissionId) {
  try {
    const { supabaseClient, user, role } = await getAttachmentContext();

    if (role !== USER_ROLE) {
      return jsonError("FORBIDDEN", "Hanya User pemilik pengajuan yang dapat mengunggah lampiran", 403);
    }

    let formData;
    try {
      formData = await request.formData();
    } catch {
      return jsonError("INVALID_MULTIPART_FORM_DATA", "Request harus menggunakan multipart/form-data", 400);
    }

    const file = formData.get("file");
    const attachment = await uploadSubmissionAttachment({
      supabaseClient,
      userId: user.id,
      submissionId,
      file,
    });

    return jsonOk(attachment, 201);
  } catch (error) {
    return toErrorResponse(error, "upload");
  }
}

/** GET /api/umkm/attachments/[id]/download */
export async function handleCreateAttachmentDownloadUrl(attachmentId) {
  try {
    const { supabaseClient, user } = await getAttachmentContext();
    const result = await createAttachmentDownloadUrl({
      supabaseClient,
      userId: user.id,
      attachmentId,
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "download URL");
  }
}
