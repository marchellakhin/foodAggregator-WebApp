import { createClient } from "@/lib/supabase/server";
import { buildAuthCallbackUrl } from "@/lib/auth/url";
import { jsonError, jsonOk, readJsonBody } from "@/lib/api/response";

export async function POST(request) {
  const { body, error: parseError } = await readJsonBody(request);

  if (parseError) {
    return parseError;
  }

  const email =
    typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

  if (!email) {
    return jsonError("VALIDATION_ERROR", "Email wajib diisi", 400);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: buildAuthCallbackUrl(request, "/explore"),
    },
  });

  if (error) {
    return jsonError("RESEND_FAILED", error.message, 400, {
      supabaseCode: error.code,
    });
  }

  return jsonOk({ sent: true });
}
