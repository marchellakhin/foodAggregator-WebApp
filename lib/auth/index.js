import { createClient } from "@/lib/supabase/server";

export const USER_ROLE = "user";
export const ADMIN_ROLE = "admin";

/**
 * Error terstruktur yang bisa dipakai route handler P2/P3.
 * `status` dan `code` aman diteruskan ke response API.
 */
export class AuthError extends Error {
  constructor(message, { status = 401, code = "UNAUTHENTICATED", cause } = {}) {
    super(message);
    this.name = "AuthError";
    this.status = status;
    this.code = code;

    if (cause) {
      this.cause = cause;
    }
  }
}

/**
 * Mengembalikan user Supabase yang sudah divalidasi server, atau null.
 * Selalu memakai auth.getUser() sehingga token diverifikasi ke Supabase.
 *
 * @param {import("@supabase/supabase-js").SupabaseClient} [supabaseClient]
 */
export async function getCurrentUser(supabaseClient) {
  const supabase = supabaseClient ?? (await createClient());
  const { data, error } = await supabase.auth.getUser();

  if (error || !data?.user) {
    return null;
  }

  return data.user;
}

/**
 * Membaca role dari tabel public.user_roles.
 * Role admin diprioritaskan jika user memiliki lebih dari satu baris role.
 *
 * @param {string} userId
 * @param {import("@supabase/supabase-js").SupabaseClient} [supabaseClient]
 * @returns {Promise<"user" | "admin" | null>}
 */
export async function getUserRole(userId, supabaseClient) {
  if (!userId) {
    return null;
  }

  const supabase = supabaseClient ?? (await createClient());
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);

  if (error) {
    throw new AuthError("Gagal membaca role pengguna", {
      status: 500,
      code: "ROLE_LOOKUP_FAILED",
      cause: error,
    });
  }

  const roles = (data ?? []).map((row) => row.role);

  if (roles.includes(ADMIN_ROLE)) {
    return ADMIN_ROLE;
  }

  if (roles.includes(USER_ROLE)) {
    return USER_ROLE;
  }

  return null;
}

/**
 * Wajib login. Melempar AuthError(401) bila tidak ada sesi valid.
 * @returns {Promise<import("@supabase/supabase-js").User>}
 */
export async function requireAuth() {
  const user = await getCurrentUser();

  if (!user) {
    throw new AuthError("Autentikasi diperlukan", {
      status: 401,
      code: "UNAUTHENTICATED",
    });
  }

  return user;
}

/**
 * Wajib login sebagai Admin. Melempar AuthError(401/403) bila gagal.
 * Dapat dipakai langsung oleh endpoint P3.
 * @returns {Promise<import("@supabase/supabase-js").User>}
 */
export async function requireAdmin() {
  const user = await requireAuth();
  const role = await getUserRole(user.id);

  if (role !== ADMIN_ROLE) {
    throw new AuthError("Akses khusus Admin", {
      status: 403,
      code: "FORBIDDEN",
    });
  }

  return user;
}

/**
 * Membentuk objek user yang aman dikirim ke client.
 * Tidak menyertakan token, app_metadata, atau data sensitif lain.
 */
export function toPublicUser(user) {
  if (!user) {
    return null;
  }

  const metadata = user.user_metadata ?? {};

  return {
    id: user.id,
    email: user.email ?? null,
    fullName: metadata.full_name ?? metadata.name ?? null,
    avatarUrl: metadata.avatar_url ?? metadata.picture ?? null,
    emailConfirmed: Boolean(user.email_confirmed_at),
    createdAt: user.created_at ?? null,
  };
}
