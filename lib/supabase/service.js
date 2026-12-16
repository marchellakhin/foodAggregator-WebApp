import { createClient } from "@supabase/supabase-js";

export class ServiceRoleConfigError extends Error {
  constructor(
    message,
    { code = "SERVICE_ROLE_CONFIG_INVALID", missing = [] } = {}
  ) {
    super(message);
    this.name = "ServiceRoleConfigError";
    this.code = code;
    this.missing = missing;
  }
}

export function readServiceRoleConfig(env = process.env) {
  const url =
    typeof env?.NEXT_PUBLIC_SUPABASE_URL === "string"
      ? env.NEXT_PUBLIC_SUPABASE_URL.trim()
      : "";
  const secretKey =
    typeof env?.SUPABASE_SECRET_KEY === "string"
      ? env.SUPABASE_SECRET_KEY.trim()
      : "";

  const missing = [];

  if (!url) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL");
  }

  if (!secretKey) {
    missing.push("SUPABASE_SECRET_KEY");
  }

  if (missing.length > 0) {
    throw new ServiceRoleConfigError(
      `Konfigurasi service-role tidak lengkap: ${missing.join(", ")}`,
      { missing }
    );
  }

  if (!/^https?:\/\//i.test(url)) {
    throw new ServiceRoleConfigError(
      "NEXT_PUBLIC_SUPABASE_URL harus berupa URL http/https yang valid"
    );
  }

  return { url, secretKey };
}

/**
 * Membuat Supabase client menggunakan secret key di server.
 *
 * Client ini hanya boleh digunakan di server-side backend karena memiliki
 * akses yang melewati Row Level Security (RLS). Jangan pernah mengimpor modul
 * ini dari Client Component atau membundel SUPABASE_SECRET_KEY ke browser.
 */
export function createServiceRoleClient({
  env = process.env,
  createClientImpl = createClient,
} = {}) {
  if (
    typeof globalThis !== "undefined" &&
    typeof globalThis.window !== "undefined"
  ) {
    throw new ServiceRoleConfigError(
      "Service-role client tidak boleh dibuat di browser",
      { code: "SERVICE_ROLE_BROWSER_FORBIDDEN" }
    );
  }

  const { url, secretKey } = readServiceRoleConfig(env);

  return createClientImpl(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        "X-Client-Info": "bite-n-byte-service-role",
      },
    },
  });
}

let serviceClient = null;

export function createServiceClient() {
  if (!serviceClient) {
    serviceClient = createServiceRoleClient();
  }

  return serviceClient;
}
