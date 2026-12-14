import { AuthError } from "@/lib/auth";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";
import { CatalogServiceError } from "@/lib/server/catalog/errors.js";
import { getOptionalUserContext } from "@/lib/server/sprint3/context.js";
import { Sprint3ServiceError } from "@/lib/server/sprint3/errors.js";
import { comparePlatformPrices } from "@/lib/server/sprint3/comparison.service.js";

function toErrorResponse(error) {
  if (
    error instanceof AuthError ||
    error instanceof CatalogServiceError ||
    error instanceof Sprint3ServiceError
  ) {
    return jsonError(
      error.code,
      error.message,
      error.status,
      error.details
    );
  }

  console.error("Sprint 3 P2 comparison failed", error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat membandingkan harga",
    500
  );
}

export async function handleComparePrices(request, override) {
  try {
    const { supabaseClient, user } = await getOptionalUserContext(override);
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await comparePlatformPrices({
      supabaseClient,
      user,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error);
  }
}
