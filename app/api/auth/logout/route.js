import { createClient } from "@/lib/supabase/server";
import { jsonError, jsonOk } from "@/lib/api/response";

export async function POST() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();

  if (error) {
    return jsonError("LOGOUT_FAILED", error.message, 400);
  }

  return jsonOk({ signedOut: true });
}
