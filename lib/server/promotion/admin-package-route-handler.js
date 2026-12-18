import {
  ADMIN_ROLE,
  AuthError,
  getCurrentUser,
  getUserRole,
} from "@/lib/auth";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";
import { createClient } from "@/lib/supabase/server";
import {
  createPromotionPackage,
  deactivatePromotionPackage,
  listPromotionPackagesForAdmin,
  PromotionPackageServiceError,
  updatePromotionPackage,
} from "./package.service.js";

async function getAdminContext() {
  const supabaseClient = await createClient();
  const user = await getCurrentUser(supabaseClient);

  if (!user) {
    throw new AuthError("Authentication required", {
      status: 401,
      code: "UNAUTHENTICATED",
    });
  }

  const role = await getUserRole(user.id, supabaseClient);
  if (role !== ADMIN_ROLE) {
    throw new AuthError("Admin access required", {
      status: 403,
      code: "FORBIDDEN",
    });
  }

  return { supabaseClient, adminId: user.id };
}

function toErrorResponse(error, operation) {
  if (error instanceof AuthError || error instanceof PromotionPackageServiceError) {
    return jsonError(error.code, error.message, error.status);
  }

  console.error(`P3 Admin promotion package ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "An error occurred while managing promotion packages",
    500
  );
}


export async function handleListPromotionPackagesForAdmin() {
  try {
    const { supabaseClient } = await getAdminContext();
    const items = await listPromotionPackagesForAdmin(supabaseClient);
    return jsonOk({ items });
  } catch (error) {
    return toErrorResponse(error, "list");
  }
}

export async function handleCreatePromotionPackage(request) {
  try {
    const { body, error: parseError } = await readJsonBody(request);
    if (parseError) return parseError;

    const { supabaseClient, adminId } = await getAdminContext();
    const result = await createPromotionPackage({ supabaseClient, adminId, body });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create");
  }
}

export async function handleUpdatePromotionPackage(request, packageId) {
  try {
    const { body, error: parseError } = await readJsonBody(request);
    if (parseError) return parseError;

    const { supabaseClient, adminId } = await getAdminContext();
    const result = await updatePromotionPackage({
      supabaseClient,
      adminId,
      packageId,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update");
  }
}

export async function handleDeactivatePromotionPackage(packageId) {
  try {
    const { supabaseClient, adminId } = await getAdminContext();
    const result = await deactivatePromotionPackage({
      supabaseClient,
      adminId,
      packageId,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "deactivate");
  }
}
