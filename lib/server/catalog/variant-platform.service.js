import {
  Sprint3ServiceError,
  SPRINT3_ERROR,
  assertSprint3NoError,
} from "../sprint3/errors.js";
import {
  hasOwnProperty,
  optionalIsoDate,
} from "../sprint3/validation.js";
import {
  isPlainObject,
  optionalEnum,
  optionalNumber,
  optionalString,
  optionalUuid,
  requiredEnum,
  requiredNumber,
  requiredUuid,
} from "../catalog/validation.js";

const AVAILABILITY_STATUSES = ["available", "unavailable", "unknown"];

const VARIANT_PRICE_COLUMNS = [
  "id",
  "offer_id",
  "variant_option_id",
  "additional_price",
  "currency",
  "source_type",
  "source_reference",
  "recorded_at",
  "created_at",
  "variant_options(id,name,variant_group_id)",
].join(",");

const VARIANT_AVAILABILITY_COLUMNS = [
  "id",
  "offer_id",
  "variant_option_id",
  "status",
  "source_type",
  "recorded_at",
  "created_at",
  "variant_options(id,name,variant_group_id)",
].join(",");

function assertClient(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw new Sprint3ServiceError("Supabase client tidak tersedia", {
      code: SPRINT3_ERROR.FETCH_FAILED,
      status: 500,
    });
  }
}

function requireBodyObject(body) {
  if (!isPlainObject(body)) {
    throw new Sprint3ServiceError("Body request harus berupa object", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return body;
}

function toNumber(value, fallback = null) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeCurrency(value) {
  if (value === undefined || value === null || value === "") {
    return "IDR";
  }

  const currency = String(value).trim().toUpperCase();

  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Sprint3ServiceError("currency harus berupa 3 huruf", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return currency;
}

function mapVariantOption(row) {
  const option = Array.isArray(row.variant_options)
    ? row.variant_options[0] ?? null
    : row.variant_options ?? null;

  if (!option) {
    return null;
  }

  return {
    id: option.id,
    name: option.name,
    variantGroupId: option.variant_group_id ?? null,
  };
}

function mapVariantPriceRow(row, fallbackOption = null) {
  return {
    id: row.id,
    offerId: row.offer_id,
    variantOptionId: row.variant_option_id,
    variantOption: mapVariantOption(row) ?? fallbackOption,
    additionalPrice: toNumber(row.additional_price, 0),
    currency: row.currency ?? "IDR",
    sourceType: row.source_type ?? "manual",
    sourceReference: row.source_reference ?? null,
    recordedAt: row.recorded_at ?? null,
    createdAt: row.created_at ?? null,
  };
}

function mapVariantAvailabilityRow(row, fallbackOption = null) {
  return {
    id: row.id,
    offerId: row.offer_id,
    variantOptionId: row.variant_option_id,
    variantOption: mapVariantOption(row) ?? fallbackOption,
    status: row.status,
    sourceType: row.source_type ?? "manual",
    recordedAt: row.recorded_at ?? null,
    createdAt: row.created_at ?? null,
  };
}

async function loadOffer(supabaseClient, offerId) {
  const { data, error } = await supabaseClient
    .from("platform_offers")
    .select("id,product_id,platform_id,is_active")
    .eq("id", requiredUuid(offerId, "offerId"))
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal membaca penawaran platform",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  if (!data) {
    throw new Sprint3ServiceError("Penawaran platform tidak ditemukan", {
      code: SPRINT3_ERROR.OFFER_NOT_FOUND,
      status: 404,
    });
  }

  return data;
}

async function loadVariantOptionForOffer(
  supabaseClient,
  offer,
  variantOptionId
) {
  const optionId = requiredUuid(variantOptionId, "variantOptionId");
  const { data: option, error: optionError } = await supabaseClient
    .from("variant_options")
    .select("id,name,variant_group_id,is_active")
    .eq("id", optionId)
    .maybeSingle();

  assertSprint3NoError(optionError, {
    message: "Gagal membaca opsi varian",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  if (!option) {
    throw new Sprint3ServiceError("Opsi varian tidak ditemukan", {
      code: SPRINT3_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }

  const { data: group, error: groupError } = await supabaseClient
    .from("variant_groups")
    .select("id,product_id")
    .eq("id", option.variant_group_id)
    .maybeSingle();

  assertSprint3NoError(groupError, {
    message: "Gagal membaca kelompok varian",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  if (!group) {
    throw new Sprint3ServiceError("Kelompok varian tidak ditemukan", {
      code: SPRINT3_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }

  if (group.product_id !== offer.product_id) {
    throw new Sprint3ServiceError(
      "Opsi varian tidak termasuk produk untuk offer ini",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }

  return {
    id: option.id,
    name: option.name,
    variantGroupId: option.variant_group_id,
  };
}

function buildSourceFields(payload) {
  const fields = {
    source_type:
      optionalString(payload.sourceType, "sourceType", {
        maxLength: 40,
      }) ?? "manual",
    recorded_at:
      optionalIsoDate(payload.recordedAt, "recordedAt") ??
      new Date().toISOString(),
  };

  if (hasOwnProperty(payload, "sourceReference")) {
    fields.source_reference = optionalString(
      payload.sourceReference,
      "sourceReference",
      { maxLength: 500 }
    );
  }

  return fields;
}

export async function listVariantPrices({
  supabaseClient,
  offerId,
  page,
  pageSize,
  from,
  to,
  variantOptionId,
}) {
  assertClient(supabaseClient);
  await loadOffer(supabaseClient, offerId);

  let query = supabaseClient
    .from("platform_variant_prices")
    .select(VARIANT_PRICE_COLUMNS, { count: "exact" })
    .eq("offer_id", offerId)
    .order("recorded_at", { ascending: false });

  const optionId = optionalUuid(variantOptionId, "variantOptionId");
  if (optionId) {
    query = query.eq("variant_option_id", optionId);
  }

  const { data, error, count } = await query.range(from, to);

  assertSprint3NoError(error, {
    message: "Gagal membaca riwayat harga varian platform",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return {
    items: (data ?? []).map((row) => mapVariantPriceRow(row)),
    pagination: {
      page,
      pageSize,
      total: count ?? 0,
    },
  };
}

export async function appendVariantPrice({
  supabaseClient,
  offerId,
  body,
}) {
  assertClient(supabaseClient);
  const payload = requireBodyObject(body);
  const offer = await loadOffer(supabaseClient, offerId);
  const option = await loadVariantOptionForOffer(
    supabaseClient,
    offer,
    payload.variantOptionId
  );

  const values = {
    offer_id: offer.id,
    variant_option_id: option.id,
    additional_price: requiredNumber(
      payload.additionalPrice,
      "additionalPrice",
      { min: 0, max: 1_000_000_000_000 }
    ),
    currency: normalizeCurrency(payload.currency),
    ...buildSourceFields(payload),
  };

  const { data, error } = await supabaseClient
    .from("platform_variant_prices")
    .insert(values)
    .select(VARIANT_PRICE_COLUMNS)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal menambahkan harga varian platform",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  return mapVariantPriceRow(data, option);
}

export async function listVariantAvailability({
  supabaseClient,
  offerId,
  page,
  pageSize,
  from,
  to,
  variantOptionId,
}) {
  assertClient(supabaseClient);
  await loadOffer(supabaseClient, offerId);

  let query = supabaseClient
    .from("platform_variant_availability")
    .select(VARIANT_AVAILABILITY_COLUMNS, { count: "exact" })
    .eq("offer_id", offerId)
    .order("recorded_at", { ascending: false });

  const optionId = optionalUuid(variantOptionId, "variantOptionId");
  if (optionId) {
    query = query.eq("variant_option_id", optionId);
  }

  const { data, error, count } = await query.range(from, to);

  assertSprint3NoError(error, {
    message: "Gagal membaca riwayat ketersediaan varian platform",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return {
    items: (data ?? []).map((row) => mapVariantAvailabilityRow(row)),
    pagination: {
      page,
      pageSize,
      total: count ?? 0,
    },
  };
}

export async function appendVariantAvailability({
  supabaseClient,
  offerId,
  body,
}) {
  assertClient(supabaseClient);
  const payload = requireBodyObject(body);
  const offer = await loadOffer(supabaseClient, offerId);
  const option = await loadVariantOptionForOffer(
    supabaseClient,
    offer,
    payload.variantOptionId
  );

  const values = {
    offer_id: offer.id,
    variant_option_id: option.id,
    status: requiredEnum(
      payload.status,
      "status",
      AVAILABILITY_STATUSES
    ),
    ...buildSourceFields(payload),
  };

  delete values.source_reference;

  const { data, error } = await supabaseClient
    .from("platform_variant_availability")
    .insert(values)
    .select(VARIANT_AVAILABILITY_COLUMNS)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal menambahkan ketersediaan varian platform",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  return mapVariantAvailabilityRow(data, option);
}

export function parseAvailabilityStatus(value) {
  return optionalEnum(value, "status", AVAILABILITY_STATUSES);
}

export function parseOptionalVariantPrice(value) {
  return optionalNumber(value, "additionalPrice", { min: 0 });
}
