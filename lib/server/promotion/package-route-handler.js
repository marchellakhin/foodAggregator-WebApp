import {
  AuthError,
  getCurrentUser,
  getUserRole,
  USER_ROLE,
} from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api/response";
import { createClient } from "@/lib/supabase/server";
import {
  getActivePromotionPackageById,
  getActivePromotionPackages,
  PromotionPackageServiceError,
} from "./package.service.js";

async function getUserContext() {
  const supabaseClient = await createClient();
  const user = await getCurrentUser(supabaseClient);

  if (!user) {
    throw new AuthError("Authentication required", {
      status: 401,
      code: "UNAUTHENTICATED",
    });
  }

  const role = await getUserRole(user.id, supabaseClient);
  if (role !== USER_ROLE) {
    throw new AuthError("Promotion package endpoint is only available to Users", {
      status: 403,
      code: "FORBIDDEN",
    });
  }

  return { supabaseClient };
}

function toErrorResponse(error, operation) {
  if (error instanceof AuthError || error instanceof PromotionPackageServiceError) {
    return jsonError(error.code, error.message, error.status);
  }

  // Internal database/provider error details must not be sent to the browser.
  console.error(`P3 promotion package ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "An error occurred while retrieving promotion package data",
    500
  );
}

export async function handleGetPromotionPackages() {
  try {
    const { supabaseClient } = await getUserContext();
    const packages = await getActivePromotionPackages(supabaseClient);

    return jsonOk(packages);
  } catch (error) {
    return toErrorResponse(error, "list");
  }
}

export async function handleGetPromotionPackage(packageId) {
  try {
    const { supabaseClient } = await getUserContext();
    const promotionPackage = await getActivePromotionPackageById(
      supabaseClient,
      packageId
    );

    return jsonOk(promotionPackage);
  } catch (error) {
    return toErrorResponse(error, "detail");
  }
}
