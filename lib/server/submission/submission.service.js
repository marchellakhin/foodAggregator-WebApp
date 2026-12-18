import { SUBMISSION_TYPE } from "./constants.js";

export class SubmissionServiceError extends Error {
  constructor(message, { code = "SUBMISSION_ERROR", status = 400 } = {}) {
    super(message);
    this.name = "SubmissionServiceError";
    this.code = code;
    this.status = status;
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requiredString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new SubmissionServiceError(`${fieldName} wajib diisi`, {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  return value.trim();
}

function optionalString(value, fieldName) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  if (typeof value !== "string") {
    throw new SubmissionServiceError(`${fieldName} harus berupa teks`, {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  return value.trim() || null;
}

function requiredUuid(value, fieldName) {
  const normalized = requiredString(value, fieldName);

  if (!UUID_PATTERN.test(normalized)) {
    throw new SubmissionServiceError(`${fieldName} tidak valid`, {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  return normalized;
}

function mapDatabaseError(error) {
  const knownErrors = {
    "28000": ["UNAUTHENTICATED", "Autentikasi diperlukan", 401],
    "42501": ["FORBIDDEN", "Kamu tidak memiliki akses untuk melakukan tindakan ini", 403],
    "23505": ["RESTAURANT_ALREADY_VERIFIED", "Bisnis ini sudah memiliki klaim kepemilikan yang disetujui", 409],
    "23503": ["INVALID_REFERENCE", "Restoran atau paket promosi tidak ditemukan", 400],
    "23514": ["VALIDATION_ERROR", "Data pengajuan tidak memenuhi ketentuan", 400],
    "22023": ["VALIDATION_ERROR", "Data pengajuan tidak valid", 400],
    "22P02": ["VALIDATION_ERROR", "Format salah satu field tidak valid", 400],
  };

  const mapped = knownErrors[error?.code];
  if (mapped) {
    return new SubmissionServiceError(mapped[1], {
      code: mapped[0],
      status: mapped[2],
    });
  }

  return new SubmissionServiceError("Gagal menyimpan pengajuan", {
    code: "SUBMISSION_CREATE_FAILED",
    status: 500,
  });
}

async function callCreateRpc(supabase, functionName, parameters) {
  if (!supabase || typeof supabase.rpc !== "function") {
    throw new SubmissionServiceError("Supabase server client tidak tersedia", {
      code: "DATABASE_CLIENT_UNAVAILABLE",
      status: 500,
    });
  }

  const { data, error } = await supabase.rpc(functionName, parameters);

  if (error) {
    throw mapDatabaseError(error);
  }

  if (!data || typeof data !== "object" || !data.id) {
    throw new SubmissionServiceError("Database mengembalikan respons pengajuan yang tidak valid", {
      code: "INVALID_DATABASE_RESPONSE",
      status: 500,
    });
  }

  return data;
}

export async function createClaimSubmission(supabase, input) {
  const parameters = {
    p_restaurant_id: requiredUuid(input?.restaurantId, "restaurantId"),
    p_applicant_full_name: requiredString(input?.applicantFullName, "applicantFullName"),
    p_applicant_phone: requiredString(input?.applicantPhone, "applicantPhone"),
    p_business_relationship: requiredString(input?.businessRelationship, "businessRelationship"),
    p_social_media_url: optionalString(input?.socialMediaUrl, "socialMediaUrl"),
    p_official_contact: optionalString(input?.officialContact, "officialContact"),
    p_additional_information: optionalString(input?.additionalInformation, "additionalInformation"),
  };

  return callCreateRpc(supabase, "create_umkm_claim_submission", parameters);
}

export async function createCorrectionSubmission(supabase, input) {
  const restaurantId = requiredUuid(input?.restaurantId, "restaurantId");

  if (!Array.isArray(input?.items) || input.items.length === 0) {
    throw new SubmissionServiceError("Minimal satu item koreksi harus diisi", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  const items = input.items.map((item, index) => {
    const sortOrder = item?.sortOrder === undefined ? index : item.sortOrder;

    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      throw new SubmissionServiceError(`sortOrder item ke-${index + 1} tidak valid`, {
        code: "VALIDATION_ERROR",
        status: 400,
      });
    }

    return {
      fieldKey: requiredString(item?.fieldKey, `items[${index}].fieldKey`),
      fieldLabel: requiredString(item?.fieldLabel, `items[${index}].fieldLabel`),
      currentValue: optionalString(item?.currentValue, `items[${index}].currentValue`),
      proposedValue: requiredString(item?.proposedValue, `items[${index}].proposedValue`),
      reason: requiredString(item?.reason, `items[${index}].reason`),
      sortOrder,
    };
  });

  const parameters = {
    p_restaurant_id: restaurantId,
    p_items: items,
    p_additional_information: optionalString(input?.additionalInformation, "additionalInformation"),
  };

  return callCreateRpc(supabase, "create_umkm_correction_submission", parameters);
}

export async function createPromotionSubmission(supabase, input) {
  const restaurantId = requiredUuid(input?.restaurantId, "restaurantId");
  const packageId = requiredUuid(input?.packageId, "packageId");
  const promotionTitle = requiredString(input?.promotionTitle, "promotionTitle");
  const promotionDescription = optionalString(input?.promotionDescription, "promotionDescription");

  const startsAtDate =
    typeof input?.startsAt === "string" ? new Date(input.startsAt) : null;

  if (!startsAtDate || Number.isNaN(startsAtDate.getTime())) {
    throw new SubmissionServiceError("startsAt harus berupa tanggal yang valid", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  if (startsAtDate.getTime() <= Date.now()) {
    throw new SubmissionServiceError("startsAt harus berada di masa depan", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  const parameters = {
    p_restaurant_id: restaurantId,
    p_package_id: packageId,
    p_promotion_title: promotionTitle,
    p_promotion_description: promotionDescription,
    p_starts_at: startsAtDate.toISOString(),
  };

  return callCreateRpc(supabase, "create_umkm_promotion_submission", parameters);
}

export { SUBMISSION_TYPE };
