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
  getSubmissionDetail,
  listAdminSubmissions,
  listUserSubmissions,
  SubmissionReadServiceError,
} from "./read.service.js";

async function getSubmissionReadContext(allowedRoles) {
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
    throw new AuthError("Kamu tidak memiliki akses untuk membaca pengajuan ini", {
      status: 403,
      code: "FORBIDDEN",
    });
  }

  return { supabaseClient, user, role };
}

function toErrorResponse(error, operation) {
  if (error instanceof AuthError || error instanceof SubmissionReadServiceError) {
    return jsonError(error.code, error.message, error.status);
  }

  console.error(`P3 submission ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat mengambil data pengajuan",
    500
  );
}

function parseOptionalInteger(searchParams, key) {
  const value = searchParams.get(key);
  if (value === null || value === "") {
    return undefined;
  }

  if (!/^\d+$/.test(value)) {
    return Number.NaN;
  }

  return Number(value);
}

function parseListOptions(request) {
  const searchParams = new URL(request.url).searchParams;
  return {
    page: parseOptionalInteger(searchParams, "page"),
    pageSize: parseOptionalInteger(searchParams, "pageSize"),
    type: searchParams.get("type") || undefined,
    status: searchParams.get("status") || undefined,
  };
}

/** GET /api/umkm/submissions — daftar pengajuan milik User session. */
export async function handleListUserSubmissions(request) {
  try {
    const { supabaseClient, user } = await getSubmissionReadContext([USER_ROLE]);
    const items = await listUserSubmissions(
      supabaseClient,
      user.id,
      parseListOptions(request)
    );

    return jsonOk(items);
  } catch (error) {
    return toErrorResponse(error, "list");
  }
}

/** GET /api/admin/submissions — daftar pengajuan untuk Admin. */
export async function handleListAdminSubmissions(request) {
  try {
    const { supabaseClient } = await getSubmissionReadContext([ADMIN_ROLE]);
    const items = await listAdminSubmissions(
      supabaseClient,
      parseListOptions(request)
    );

    return jsonOk(items);
  } catch (error) {
    return toErrorResponse(error, "admin list");
  }
}

/** GET /api/umkm/submissions/[id] — pemilik atau Admin. */
export async function handleGetSubmissionDetail(submissionId) {
  try {
    const { supabaseClient, user, role } = await getSubmissionReadContext([
      USER_ROLE,
      ADMIN_ROLE,
    ]);
    const detail = await getSubmissionDetail(supabaseClient, submissionId, {
      applicantId: user.id,
      isAdmin: role === ADMIN_ROLE,
    });

    return jsonOk(detail);
  } catch (error) {
    return toErrorResponse(error, "detail");
  }
}
/** GET /api/admin/submissions/[id] — detail review khusus Admin. */
export async function handleGetAdminSubmissionDetail(submissionId) {
  try {
    const { supabaseClient } = await getSubmissionReadContext([ADMIN_ROLE]);
    const detail = await getSubmissionDetail(supabaseClient, submissionId, {
      isAdmin: true,
    });

    return jsonOk(detail);
  } catch (error) {
    return toErrorResponse(error, "admin detail");
  }
}
