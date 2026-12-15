import {
  Sprint3ServiceError,
  SPRINT3_ERROR,
  assertSprint3NoError,
} from "../sprint3/errors.js";
import {
  isPlainObject,
  optionalString,
  optionalUrl,
} from "../catalog/validation.js";

const PROFILE_COLUMNS = [
  "id",
  "full_name",
  "phone",
  "avatar_url",
  "created_at",
  "updated_at",
].join(",");

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object ?? {}, key);
}

function mapProfile(row, fallback = {}) {
  return {
    id: row?.id ?? fallback.id ?? null,
    email: fallback.email ?? null,
    fullName: row?.full_name ?? fallback.fullName ?? null,
    phone: row?.phone ?? null,
    avatarUrl: row?.avatar_url ?? fallback.avatarUrl ?? null,
    emailConfirmed: fallback.emailConfirmed ?? false,
    createdAt: row?.created_at ?? fallback.createdAt ?? null,
    updatedAt: row?.updated_at ?? null,
  };
}

function userFallback(user) {
  const metadata = user?.user_metadata ?? {};

  return {
    id: user?.id ?? null,
    email: user?.email ?? null,
    fullName: metadata.full_name ?? metadata.name ?? null,
    avatarUrl: metadata.avatar_url ?? metadata.picture ?? null,
    emailConfirmed: Boolean(user?.email_confirmed_at),
    createdAt: user?.created_at ?? null,
  };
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

export async function getProfile({ supabaseClient, user }) {
  if (!user?.id) {
    throw new Sprint3ServiceError("Pengguna tidak ditemukan", {
      code: SPRINT3_ERROR.NOT_FOUND,
      status: 404,
    });
  }

  const { data, error } = await supabaseClient
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", user.id)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal membaca profil",
    code: SPRINT3_ERROR.FETCH_FAILED,
  });

  return mapProfile(data, userFallback(user));
}

export async function updateProfile({ supabaseClient, user, body }) {
  if (!user?.id) {
    throw new Sprint3ServiceError("Pengguna tidak ditemukan", {
      code: SPRINT3_ERROR.NOT_FOUND,
      status: 404,
    });
  }

  const payload = requireBodyObject(body);
  const patch = {};

  if (hasOwn(payload, "fullName")) {
    patch.full_name = optionalString(payload.fullName, "fullName", {
      maxLength: 200,
    });
  }

  if (hasOwn(payload, "phone")) {
    patch.phone = optionalString(payload.phone, "phone", {
      maxLength: 30,
    });
  }

  if (hasOwn(payload, "avatarUrl")) {
    patch.avatar_url = optionalUrl(payload.avatarUrl, "avatarUrl");
  }

  if (Object.keys(patch).length === 0) {
    throw new Sprint3ServiceError("Tidak ada perubahan profil yang dikirim", {
      code: SPRINT3_ERROR.INVALID_INPUT,
      status: 400,
    });
  }

  patch.updated_at = new Date().toISOString();

  const { data, error } = await supabaseClient
    .from("profiles")
    .update(patch)
    .eq("id", user.id)
    .select(PROFILE_COLUMNS)
    .maybeSingle();

  assertSprint3NoError(error, {
    message: "Gagal memperbarui profil",
    code: SPRINT3_ERROR.WRITE_FAILED,
  });

  if (!data) {
    throw new Sprint3ServiceError("Profil tidak ditemukan", {
      code: SPRINT3_ERROR.NOT_FOUND,
      status: 404,
    });
  }

  const metadataPatch = {};

  if (hasOwn(patch, "full_name")) {
    metadataPatch.full_name = patch.full_name ?? "";
  }

  if (hasOwn(patch, "avatar_url")) {
    metadataPatch.avatar_url = patch.avatar_url ?? "";
  }

  if (
    Object.keys(metadataPatch).length > 0 &&
    typeof supabaseClient.auth?.updateUser === "function"
  ) {
    // Metadata is a compatibility mirror for the existing header UI.
    // Database profile remains the source of truth for this API.
    await supabaseClient.auth.updateUser({
      data: metadataPatch,
    });
  }

  return mapProfile(data, userFallback(user));
}
