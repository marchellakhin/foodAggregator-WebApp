import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";

const MAX_SLUG_ATTEMPTS = 100;

export function slugify(value) {
  const normalized = String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || "restaurant";
}

export function isUndefinedColumnError(error) {
  return error?.code === "42703";
}

async function slugExists(supabase, candidate, excludeId) {
  let query = supabase
    .from("restaurants")
    .select("id")
    .eq("slug", candidate);

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    if (isUndefinedColumnError(error)) {
      return { supported: false, exists: false };
    }

    throw new CatalogServiceError("Gagal memeriksa slug restoran", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
      cause: error,
    });
  }

  return { supported: true, exists: Boolean(data) };
}

export async function ensureSlugAvailable(supabase, slug, { excludeId } = {}) {
  const result = await slugExists(supabase, slug, excludeId);

  if (!result.supported) {
    return { supported: false, slug };
  }

  if (result.exists) {
    throw new CatalogServiceError("Slug restoran sudah digunakan", {
      code: CATALOG_ERROR.DUPLICATE_SLUG,
      status: 409,
    });
  }

  return { supported: true, slug };
}

export async function generateUniqueRestaurantSlug(
  supabase,
  name,
  { excludeId } = {}
) {
  const base = slugify(name);

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const result = await slugExists(supabase, candidate, excludeId);

    if (!result.supported) {
      return null;
    }

    if (!result.exists) {
      return candidate;
    }
  }

  return `${base}-${Date.now()}`;
}
