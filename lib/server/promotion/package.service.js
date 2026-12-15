const PROMOTION_PACKAGE_COLUMNS = [
  "id",
  "name",
  "description",
  "price_amount",
  "currency",
  "duration_days",
  "terms",
].join(",");

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PromotionPackageServiceError extends Error {
  constructor(message, { code = "PROMOTION_PACKAGE_ERROR", status = 500, cause } = {}) {
    super(message);
    this.name = "PromotionPackageServiceError";
    this.code = code;
    this.status = status;

    if (cause) {
      this.cause = cause;
    }
  }
}

function assertSupabaseClient(supabaseClient) {
  if (!supabaseClient || typeof supabaseClient.from !== "function") {
    throw new PromotionPackageServiceError(
      "Supabase server client tidak tersedia",
      { code: "DATABASE_CLIENT_UNAVAILABLE", status: 500 }
    );
  }
}

function mapPromotionPackage(row) {
  if (!row || !row.id || !row.name) {
    throw new PromotionPackageServiceError(
      "Database mengembalikan data paket promosi yang tidak valid",
      { code: "INVALID_DATABASE_RESPONSE", status: 500 }
    );
  }

  const priceAmount = Number(row.price_amount);
  const durationDays = Number(row.duration_days);

  if (!Number.isFinite(priceAmount) || !Number.isInteger(durationDays)) {
    throw new PromotionPackageServiceError(
      "Database mengembalikan data paket promosi yang tidak valid",
      { code: "INVALID_DATABASE_RESPONSE", status: 500 }
    );
  }

  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    priceAmount,
    currency: row.currency,
    durationDays,
    terms: row.terms ?? "",
  };
}

/**
 * Mengambil semua paket promosi aktif untuk halaman pemilihan paket User.
 * Filter is_active tetap diterapkan di query; RLS menjadi lapisan perlindungan tambahan.
 */
export async function getActivePromotionPackages(supabaseClient) {
  assertSupabaseClient(supabaseClient);

  const { data, error } = await supabaseClient
    .from("promotion_packages")
    .select(PROMOTION_PACKAGE_COLUMNS)
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    throw new PromotionPackageServiceError(
      "Gagal mengambil daftar paket promosi",
      { code: "PROMOTION_PACKAGE_QUERY_FAILED", status: 500, cause: error }
    );
  }

  if (!Array.isArray(data)) {
    throw new PromotionPackageServiceError(
      "Database mengembalikan daftar paket promosi yang tidak valid",
      { code: "INVALID_DATABASE_RESPONSE", status: 500 }
    );
  }

  return data.map(mapPromotionPackage);
}

/**
 * Mengambil detail paket aktif. Paket nonaktif diperlakukan seperti tidak ditemukan.
 */
export async function getActivePromotionPackageById(supabaseClient, packageId) {
  assertSupabaseClient(supabaseClient);

  if (typeof packageId !== "string" || !UUID_PATTERN.test(packageId)) {
    throw new PromotionPackageServiceError(
      "ID paket promosi tidak valid",
      { code: "VALIDATION_ERROR", status: 400 }
    );
  }

  const { data, error } = await supabaseClient
    .from("promotion_packages")
    .select(PROMOTION_PACKAGE_COLUMNS)
    .eq("id", packageId)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    throw new PromotionPackageServiceError(
      "Gagal mengambil detail paket promosi",
      { code: "PROMOTION_PACKAGE_QUERY_FAILED", status: 500, cause: error }
    );
  }

  if (!data) {
    throw new PromotionPackageServiceError(
      "Paket promosi tidak ditemukan",
      { code: "PROMOTION_PACKAGE_NOT_FOUND", status: 404 }
    );
  }

  return mapPromotionPackage(data);
}

const ADMIN_PACKAGE_COLUMNS = [
  PROMOTION_PACKAGE_COLUMNS,
  "is_active",
  "created_by",
  "updated_by",
  "created_at",
  "updated_at",
].join(",");

function requiredText(value, field, { maxLength = 200 } = {}) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new PromotionPackageServiceError(`${field} wajib diisi dan maksimal ${maxLength} karakter`, {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return value.trim();
}

function optionalText(value, field, { maxLength = 5000 } = {}) {
  if (value === null) return null;
  if (typeof value !== "string" || value.length > maxLength) {
    throw new PromotionPackageServiceError(`${field} harus berupa teks maksimal ${maxLength} karakter`, {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return value.trim() || null;
}

function requiredPrice(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || Math.round(value * 100) !== value * 100) {
    throw new PromotionPackageServiceError("priceAmount harus berupa angka positif dengan maksimal dua desimal", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return value;
}

function requiredDuration(value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new PromotionPackageServiceError("durationDays harus berupa integer positif", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return value;
}

function requiredCurrency(value) {
  const currency = requiredText(value, "currency", { maxLength: 3 }).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new PromotionPackageServiceError("currency harus berupa kode mata uang ISO tiga huruf", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return currency;
}

function mapAdminPackage(row) {
  const mapped = mapPromotionPackage(row);
  return {
    ...mapped,
    isActive: Boolean(row.is_active),
    createdBy: row.created_by ?? null,
    updatedBy: row.updated_by ?? null,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

/** Admin reads active and inactive packages for management/audit. */
export async function listPromotionPackagesForAdmin(supabaseClient) {
  assertSupabaseClient(supabaseClient);

  const { data, error } = await supabaseClient
    .from("promotion_packages")
    .select(ADMIN_PACKAGE_COLUMNS)
    .order("created_at", { ascending: false });

  if (error) {
    throw new PromotionPackageServiceError(
      "Gagal mengambil daftar paket promosi Admin",
      { code: "PROMOTION_PACKAGE_QUERY_FAILED", status: 500, cause: error }
    );
  }

  if (!Array.isArray(data)) {
    throw new PromotionPackageServiceError(
      "Database mengembalikan daftar paket promosi yang tidak valid",
      { code: "INVALID_DATABASE_RESPONSE", status: 500 }
    );
  }

  return data.map(mapAdminPackage);
}

function mapAdminWriteError(error, fallbackMessage) {
  if (error?.code === "42501" || error?.code === "28000") {
    return new PromotionPackageServiceError("Akses khusus Admin", {
      code: "FORBIDDEN",
      status: 403,
      cause: error,
    });
  }
  if (error?.code === "23514" || error?.code === "22P02") {
    return new PromotionPackageServiceError("Data paket tidak memenuhi ketentuan", {
      code: "VALIDATION_ERROR",
      status: 400,
      cause: error,
    });
  }
  if (error?.code === "23505") {
    return new PromotionPackageServiceError("Paket dengan data serupa sudah tersedia", {
      code: "DUPLICATE_PROMOTION_PACKAGE",
      status: 409,
      cause: error,
    });
  }
  return new PromotionPackageServiceError(fallbackMessage, {
    code: "PROMOTION_PACKAGE_WRITE_FAILED",
    status: 500,
    cause: error,
  });
}

function buildPackageInsert(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new PromotionPackageServiceError("Body request harus berupa object", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return {
    name: requiredText(input.name, "name"),
    description: optionalText(input.description ?? null, "description", { maxLength: 2000 }),
    price_amount: requiredPrice(input.priceAmount),
    currency: input.currency === undefined ? "IDR" : requiredCurrency(input.currency),
    duration_days: requiredDuration(input.durationDays),
    terms: input.terms === undefined ? "" : (optionalText(input.terms, "terms") ?? ""),
  };
}

/** Admin creates a promotion package; the actor ID always comes from session auth. */
export async function createPromotionPackage({ supabaseClient, adminId, body }) {
  assertSupabaseClient(supabaseClient);
  if (typeof adminId !== "string" || !UUID_PATTERN.test(adminId)) {
    throw new PromotionPackageServiceError("Admin session tidak valid", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }

  const row = {
    ...buildPackageInsert(body),
    is_active: true,
    created_by: adminId,
    updated_by: adminId,
  };
  const { data, error } = await supabaseClient
    .from("promotion_packages")
    .insert(row)
    .select(ADMIN_PACKAGE_COLUMNS)
    .single();

  if (error) throw mapAdminWriteError(error, "Gagal membuat paket promosi");
  return mapAdminPackage(data);
}

/** Admin updates package information without changing snapshots on submissions. */
export async function updatePromotionPackage({ supabaseClient, adminId, packageId, body }) {
  assertSupabaseClient(supabaseClient);
  if (typeof adminId !== "string" || !UUID_PATTERN.test(adminId)) {
    throw new PromotionPackageServiceError("Admin session tidak valid", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }
  if (typeof packageId !== "string" || !UUID_PATTERN.test(packageId)) {
    throw new PromotionPackageServiceError("ID paket promosi tidak valid", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new PromotionPackageServiceError("Body request harus berupa object", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  const patch = {};
  if (Object.hasOwn(body, "name")) patch.name = requiredText(body.name, "name");
  if (Object.hasOwn(body, "description")) patch.description = optionalText(body.description, "description", { maxLength: 2000 });
  if (Object.hasOwn(body, "priceAmount")) patch.price_amount = requiredPrice(body.priceAmount);
  if (Object.hasOwn(body, "currency")) patch.currency = requiredCurrency(body.currency);
  if (Object.hasOwn(body, "durationDays")) patch.duration_days = requiredDuration(body.durationDays);
  if (Object.hasOwn(body, "terms")) patch.terms = optionalText(body.terms, "terms") ?? "";

  if (Object.keys(patch).length === 0) {
    throw new PromotionPackageServiceError("Minimal satu field paket harus diperbarui", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  patch.updated_by = adminId;
  patch.updated_at = new Date().toISOString();

  const { data, error } = await supabaseClient
    .from("promotion_packages")
    .update(patch)
    .eq("id", packageId)
    .eq("is_active", true)
    .select(ADMIN_PACKAGE_COLUMNS)
    .maybeSingle();

  if (error) throw mapAdminWriteError(error, "Gagal memperbarui paket promosi");
  if (!data) {
    throw new PromotionPackageServiceError("Paket promosi tidak ditemukan atau sudah nonaktif", {
      code: "PROMOTION_PACKAGE_NOT_FOUND",
      status: 404,
    });
  }
  return mapAdminPackage(data);
}

/** Soft-deactivates a package so existing submission snapshots remain intact. */
export async function deactivatePromotionPackage({ supabaseClient, adminId, packageId }) {
  assertSupabaseClient(supabaseClient);
  if (typeof adminId !== "string" || !UUID_PATTERN.test(adminId)) {
    throw new PromotionPackageServiceError("Admin session tidak valid", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }
  if (typeof packageId !== "string" || !UUID_PATTERN.test(packageId)) {
    throw new PromotionPackageServiceError("ID paket promosi tidak valid", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }

  const { data, error } = await supabaseClient
    .from("promotion_packages")
    .update({ is_active: false, updated_by: adminId, updated_at: new Date().toISOString() })
    .eq("id", packageId)
    .eq("is_active", true)
    .select(ADMIN_PACKAGE_COLUMNS)
    .maybeSingle();

  if (error) throw mapAdminWriteError(error, "Gagal menonaktifkan paket promosi");
  if (!data) {
    throw new PromotionPackageServiceError("Paket promosi tidak ditemukan atau sudah nonaktif", {
      code: "PROMOTION_PACKAGE_NOT_FOUND",
      status: 404,
    });
  }
  return mapAdminPackage(data);
}
