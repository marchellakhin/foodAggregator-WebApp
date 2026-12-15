
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

let serviceClient = null;

/**
 * Membuat trusted Supabase client menggunakan secret key.
 *
 * Client ini hanya boleh digunakan di server-side backend karena
 * memiliki akses yang melewati Row Level Security (RLS).
 *
 * Jangan gunakan client ini di Browser Component atau frontend.
 */
export function createServiceClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;

  if (!supabaseUrl) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL belum dikonfigurasi");
  }

  if (!supabaseSecretKey) {
    throw new Error("SUPABASE_SECRET_KEY belum dikonfigurasi");
  }

  if (!serviceClient) {
    serviceClient = createSupabaseClient(
      supabaseUrl,
      supabaseSecretKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
          detectSessionInUrl: false,
        },
      }
    );
  }

  return serviceClient;
}
