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
  getSearchParam,
  isPlainObject,
  optionalBoolean,
  optionalEnum,
  optionalNumber,
  optionalString,
  parsePagination,
  requiredEnum,
  requiredNumber,
  requiredString,
  sanitizeSearchTerm,
} from "../catalog/validation.js";
import { resolvePlatform } from "../catalog/platforms.js";

export const VOUCHER_DISCOUNT_TYPES = ["nominal", "percentage"];
export const VOUCHER_VERIFICATION_STATUSES = [
  "unverified",
  "verified",
  "incomplete",
];

const VOUCHER_COLUMNS = [
  "id",
  "platform_id",
  "code",
  "title",
  "description",
  "discount_type",
  "discount_value",
  "max_discount",
  "min_transaction",
  "currency",
  "starts_at",
  "ends_at",
  "terms",
  "verification_status",
  "source_type",
  "external_voucher_id",
  "is_active",
  "created_at",
  "updated_at",
  "platforms(id,code,name)",
].join(",");

function assertClient(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw new Sprint3ServiceError("Supabase client tidak tersedia", {
      code: SPRINT3_ERROR.FETCH_FAILED,
      status: 500,
    });
  }
}

function toNumber(value, fallback = null) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}

function mapPlatform(row, fallback = null) {
  const platform = Array.isArray(row.platforms)
    ? row.platforms[0] ?? null
    : row.platforms ?? fallback;

  if (!platform) {
    return null;
  }

  return {
    id: platform.id ?? row.platform_id ?? null,
    code: platform.code ?? null,
    name: platform.name ?? null,
  };
}

function mapVoucherRow(row, fallbackPlatform = null) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    platform: mapPlatform(row, fallbackPlatform),
    code: row.code,
    title: row.title,
    description: row.description ?? null,
    discountType: row.discount_type,
    discountValue: toNumber(row.discount_value, 0),
    maxDiscount: toNumber(row.max_discount),
    minTransaction: toNumber(row.min_transaction, 0),
    currency: row.currency ?? "IDR",
    startsAt: row.starts_at ?? null,
    endsAt: row.ends_at ?? null,
    terms: row.terms ?? null,
    verificationStatus: row.verification_status ?? "unverified",
    sourceType: row.source_type ?? "manual",
    externalVoucherId: row.external_voucher_id ?? null,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

function mapResolvedVoucher(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    platform: {
      id: row.platformId ?? null,
      code: row.platformCode ?? null,
      name: row.platformName ?? null,
    },
    code: row.code,
    title: row.title,
    description: row.description ?? null,
    discountType: row.discountType,
    discountValue: toNumber(row.discountValue, 0),
    maxDiscount: toNumber(row.maxDiscount),
    minTransaction: toNumber(row.minTransaction, 0),
    currency: row.currency ?? "IDR",
    startsAt: row.startsAt ?? null,
    endsAt: row.endsAt ?? null,
    terms: row.terms ?? null,
    verificationStatus: row.verificationStatus ?? "unverified",
    sourceType: row.sourceType ?? "manual",
    externalVoucherId: row.externalVoucherId ?? null,
    isActive: Boolean(row.isActive),
  };
}

function normalizeVoucherCode(value) {
  const code = requiredString(value, "code", { maxLength: 64 })
    .trim()
    .toUpperCase();

  if (!/^[A-Z0-9][A-Z0-9_-]{1,63}$/.test(code)) {
    throw new Sprint3ServiceError(
      "code hanya boleh berisi huruf, angka, garis bawah, atau tanda hubung",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }

  return code;
}

function normalizeCurrency(value) {
  if (value === undefined || value === null || value === "") {
    return "IDR";
  }

  const currency = requiredString(value, "currency", {
    maxLength: 3,
  }).toUpperCase();

  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Sprint3ServiceError("currency harus berupa 3 huruf", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  return currency;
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

function validateDiscountSemantics({
  discountType,
  discountValue,
  maxDiscount,
  startsAt,
  endsAt,
}) {
  const value = toNumber(discountValue, null);

  if (value === null || value <= 0) {
    throw new Sprint3ServiceError("discountValue harus lebih dari 0", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  if (discountType === "percentage" && value > 100) {
    throw new Sprint3ServiceError(
      "discountValue persentase maksimal 100",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }

  if (discountType === "nominal" && maxDiscount !== null && maxDiscount !== undefined) {
    throw new Sprint3ServiceError(
      "maxDiscount hanya berlaku untuk voucher persentase",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }

  if (maxDiscount !== null && maxDiscount !== undefined && maxDiscount <= 0) {
    throw new Sprint3ServiceError("maxDiscount harus lebih dari 0", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) {
    throw new Sprint3ServiceError(
      "endsAt harus setelah startsAt",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }
}

function parseOptionalVoucherNumber(value, field, { min = 0, max = 1_000_000_000_000 } = {}) {
  return optionalNumber(value, field, { min, max }) ?? null;
}

function buildVoucherValues(payload, platformId) {
  const discountType = requiredEnum(
    payload.discountType,
    "discountType",
    VOUCHER_DISCOUNT_TYPES
  );
  const discountValue = requiredNumber(
    payload.discountValue,
    "discountValue",
    { min: 0.01, max: 1_000_000_000_000 }
  );
  const maxDiscount = parseOptionalVoucherNumber(
    payload.maxDiscount,
    "maxDiscount"
  );
  const startsAt = optionalIsoDate(payload.startsAt, "startsAt");
  const endsAt = optionalIsoDate(payload.endsAt, "endsAt");

  validateDiscountSemantics({
    discountType,
    discountValue,
    maxDiscount,
    startsAt,
    endsAt,
  });

  return {
    platform_id: platformId,
    code: normalizeVoucherCode(payload.code),
    title: requiredString(payload.title, "title", { maxLength: 120 }),
    description: optionalString(payload.description, "description", {
      maxLength: 1000,
    }),
    discount_type: discountType,
    discount_value: discountValue,
    max_discount: maxDiscount,
    min_transaction: parseOptionalVoucherNumber(
      payload.minTransaction,
      "minTransaction"
    ) ?? 0,
    currency: normalizeCurrency(payload.currency),
    starts_at: startsAt,
    ends_at: endsAt,
    terms: optionalString(payload.terms, "terms", { maxLength: 2000 }),
    verification_status: optionalEnum(
      payload.verificationStatus,
      "verificationStatus",
      VOUCHER_VERIFICATION_STATUSES
    ) ?? "unverified",
    source_type: optionalString(payload.sourceType, "sourceType", {
      maxLength: 40,
    }) ?? "manual",
    external_voucher_id: optionalString(
      payload.externalVoucherId,
      "externalVoucherId",
      { maxLength: 200 }
    ),
    is_active: hasOwnProperty(payload, "isActive")
      ? optionalBoolean(payload.isActive, "isActive")
      : true,
  };
}

async function getVoucherRow(supabaseClient, voucherId) {
  const { data, error } = await supabaseClient
    .from("platform_vouchers")
    .select(VOUCHER_COLUMNS)
    .eq("id", voucherId)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal membaca voucher",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return data ?? null;
}

export async function listAdminVouchers({
  supabaseClient,
  page,
  pageSize,
  from,
  to,
  platform,
  isActive,
  verificationStatus,
  keyword,
}) {
  assertClient(supabaseClient);

  let query = supabaseClient
    .from("platform_vouchers")
    .select(VOUCHER_COLUMNS, { count: "exact" });

  if (platform) {
    const platformRow = await resolvePlatform(supabaseClient, platform);

    if (!platformRow) {
      throw new Sprint3ServiceError("Platform tidak ditemukan", {
        code: SPRINT3_ERROR.INVALID_REFERENCE,
        status: 400,
      });
    }

    query = query.eq("platform_id", platformRow.id);
  }

  if (typeof isActive === "boolean") {
    query = query.eq("is_active", isActive);
  }

  if (verificationStatus) {
    query = query.eq("verification_status", verificationStatus);
  }

  const term = sanitizeSearchTerm(keyword);

  if (term) {
    const like = `%${term}%`;
    query = query.or(`code.ilike.${like},title.ilike.${like}`);
  }

  query = query
    .order("created_at", { ascending: false })
    .range(from, to);

  const { data, error, count } = await query;

  assertSprint3NoError(error, {
    message: "Gagal membaca daftar voucher",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return {
    items: (data ?? []).map((row) => mapVoucherRow(row)),
    pagination: {
      page,
      pageSize,
      total: count ?? 0,
    },
  };
}

export async function getAdminVoucher({ supabaseClient, voucherId }) {
  assertClient(supabaseClient);

  const row = await getVoucherRow(supabaseClient, voucherId);

  if (!row) {
    throw new Sprint3ServiceError("Voucher tidak ditemukan", {
      code: SPRINT3_ERROR.VOUCHER_NOT_FOUND,
      status: 404,
    });
  }

  return mapVoucherRow(row);
}

export async function createVoucher({ supabaseClient, body }) {
  assertClient(supabaseClient);

  const payload = requireBodyObject(body);
  const platform = await resolvePlatform(
    supabaseClient,
    payload.platformCode ?? payload.platform
  );

  if (!platform) {
    throw new Sprint3ServiceError("Platform voucher tidak ditemukan", {
      code: SPRINT3_ERROR.INVALID_REFERENCE,
      status: 400,
    });
  }

  const values = buildVoucherValues(payload, platform.id);

  const { data, error } = await supabaseClient
    .from("platform_vouchers")
    .insert(values)
    .select(VOUCHER_COLUMNS)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal membuat voucher",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  return mapVoucherRow(data, platform);
}

export async function updateVoucher({
  supabaseClient,
  voucherId,
  body,
}) {
  assertClient(supabaseClient);

  const payload = requireBodyObject(body);
  const existing = await getVoucherRow(supabaseClient, voucherId);

  if (!existing) {
    throw new Sprint3ServiceError("Voucher tidak ditemukan", {
      code: SPRINT3_ERROR.VOUCHER_NOT_FOUND,
      status: 404,
    });
  }

  const patch = {};

  if (hasOwnProperty(payload, "platformCode") || hasOwnProperty(payload, "platform")) {
    const platform = await resolvePlatform(
      supabaseClient,
      payload.platformCode ?? payload.platform
    );

    if (!platform) {
      throw new Sprint3ServiceError("Platform voucher tidak ditemukan", {
        code: SPRINT3_ERROR.INVALID_REFERENCE,
        status: 400,
      });
    }

    patch.platform_id = platform.id;
  }

  if (hasOwnProperty(payload, "code")) {
    patch.code = normalizeVoucherCode(payload.code);
  }

  if (hasOwnProperty(payload, "title")) {
    patch.title = requiredString(payload.title, "title", {
      maxLength: 120,
    });
  }

  if (hasOwnProperty(payload, "description")) {
    patch.description = optionalString(payload.description, "description", {
      maxLength: 1000,
    });
  }

  if (hasOwnProperty(payload, "discountType")) {
    patch.discount_type = requiredEnum(
      payload.discountType,
      "discountType",
      VOUCHER_DISCOUNT_TYPES
    );
  }

  if (hasOwnProperty(payload, "discountValue")) {
    patch.discount_value = requiredNumber(
      payload.discountValue,
      "discountValue",
      { min: 0.01, max: 1_000_000_000_000 }
    );
  }

  if (hasOwnProperty(payload, "maxDiscount")) {
    patch.max_discount = parseOptionalVoucherNumber(
      payload.maxDiscount,
      "maxDiscount"
    );
  }

  if (hasOwnProperty(payload, "minTransaction")) {
    patch.min_transaction = parseOptionalVoucherNumber(
      payload.minTransaction,
      "minTransaction"
    ) ?? 0;
  }

  if (hasOwnProperty(payload, "currency")) {
    patch.currency = normalizeCurrency(payload.currency);
  }

  if (hasOwnProperty(payload, "startsAt")) {
    patch.starts_at = optionalIsoDate(payload.startsAt, "startsAt");
  }

  if (hasOwnProperty(payload, "endsAt")) {
    patch.ends_at = optionalIsoDate(payload.endsAt, "endsAt");
  }

  if (hasOwnProperty(payload, "terms")) {
    patch.terms = optionalString(payload.terms, "terms", {
      maxLength: 2000,
    });
  }

  if (hasOwnProperty(payload, "verificationStatus")) {
    patch.verification_status = requiredEnum(
      payload.verificationStatus,
      "verificationStatus",
      VOUCHER_VERIFICATION_STATUSES
    );
  }

  if (hasOwnProperty(payload, "sourceType")) {
    patch.source_type = optionalString(payload.sourceType, "sourceType", {
      maxLength: 40,
    }) ?? "manual";
  }

  if (hasOwnProperty(payload, "externalVoucherId")) {
    patch.external_voucher_id = optionalString(
      payload.externalVoucherId,
      "externalVoucherId",
      { maxLength: 200 }
    );
  }

  if (hasOwnProperty(payload, "isActive")) {
    patch.is_active = optionalBoolean(payload.isActive, "isActive");
  }

  if (Object.keys(patch).length === 0) {
    throw new Sprint3ServiceError(
      "Tidak ada perubahan voucher yang dikirim",
      {
        code: SPRINT3_ERROR.INVALID_INPUT,
        status: 400,
      }
    );
  }

  const discountType = patch.discount_type ?? existing.discount_type;
  const discountValue =
    patch.discount_value ?? toNumber(existing.discount_value, 0);
  const maxDiscount = hasOwnProperty(patch, "max_discount")
    ? patch.max_discount
    : toNumber(existing.max_discount);
  const startsAt = hasOwnProperty(patch, "starts_at")
    ? patch.starts_at
    : existing.starts_at;
  const endsAt = hasOwnProperty(patch, "ends_at")
    ? patch.ends_at
    : existing.ends_at;

  if (discountType === "nominal") {
    patch.max_discount = null;
  }

  validateDiscountSemantics({
    discountType,
    discountValue,
    maxDiscount: discountType === "nominal" ? null : maxDiscount,
    startsAt,
    endsAt,
  });

  patch.updated_at = new Date().toISOString();

  const { data, error } = await supabaseClient
    .from("platform_vouchers")
    .update(patch)
    .eq("id", voucherId)
    .select(VOUCHER_COLUMNS)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal memperbarui voucher",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  if (!data) {
    throw new Sprint3ServiceError("Voucher tidak ditemukan", {
      code: SPRINT3_ERROR.VOUCHER_NOT_FOUND,
      status: 404,
    });
  }

  return mapVoucherRow(data);
}

export async function deleteVoucher({ supabaseClient, voucherId }) {
  assertClient(supabaseClient);

  const { data, error } = await supabaseClient
    .from("platform_vouchers")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("id", voucherId)
    .select(VOUCHER_COLUMNS)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal menonaktifkan voucher",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  if (!data) {
    throw new Sprint3ServiceError("Voucher tidak ditemukan", {
      code: SPRINT3_ERROR.VOUCHER_NOT_FOUND,
      status: 404,
    });
  }

  return mapVoucherRow(data);
}

export async function resolveVoucherForEstimate({
  supabaseClient,
  platformCode,
  code,
}) {
  assertClient(supabaseClient);

  const normalizedPlatform = requiredString(platformCode, "platformCode", {
    maxLength: 40,
  })
    .trim()
    .toLowerCase();
  const normalizedCode = normalizeVoucherCode(code);

  const { data, error } = await supabaseClient.rpc(
    "resolve_platform_voucher",
    {
      p_platform_code: normalizedPlatform,
      p_code: normalizedCode,
    }
  );

  assertSprint3NoError(error, {
    message: "Gagal membaca voucher",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return mapResolvedVoucher(data);
}

function parseTime(value) {
  if (!value) {
    return null;
  }

  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function calculateVoucher({
  voucher,
  subtotal,
  now = new Date(),
}) {
  const normalizedSubtotal = Math.max(0, roundMoney(Number(subtotal) || 0));
  const nowTime = now instanceof Date ? now.getTime() : parseTime(now);
  const base = {
    applied: false,
    isEstimate: true,
    verificationStatus: voucher?.verificationStatus ?? "unverified",
    platform: voucher?.platform ?? null,
    voucherId: voucher?.id ?? null,
    code: voucher?.code ?? null,
    title: voucher?.title ?? null,
    discountType: voucher?.discountType ?? null,
    discountValue: toNumber(voucher?.discountValue),
    maxDiscount: toNumber(voucher?.maxDiscount),
    minTransaction: toNumber(voucher?.minTransaction, 0),
    currency: voucher?.currency ?? "IDR",
    startsAt: voucher?.startsAt ?? null,
    endsAt: voucher?.endsAt ?? null,
    terms: voucher?.terms ?? null,
    beforeDiscount: normalizedSubtotal,
    discountAmount: 0,
    afterDiscount: normalizedSubtotal,
    reason: null,
    message: null,
  };

  if (!voucher) {
    return {
      ...base,
      reason: "NOT_FOUND",
      message: "Kode voucher tidak ditemukan untuk platform ini",
    };
  }

  const startsTime = parseTime(voucher.startsAt);
  const endsTime = parseTime(voucher.endsAt);
  const isEstimate =
    voucher.verificationStatus !== "verified" ||
    startsTime === null ||
    endsTime === null;

  if (voucher.isActive === false) {
    return {
      ...base,
      isEstimate,
      reason: "INACTIVE",
      message: "Voucher sedang tidak aktif",
    };
  }

  if (startsTime !== null && nowTime !== null && nowTime < startsTime) {
    return {
      ...base,
      isEstimate,
      reason: "NOT_STARTED",
      message: "Voucher belum memasuki masa berlaku",
    };
  }

  if (endsTime !== null && nowTime !== null && nowTime > endsTime) {
    return {
      ...base,
      isEstimate,
      reason: "EXPIRED",
      message: "Voucher sudah kedaluwarsa",
    };
  }

  const minTransaction = toNumber(voucher.minTransaction, 0) ?? 0;

  if (normalizedSubtotal < minTransaction) {
    return {
      ...base,
      isEstimate,
      reason: "MIN_TRANSACTION_NOT_MET",
      message: `Minimal transaksi ${minTransaction} belum terpenuhi`,
      minimumSubtotal: minTransaction,
    };
  }

  const discountType = voucher.discountType;
  const discountValue = toNumber(voucher.discountValue, 0) ?? 0;
  let discount = 0;

  if (discountType === "percentage") {
    discount = normalizedSubtotal * (discountValue / 100);
  } else if (discountType === "nominal") {
    discount = discountValue;
  } else {
    return {
      ...base,
      isEstimate,
      reason: "INVALID_VOUCHER",
      message: "Jenis diskon voucher tidak dikenal",
    };
  }

  const maxDiscount = toNumber(voucher.maxDiscount);

  if (maxDiscount !== null && maxDiscount > 0) {
    discount = Math.min(discount, maxDiscount);
  }

  discount = roundMoney(Math.min(Math.max(discount, 0), normalizedSubtotal));

  return {
    ...base,
    applied: true,
    isEstimate,
    beforeDiscount: normalizedSubtotal,
    discountAmount: discount,
    afterDiscount: roundMoney(normalizedSubtotal - discount),
    reason: null,
    message: isEstimate
      ? "Diskon voucher merupakan estimasi dan perlu diverifikasi pada platform."
      : null,
  };
}

export async function estimateVoucher({ supabaseClient, body }) {
  const payload = requireBodyObject(body);
  const platformCode = requiredString(payload.platformCode, "platformCode", {
    maxLength: 40,
  });
  const code = requiredString(payload.code, "code", { maxLength: 64 });
  const subtotal = requiredNumber(payload.subtotal, "subtotal", {
    min: 0,
    max: 1_000_000_000_000,
  });

  const voucher = await resolveVoucherForEstimate({
    supabaseClient,
    platformCode,
    code,
  });

  return calculateVoucher({ voucher, subtotal });
}

export function getVoucherListPagination(searchParams) {
  return parsePagination(searchParams, {
    defaultPageSize: 20,
    maxPageSize: 100,
  });
}

export { getSearchParam };
