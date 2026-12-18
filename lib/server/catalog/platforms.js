import { CatalogServiceError, CATALOG_ERROR } from "./errors.js";
import { isUuid } from "./validation.js";

export async function resolvePlatform(supabase, platformIdentifier) {
  if (!platformIdentifier) {
    return null;
  }

  const normalized = String(platformIdentifier).trim();

  if (!normalized) {
    return null;
  }

  let query = supabase.from("platforms").select("id,code,name");

  if (isUuid(normalized)) {
    query = query.eq("id", normalized);
  } else {
    query = query.eq("code", normalized.toLowerCase());
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw new CatalogServiceError("Gagal membaca data platform", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
      cause: error,
    });
  }

  return data ?? null;
}

export async function listPlatforms(supabase) {
  const { data, error } = await supabase
    .from("platforms")
    .select("id,code,name")
    .order("id", { ascending: true });

  if (error) {
    throw new CatalogServiceError("Gagal membaca data platform", {
      code: CATALOG_ERROR.CATALOG_FETCH_FAILED,
      status: 500,
      cause: error,
    });
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
  }));
}
