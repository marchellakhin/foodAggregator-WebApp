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
      "Supabase server client is unavailable",
      { code: "DATABASE_CLIENT_UNAVAILABLE", status: 500 }
    );
  }
}

function mapPromotionPackage(row) {
  if (!row || !row.id || !row.name) {
    throw new PromotionPackageServiceError(
      "Database returned invalid promotion package data",
      { code: "INVALID_DATABASE_RESPONSE", status: 500 }
    );
  }

  const priceAmount = Number(row.price_amount);
  const durationDays = Number(row.duration_days);

  if (!Number.isFinite(priceAmount) || !Number.isInteger(durationDays)) {
    throw new PromotionPackageServiceError(
      "Database returned invalid promotion package data",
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
 * Retrieves all active promotion packages for the User package selection page.
 * The is_active filter remains in the query; RLS is an additional safeguard.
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
      "Failed to retrieve the promotion package list",
      { code: "PROMOTION_PACKAGE_QUERY_FAILED", status: 500, cause: error }
    );
  }

  if (!Array.isArray(data)) {
    throw new PromotionPackageServiceError(
      "Database returned an invalid promotion package list",
      { code: "INVALID_DATABASE_RESPONSE", status: 500 }
    );
  }

  return data.map(mapPromotionPackage);
}

/**
 * Retrieves an active package by ID. Inactive packages are treated as not found.
 */
export async function getActivePromotionPackageById(supabaseClient, packageId) {
  assertSupabaseClient(supabaseClient);

  if (typeof packageId !== "string" || !UUID_PATTERN.test(packageId)) {
    throw new PromotionPackageServiceError(
      "Invalid promotion package ID",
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
      "Failed to retrieve promotion package details",
      { code: "PROMOTION_PACKAGE_QUERY_FAILED", status: 500, cause: error }
    );
  }

  if (!data) {
    throw new PromotionPackageServiceError(
      "Promotion package not found",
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
    throw new PromotionPackageServiceError(`${field} is required and must be at most ${maxLength} characters`, {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return value.trim();
}

function optionalText(value, field, { maxLength = 5000 } = {}) {
  if (value === null) return null;
  if (typeof value !== "string" || value.length > maxLength) {
    throw new PromotionPackageServiceError(`${field} must be text of at most ${maxLength} characters`, {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return value.trim() || null;
}

function requiredPrice(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || Math.round(value * 100) !== value * 100) {
    throw new PromotionPackageServiceError("priceAmount must be a positive number with at most two decimal places", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return value;
}

function requiredDuration(value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new PromotionPackageServiceError("durationDays must be a positive integer", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  return value;
}

function requiredCurrency(value) {
  const currency = requiredText(value, "currency", { maxLength: 3 }).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new PromotionPackageServiceError("currency must be a three-letter ISO currency code", {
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
      "Failed to retrieve the Admin promotion package list",
      { code: "PROMOTION_PACKAGE_QUERY_FAILED", status: 500, cause: error }
    );
  }

  if (!Array.isArray(data)) {
    throw new PromotionPackageServiceError(
      "Database returned an invalid promotion package list",
      { code: "INVALID_DATABASE_RESPONSE", status: 500 }
    );
  }

  return data.map(mapAdminPackage);
}

function mapAdminWriteError(error, fallbackMessage) {
  if (error?.code === "42501" || error?.code === "28000") {
    return new PromotionPackageServiceError("Admin access required", {
      code: "FORBIDDEN",
      status: 403,
      cause: error,
    });
  }
  if (error?.code === "23514" || error?.code === "22P02") {
    return new PromotionPackageServiceError("Package data does not meet requirements", {
      code: "VALIDATION_ERROR",
      status: 400,
      cause: error,
    });
  }
  if (error?.code === "23505") {
    return new PromotionPackageServiceError("A package with similar data already exists", {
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
    throw new PromotionPackageServiceError("Request body must be an object", {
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
    throw new PromotionPackageServiceError("Invalid admin session", {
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

  if (error) throw mapAdminWriteError(error, "Failed to create promotion package");
  return mapAdminPackage(data);
}

/** Admin updates package information without changing snapshots on submissions. */
export async function updatePromotionPackage({ supabaseClient, adminId, packageId, body }) {
  assertSupabaseClient(supabaseClient);
  if (typeof adminId !== "string" || !UUID_PATTERN.test(adminId)) {
    throw new PromotionPackageServiceError("Invalid admin session", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }
  if (typeof packageId !== "string" || !UUID_PATTERN.test(packageId)) {
    throw new PromotionPackageServiceError("Invalid promotion package ID", {
      code: "VALIDATION_ERROR",
      status: 400,
    });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new PromotionPackageServiceError("Request body must be an object", {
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
    throw new PromotionPackageServiceError("At least one package field must be updated", {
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

  if (error) throw mapAdminWriteError(error, "Failed to update promotion package");
  if (!data) {
    throw new PromotionPackageServiceError("Promotion package was not found or is inactive", {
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
    throw new PromotionPackageServiceError("Invalid admin session", {
      code: "UNAUTHENTICATED",
      status: 401,
    });
  }
  if (typeof packageId !== "string" || !UUID_PATTERN.test(packageId)) {
    throw new PromotionPackageServiceError("Invalid promotion package ID", {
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

  if (error) throw mapAdminWriteError(error, "Failed to deactivate promotion package");
  if (!data) {
    throw new PromotionPackageServiceError("Promotion package was not found or is inactive", {
      code: "PROMOTION_PACKAGE_NOT_FOUND",
      status: 404,
    });
  }
  return mapAdminPackage(data);
}
