import { createClient } from "@/lib/supabase/server";
import { getUserRole, toPublicUser } from "@/lib/auth";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";

export async function POST(request) {
  const { body, error: parseError } = await readJsonBody(request);

  if (parseError) {
    return parseError;
  }

  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!email || !password) {
    return jsonError(
      "VALIDATION_ERROR",
      "Email dan password wajib diisi",
      400
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    if (error.code === "email_not_confirmed") {
      return jsonError(
        "EMAIL_NOT_VERIFIED",
        "Email belum diverifikasi. Silakan cek email verifikasi Anda.",
        403
      );
    }

    return jsonError(
      "INVALID_CREDENTIALS",
      "Email atau password salah",
      401
    );
  }

  const role = await getUserRole(data.user.id, supabase);

  return jsonOk({
    user: toPublicUser(data.user),
    role,
  });
}
