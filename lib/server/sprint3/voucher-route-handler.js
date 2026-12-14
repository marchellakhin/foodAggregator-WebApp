import { AuthError } from "@/lib/auth";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";
import { createClient } from "@/lib/supabase/server";
import { CatalogServiceError } from "@/lib/server/catalog/errors.js";
import {
  getSearchParam,
  optionalBoolean,
  optionalEnum,
  parsePagination,
} from "@/lib/server/catalog/validation.js";
import { getAdminContext } from "@/lib/server/sprint3/context.js";
import { Sprint3ServiceError } from "@/lib/server/sprint3/errors.js";
import {
  VOUCHER_VERIFICATION_STATUSES,
  createVoucher,
  deleteVoucher,
  estimateVoucher,
  getAdminVoucher,
  listAdminVouchers,
  updateVoucher,
} from "@/lib/server/sprint3/voucher.service.js";

function toErrorResponse(error, operation) {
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

  console.error(`Sprint 3 P2 voucher ${operation} failed`, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Terjadi kesalahan saat memproses voucher",
    500
  );
}

function getOptionalText(searchParams, names) {
  const value = getSearchParam(searchParams, names);
  return value ? String(value).trim() : null;
}

export async function handleAdminListVouchers(request, override) {
  try {
    const { supabaseClient } = await getAdminContext(override);
    const searchParams = new URL(request.url).searchParams;
    const pagination = parsePagination(searchParams);

    const result = await listAdminVouchers({
      supabaseClient,
      ...pagination,
      platform: getOptionalText(searchParams, ["platform", "platformCode"]),
      isActive: optionalBoolean(
        getSearchParam(searchParams, ["isActive"]),
        "isActive"
      ),
      verificationStatus: optionalEnum(
        getSearchParam(searchParams, ["verificationStatus"]),
        "verificationStatus",
        VOUCHER_VERIFICATION_STATUSES
      ),
      keyword: getOptionalText(searchParams, ["keyword", "q", "search"]),
    });

    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "list vouchers");
  }
}

export async function handleAdminCreateVoucher(request, override) {
  try {
    const { supabaseClient } = await getAdminContext(override);
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await createVoucher({ supabaseClient, body });
    return jsonOk(result, 201);
  } catch (error) {
    return toErrorResponse(error, "create voucher");
  }
}

export async function handleAdminGetVoucher(voucherId, override) {
  try {
    const { supabaseClient } = await getAdminContext(override);
    const result = await getAdminVoucher({ supabaseClient, voucherId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "get voucher");
  }
}

export async function handleAdminUpdateVoucher(request, voucherId, override) {
  try {
    const { supabaseClient } = await getAdminContext(override);
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await updateVoucher({
      supabaseClient,
      voucherId,
      body,
    });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "update voucher");
  }
}

export async function handleAdminDeleteVoucher(voucherId, override) {
  try {
    const { supabaseClient } = await getAdminContext(override);
    const result = await deleteVoucher({ supabaseClient, voucherId });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "delete voucher");
  }
}

export async function handleEstimateVoucher(request, override = {}) {
  try {
    const supabaseClient =
      override?.supabaseClient ?? (await createClient());
    const { body, error } = await readJsonBody(request);
    if (error) {
      return error;
    }

    const result = await estimateVoucher({ supabaseClient, body });
    return jsonOk(result);
  } catch (error) {
    return toErrorResponse(error, "estimate voucher");
  }
}
