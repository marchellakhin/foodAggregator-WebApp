import { updateRestaurant } from "../catalog/catalog-admin.service.js";
import {
  optionalString,
  optionalUrl,
  requiredString,
} from "../catalog/validation.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESTAURANT_CORRECTION_FIELDS = Object.freeze({
  name: "name",
  description: "description",
  address: "address",
  image_url: "imageUrl",
  imageUrl: "imageUrl",
});

export class CorrectionApplicationError extends Error {
  constructor(message, { code = "CORRECTION_APPLICATION_ERROR", status = 500, cause } = {}) {
    super(message);
    this.name = "CorrectionApplicationError";
    this.code = code;
    this.status = status;
    if (cause) this.cause = cause;
  }
}

function mapDatabaseError(error) {
  const known = {
    "28000": ["UNAUTHENTICATED", "Autentikasi diperlukan", 401],
    "42501": ["FORBIDDEN", "Aksi ini hanya dapat dilakukan Admin", 403],
    P0002: ["SUBMISSION_NOT_FOUND", "Pengajuan tidak ditemukan", 404],
  };
  const mapped = known[error?.code];
  return new CorrectionApplicationError(
    mapped?.[1] ?? "Gagal mengambil data koreksi",
    {
      code: mapped?.[0] ?? "CORRECTION_APPLICATION_READ_FAILED",
      status: mapped?.[2] ?? 500,
      cause: error,
    }
  );
}

function buildRestaurantPatch(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new CorrectionApplicationError("Tidak ada item koreksi untuk diterapkan", {
      code: "CORRECTION_ITEMS_NOT_FOUND",
      status: 409,
    });
  }

  const patch = {};
  for (const item of items) {
    const targetField = RESTAURANT_CORRECTION_FIELDS[item.field_key];
    if (!targetField) {
      throw new CorrectionApplicationError(
        `Field koreksi '${item.field_key}' belum didukung untuk penerapan otomatis`,
        { code: "CORRECTION_FIELD_NOT_SUPPORTED", status: 422 }
      );
    }
    if (Object.hasOwn(patch, targetField)) {
      throw new CorrectionApplicationError("Satu field restoran tidak boleh dikoreksi lebih dari satu kali dalam pengajuan yang sama", {
        code: "DUPLICATE_CORRECTION_FIELD",
        status: 422,
      });
    }
    try {
      if (targetField === "name") {
        patch[targetField] = requiredString(item.proposed_value, "name", { maxLength: 200 });
      } else if (targetField === "description") {
        patch[targetField] = optionalString(item.proposed_value, "description");
      } else if (targetField === "address") {
        patch[targetField] = optionalString(item.proposed_value, "address", { maxLength: 1000 });
      } else if (targetField === "imageUrl") {
        patch[targetField] = optionalUrl(item.proposed_value, "imageUrl");
      }
    } catch (error) {
      throw new CorrectionApplicationError(
        error?.message ?? `Nilai koreksi '${item.field_key}' tidak valid`,
        {
          code: "CORRECTION_FIELD_INVALID",
          status: 422,
          cause: error,
        }
      );
    }
  }
  return patch;
}

/**
 * Applies approved restaurant-profile corrections using P2's official
 * updateRestaurant service. Only restaurant fields are supported for automatic
 * application in this iteration; other field keys must use manual handling.
 * The operation is idempotent, so Admin can retry if the final marker RPC fails.
 */
export async function applyApprovedCorrection({ supabaseClient, submissionId }) {
  if (!supabaseClient || typeof supabaseClient.from !== "function" || typeof supabaseClient.rpc !== "function") {
    throw new CorrectionApplicationError("Supabase server client tidak tersedia", {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      status: 500,
    });
  }
  if (typeof submissionId !== "string" || !UUID_PATTERN.test(submissionId)) {
    throw new CorrectionApplicationError("ID pengajuan tidak valid", {
      code: "INVALID_SUBMISSION_ID",
      status: 400,
    });
  }

  const { data: submission, error: submissionError } = await supabaseClient
    .from("umkm_submissions")
    .select("id,restaurant_id,submission_type,status,correction_resolution,correction_applied_at")
    .eq("id", submissionId)
    .maybeSingle();

  if (submissionError) throw mapDatabaseError(submissionError);
  if (!submission) {
    throw new CorrectionApplicationError("Pengajuan tidak ditemukan", {
      code: "SUBMISSION_NOT_FOUND",
      status: 404,
    });
  }
  if (submission.submission_type !== "correction" || submission.status !== "approved") {
    throw new CorrectionApplicationError("Hanya koreksi yang sudah disetujui dapat diterapkan", {
      code: "CORRECTION_NOT_APPROVED",
      status: 409,
    });
  }
  if (submission.correction_resolution !== "automatic") {
    throw new CorrectionApplicationError("Pengajuan ini ditetapkan untuk pembaruan manual", {
      code: "CORRECTION_MANUAL_ONLY",
      status: 409,
    });
  }
  if (submission.correction_applied_at) {
    return {
      submissionId,
      status: "applied",
      appliedAt: submission.correction_applied_at,
      alreadyApplied: true,
    };
  }

  const { data: items, error: itemsError } = await supabaseClient
    .from("correction_submission_items")
    .select("field_key,proposed_value,sort_order")
    .eq("correction_submission_id", submissionId)
    .order("sort_order", { ascending: true });

  if (itemsError) throw mapDatabaseError(itemsError);
  const patch = buildRestaurantPatch(items);

  try {
    await updateRestaurant({
      supabaseClient,
      restaurantId: submission.restaurant_id,
      body: patch,
    });
  } catch (error) {
    throw new CorrectionApplicationError(
      error?.message ?? "Service katalog P2 gagal menerapkan koreksi",
      {
        code: error?.code ?? "CATALOG_CORRECTION_FAILED",
        status: error?.status ?? 500,
        cause: error,
      }
    );
  }

  // If this marker call fails after the P2 update, repeating the operation is
  // safe because the patch writes the same proposed values again.
  const { data: marked, error: markError } = await supabaseClient.rpc(
    "mark_umkm_correction_submission_applied",
    { p_submission_id: submissionId }
  );
  if (markError) {
    throw new CorrectionApplicationError("Koreksi sudah diterapkan, tetapi status penerapannya belum berhasil dicatat. Admin dapat mencoba ulang.", {
      code: "CORRECTION_APPLIED_MARK_FAILED",
      status: 503,
      cause: markError,
    });
  }

  return {
    submissionId,
    status: "applied",
    appliedAt: marked?.correctionAppliedAt ?? new Date().toISOString(),
    alreadyApplied: false,
  };
}

export { buildRestaurantPatch };
