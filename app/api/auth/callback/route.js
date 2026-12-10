import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSafeRedirectPath, getSiteUrl } from "@/lib/auth/url";

function redirectToLogin(request, message) {
  const url = new URL("/login", getSiteUrl(request));
  url.searchParams.set("error", message);
  return NextResponse.redirect(url);
}

export async function GET(request) {
  const { searchParams } = request.nextUrl;
  const next = getSafeRedirectPath(searchParams.get("next"));

  const providerError =
    searchParams.get("error_description") ?? searchParams.get("error");

  if (providerError) {
    return redirectToLogin(request, providerError);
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
    return redirectToLogin(request, authError.message);
  }

  return NextResponse.redirect(new URL(next, getSiteUrl(request)));
}
