import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getUserRole } from "@/lib/auth";
import { getSafeRedirectPath, getSiteUrl } from "@/lib/auth/url";

function redirectToLogin(request, errorCode) {
  const url = new URL("/auth/login", getSiteUrl(request));
  url.searchParams.set("error", errorCode);
  return NextResponse.redirect(url);
}

export async function GET(request) {
  const { searchParams } = request.nextUrl;
  const next = getSafeRedirectPath(searchParams.get("next"));

  const providerError =
    searchParams.get("error_description") ?? searchParams.get("error");

  if (providerError) {
    return redirectToLogin(
      request,
      providerError.toLowerCase().includes("google") ? "google_unavailable" : "oauth_failed",
    );
  }

  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  const supabase = await createClient();
  let authError = null;

  if (code) {
    // Alur PKCE: OAuth Google maupun tautan verifikasi email.
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    authError = error;
  } else if (tokenHash && type) {
    // Fallback untuk tautan email dengan token_hash.
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    authError = error;
  } else {
    authError = { message: "Parameter autentikasi tidak lengkap" };
  }

  if (authError) {
    return redirectToLogin(request, "oauth_failed");
  }

  const { data } = await supabase.auth.getUser();
  if (data.user) {
    try {
      const role = await getUserRole(data.user.id, supabase);
      if (role === "admin") {
        return NextResponse.redirect(new URL("/admin", getSiteUrl(request)));
      }
    } catch {
      return redirectToLogin(request, "oauth_failed");
    }
  }

  return NextResponse.redirect(new URL(next, getSiteUrl(request)));
}
