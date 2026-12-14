import { createClient } from "@/lib/supabase/server";
import { toPublicUser } from "@/lib/auth";
import { buildAuthCallbackUrl } from "@/lib/auth/url";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";

export async function POST(request) {
  const { body, error: parseError } = await readJsonBody(request);

  if (parseError) {
    return parseError;
  }

  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const fullName =
    typeof body?.fullName === "string" ? body.fullName.trim() : "";

  if (!email || !password) {
    return jsonError(
      "VALIDATION_ERROR",
      "Email dan password wajib diisi",
      400
    );
  }

  if (password.length < 6) {
    return jsonError(
      "VALIDATION_ERROR",
      "Password minimal 6 karakter",
      400
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: buildAuthCallbackUrl(request, "/explore"),
      data: fullName ? { full_name: fullName } : undefined,
    },
  });

  if (error) {
    return jsonError("SIGNUP_FAILED", error.message, 400, {
      supabaseCode: error.code,
    });
  }

  // Jika konfirmasi email aktif, Supabase tidak mengembalikan session.
  return jsonOk(
    {
      user: toPublicUser(data.user),
      requiresEmailVerification: !data.session,
    },
    201
  );
}
