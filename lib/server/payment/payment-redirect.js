const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1"]);

function normalizeBaseUrl(value, env) {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(value.trim());
  } catch {
    return null;
  }

  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash ||
    (parsed.pathname !== "/" && parsed.pathname !== "")
  ) {
    return null;
  }

  if (
    env.NODE_ENV === "production" &&
    parsed.protocol === "http:" &&
    !LOCAL_HOSTNAMES.has(parsed.hostname)
  ) {
    return null;
  }

  return parsed.origin;
}

export function resolveAppBaseUrl({ request = null, env = process.env } = {}) {
  const configured = String(
    env.NEXT_PUBLIC_SITE_URL ?? env.APP_BASE_URL ?? ""
  ).trim();

  if (configured) {
    return normalizeBaseUrl(configured, env);
  }

  const requestOrigin =
    request?.nextUrl?.origin ??
    (typeof request?.url === "string" ? request.url : null);

  if (requestOrigin) {
    return normalizeBaseUrl(requestOrigin, env);
  }

  if (env.NODE_ENV !== "production") {
    const port = String(env.PORT ?? "3000").trim() || "3000";
    return `http://localhost:${port}`;
  }

  return null;
}

export function buildPromotionReturnUrl({
  appBaseUrl,
  submissionId,
  env = process.env,
} = {}) {
  if (
    typeof submissionId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(submissionId)
  ) {
    return null;
  }

  const baseUrl = normalizeBaseUrl(appBaseUrl, env);
  if (!baseUrl) {
    return null;
  }

  const path = `/umkm/invoices/${submissionId.toLowerCase()}`;
  const returnUrl = new URL(path, baseUrl).toString();

  return returnUrl.length <= 255 ? returnUrl : null;
}
