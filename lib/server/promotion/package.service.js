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
