import { jsonError, jsonOk } from "@/lib/api/response";
import { createClient } from "@/lib/supabase/server";

/**
 * Health check P2 Sprint 1.
 * Melaporkan status service dan konektivitas database tanpa membocorkan
 * kredensial. Request publik ini hanya membaca tabel platforms yang memang
 * boleh dibaca anon/authenticated.
 */
export async function GET() {
  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from("platforms")
      .select("id", { count: "exact", head: true });

    if (error) {
      return jsonError(
        "DATABASE_UNAVAILABLE",
        "Database tidak dapat diakses",
        503
      );
    }

    return jsonOk({
      status: "ok",
      service: "bite-n-byte-backend",
      database: "ok",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return jsonError(
      "HEALTH_CHECK_FAILED",
      "Health check gagal dijalankan",
      503
    );
  }
}
