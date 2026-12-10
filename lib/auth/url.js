const FALLBACK_REDIRECT = "/";

/**
 * Menentukan base URL aplikasi untuk redirect OAuth/email verification.
 * Gunakan NEXT_PUBLIC_SITE_URL di production; fallback ke origin request.
 */
export function getSiteUrl(request) {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const origin =
    configured && configured.length > 0
      ? configured
      : request.nextUrl.origin;

  return origin.replace(/\/+$/, "");
}

/**
 * Hanya mengizinkan redirect path internal (mis. "/explore").
 * Mencegah open redirect lewat "//evil.com" atau "/\\evil.com".
 */
export function getSafeRedirectPath(value, fallback = FALLBACK_REDIRECT) {
  if (typeof value !== "string" || value.length === 0) {
    return fallback;
  }

  if (!value.startsWith("/")) {
    return fallback;
  }

  if (value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }

  return value;
}

export function buildAuthCallbackUrl(request, next = FALLBACK_REDIRECT) {
  const safeNext = getSafeRedirectPath(next);
  return `${getSiteUrl(request)}/api/auth/callback?next=${encodeURIComponent(
    safeNext
  )}`;
}
