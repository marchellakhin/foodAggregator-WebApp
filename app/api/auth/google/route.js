import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildAuthCallbackUrl, getSafeRedirectPath } from "@/lib/auth/url";
import { jsonError } from "@/lib/api/response";

export async function GET(request) {
  const next = getSafeRedirectPath(request.nextUrl.searchParams.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: buildAuthCallbackUrl(request, next),
    },
  });

  if (error || !data?.url) {
    if (request.headers.get("accept")?.includes("text/html")) {
      const loginUrl = new URL("/auth/login", request.url);
      loginUrl.searchParams.set("error", "google_unavailable");
      return NextResponse.redirect(loginUrl);
    }
    return jsonError(
      "OAUTH_FAILED",
      error?.message ?? "Gagal memulai Google OAuth",
      400,
      { supabaseCode: error?.code }
    );
  }

  return NextResponse.redirect(data.url);
}
