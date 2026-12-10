import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";

// Next.js 16 menggantikan `middleware` dengan `proxy`.
// File ini hanya bertanggung jawab me-refresh sesi Supabase dan
// menyinkronkan cookie. Otorisasi tetap dilakukan di server/route handler.
export async function proxy(request) {
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return response;
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });

        response = NextResponse.next({ request });

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // Wajib memakai getUser() (bukan getSession()) agar token divalidasi
  // ke Supabase Auth sekaligus memicu refresh cookie jika diperlukan.
  await supabase.auth.getUser();

  return response;
}

export const config = {
  matcher: [
    // Jalankan untuk semua route kecuali aset statis dan file publik.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
