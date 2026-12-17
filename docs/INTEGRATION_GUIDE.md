# Bite N Byte — Panduan Integrasi Auth (P1 & P3)

Panduan ini menjelaskan cara memakai Auth P2 yang sudah diimplementasikan.
Dokumen ini hanya mencakup endpoint autentikasi; bukan kontrak seluruh API aplikasi.

Rujukan kontrak lain:

- `docs/API_CONTRACT.md` — kontrak Auth P2.
- `docs/CATALOG_API_CONTRACT.md` — endpoint katalog P2, termasuk properti publik `isVerified` pada restoran.
- `docs/API_CONTRACT_REVISED.md` — endpoint operasional P3 untuk submission, review, attachment, paket promosi, dan notifikasi.
- `docs/NOTIFICATION_EVENT_INTEGRATION.md` — detail trigger, outbox, email worker, dan scheduler.

File implementasi utama:

- `proxy.js` — refresh sesi Supabase (Next 16 `proxy`, pengganti middleware).
- `lib/supabase/client.js` — Supabase client browser.
- `lib/supabase/server.js` — Supabase client server (cookies).
- `lib/auth/index.js` — guard dan helper bersama.
- `lib/auth/url.js` — helper URL redirect internal.
- `lib/api/response.js` — format response/error standar.
- `app/api/auth/*` — route handler register/login/logout/Google/callback/
  resend-verification/me.

---

## 1. Ringkasan Alur Auth

1. **Register** → `POST /api/auth/register`.
   Jika `requiresEmailVerification: true`, tampilkan instruksi cek email.
2. **Verifikasi email** → user klik tautan di email → Supabase redirect ke
   `/api/auth/callback` → server membuat sesi → redirect ke `next`.
3. **Login email/password** → `POST /api/auth/login` → response berisi `role`.
4. **Login Google** → arahkan browser ke `GET /api/auth/google?next=/...`.
5. **Cek sesi** → `GET /api/auth/me` (401 jika belum login).
6. **Logout** → `POST /api/auth/logout`.

Sesi disimpan di cookie oleh `@supabase/ssr` dan di-refresh oleh `proxy.js`.
Client tidak perlu menyimpan atau mengirim token manual.

---

## 2. Integrasi untuk P1 (Frontend)

### 2.1 Panggil API, jangan import guard server di client

`lib/auth` bersifat server-only (memakai `next/headers` melalui
`lib/supabase/server.js`). **Jangan** mengimpor `@/lib/auth` di Client Component.
Dari browser, gunakan endpoint `/api/auth/*`.

### 2.2 Login

```js
async function login(email, password) {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  const json = await res.json();

  if (!res.ok) {
    // json.error = { code, message }
    if (json.error.code === "EMAIL_NOT_VERIFIED") {
      // tampilkan state "cek email" + tombol kirim ulang
    }
    throw new Error(json.error.message);
  }

  // json.data = { user, role }
  return json.data;
}
```

Setelah sukses:

```js
const { role } = await login(email, password);
window.location.assign(role === "admin" ? "/admin" : "/explore");
```

### 2.3 Register + verifikasi email

```js
async function register({ email, password, fullName }) {
  const res = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, fullName }),
  });

  const json = await res.json();
  if (!res.ok) throw new Error(json.error.message);

  return json.data; // { user, requiresEmailVerification }
}
```

Jika `requiresEmailVerification === true`, tampilkan halaman "Cek email Anda".
Sediakan aksi kirim ulang:

```js
await fetch("/api/auth/resend-verification", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email }),
});
```

### 2.4 Login Google

Gunakan navigasi browser (bukan `fetch`) karena endpoint melakukan redirect:

```js
window.location.assign("/api/auth/google?next=/explore");
```

- Ganti `next` sesuai halaman tujuan yang aman (path internal).
- Setelah callback, browser kembali ke `next`. Panggil `/api/auth/me` untuk
  mengambil `role` dan melakukan redirect role-aware bila perlu.

### 2.5 Cek sesi / current user

```js
async function getMe() {
  const res = await fetch("/api/auth/me");
  if (res.status === 401) return null;

  const json = await res.json();
  if (!res.ok) throw new Error(json.error.message);

  return json.data; // { user, role }
}
```

Gunakan saat aplikasi pertama dimuat untuk menentukan:
- Guest vs User.
- Redirect Admin ke webapp Admin.
- Redirect Guest yang membuka Profile ke Login/Register.

### 2.6 Logout

```js
await fetch("/api/auth/logout", { method: "POST" });
window.location.assign("/");
```

### 2.7 Penanganan error standar

```js
const json = await res.json();
if (!res.ok) {
  const { code, message } = json.error;
  // petakan code -> pesan UI
}
```

Kode yang perlu ditangani P1:

| Code | Saran UI |
|---|---|
| `VALIDATION_ERROR` | Tampilkan error pada field |
| `INVALID_CREDENTIALS` | "Email atau password salah" |
| `EMAIL_NOT_VERIFIED` | Tampilkan opsi kirim ulang verifikasi |
| `SIGNUP_FAILED` | Tampilkan pesan dari `message` |
| `RESEND_FAILED` | Tampilkan retry |
| `UNAUTHENTICATED` | Alihkan ke Login |
| `OAUTH_FAILED` | Tampilkan error login Google |

### 2.8 Catatan session di frontend

- Request same-origin otomatis mengirim cookie sesi.
- Jangan membaca token dari localStorage; tidak dipakai di arsitektur ini.
- `proxy.js` hanya me-refresh sesi. Proteksi halaman tetap harus memeriksa
  `/api/auth/me` atau guard server.

### 2.9 Batas integrasi Sprint 1

- Tidak ada endpoint reset password pada backend saat ini. Frontend tidak boleh
  menampilkan seolah-olah email pemulihan telah dikirim.
- Google OAuth memerlukan provider Google aktif dan URL redirect yang benar di
  dashboard Supabase. Kode endpoint tersedia, tetapi konfigurasi provider harus
  diverifikasi pada project tim sebelum login Google dinyatakan siap.
- Registrasi email/password mengirim pengguna ke `/explore` setelah verifikasi.
- Endpoint katalog dan statistik belum tersedia pada Sprint 1. Gunakan fixture
  DEMO yang ditandai jelas sampai API dan data aktual disediakan.

---

## 3. Integrasi untuk P3 (Backend Operations)

P3 **tidak boleh** membuat sistem login/role sendiri. Gunakan helper yang sama.

### 3.1 Import path

```js
import {
  AuthError,
  getCurrentUser,
  getUserRole,
  requireAuth,
  requireAdmin,
  toPublicUser,
  USER_ROLE,
  ADMIN_ROLE,
} from "@/lib/auth";
```

Semua fungsi ini hanya untuk server (Route Handler, Server Component,
Server Action). Jangan dipakai di Client Component.

### 3.2 Perbedaan fungsi

| Fungsi | Perilaku | Return |
|---|---|---|
| `getCurrentUser()` | Tidak melempar error | `User \| null` |
| `getUserRole(userId, client?)` | Baca `user_roles` | `"user" \| "admin" \| null` |
| `requireAuth()` | Melempar `AuthError` 401 bila tidak login | `User` |
| `requireAdmin()` | Melempar `AuthError` 401/403 | `User` (admin) |
| `toPublicUser(user)` | Sanitasi objek user | objek user aman |

`getUserRole` menerima parameter kedua opsional berupa Supabase client yang
sudah ada, untuk menghindari pembuatan client baru.

### 3.3 Contoh endpoint wajib login

```js
import { requireAuth, AuthError, toPublicUser } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api/response";

export async function GET() {
  try {
    const user = await requireAuth();
    return jsonOk({ user: toPublicUser(user) });
  } catch (error) {
    if (error instanceof AuthError) {
      return jsonError(error.code, error.message, error.status);
    }
    return jsonError("INTERNAL_ERROR", "Terjadi kesalahan", 500);
  }
}
```

### 3.4 Contoh endpoint khusus Admin

```js
import { requireAdmin, AuthError } from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api/response";

export async function POST(request) {
  try {
    const admin = await requireAdmin();
    // ... logika Admin (mis. review pengajuan)
    return jsonOk({ reviewedBy: admin.id });
  } catch (error) {
    if (error instanceof AuthError) {
      return jsonError(error.code, error.message, error.status);
    }
    return jsonError("INTERNAL_ERROR", "Terjadi kesalahan", 500);
  }
}
```

### 3.5 Contoh cek role tanpa melempar error

```js
import { getCurrentUser, getUserRole } from "@/lib/auth";

const user = await getCurrentUser();
if (!user) {
  // guest
}

const role = user ? await getUserRole(user.id) : null;
if (role === "admin") {
  // tampilkan data operasional
}
```

### 3.6 Aturan penting untuk P3

1. **Selalu panggil guard di handler yang dilindungi.** Jangan mengandalkan
   `proxy.js` untuk otorisasi. Proxy hanya refresh sesi.
2. **Jangan percaya role dari client.** Role selalu dibaca dari `user_roles`
   lewat `getUserRole`/`requireAdmin`.
3. **Jangan menulis tabel katalog langsung** untuk menerapkan koreksi; tetap
   panggil service/API katalog P2 (sesuai Sprint Plan).
4. **Jangan membuat endpoint pendaftaran Admin.** Registrasi publik hanya
   menghasilkan role `user`.
5. **Gunakan format response** `jsonOk`/`jsonError` agar P1 mendapat bentuk
   konsisten.

### 3.7 Server Component / Server Action

Helper yang sama dapat dipakai langsung:

```js
import { getCurrentUser, getUserRole } from "@/lib/auth";

export default async function Page() {
  const user = await getCurrentUser();
  const role = user ? await getUserRole(user.id) : null;
  // render berdasarkan user/role
}
```

Ingat: `lib/auth` tidak boleh diimpor ke Client Component.

### 3.8 Integrasi katalog dan import Sprint 2

Katalog publik tidak memerlukan login:

- `GET /api/categories`
- `GET /api/restaurants`
- `GET /api/restaurants/{idOrSlug}`
- `GET /api/restaurants/{idOrSlug}/products`
- `GET /api/products/{uuid}`

Katalog Admin memerlukan role `admin`:

- `/api/admin/restaurants`, `/api/admin/categories`, `/api/admin/products`
- `/api/admin/products/{id}/variant-groups`,
  `/api/admin/variant-groups/{id}/options`
- `/api/admin/products/{id}/offers`,
  `/api/admin/offers/{id}/prices`,
  `/api/admin/offers/{id}/availability`
- `/api/admin/platforms`

Import Admin:

- `GET /api/admin/catalog/import/template?format=csv|xlsx`
- `POST /api/admin/catalog/import/preview` (`multipart/form-data`, field
  `file`)
- `POST /api/admin/catalog/import/commit` (JSON preview rows)
- `POST /api/admin/catalog/import/error-report`

Aturan penting:

1. **Jangan menulis tabel katalog langsung dari P3.** Gunakan endpoint katalog
   P2 di atas agar validasi, soft delete, dan riwayat harga/ketersediaan tetap
   konsisten.
2. **Delete bersifat soft delete.** Restoran/produk/kategori/varian/offer
   dinonaktifkan dengan `is_active = false`; data historis tidak dihapus.
3. **Riwayat harga dan availability bersifat append-only.** Jangan menimpa
   baris lama; tambahkan record baru.
4. **Import commit bersifat atomik.** Gunakan `all_or_nothing` bila seluruh
   baris harus berhasil, atau `valid_only` untuk melewati baris bermasalah.
5. Terapkan migration `005_catalog_sprint2.sql` dan
   `006_catalog_import_and_soft_delete.sql` secara manual sebelum memakai slug,
   soft delete kategori/varian, atau import commit.

Kontrak lengkap: `docs/CATALOG_API_CONTRACT.md`. Format import:
`docs/CATALOG_IMPORT_FORMAT.md`.

### 3.9 Integrasi personal, comparison, voucher, dan mapping Sprint 3 P2

User yang sudah login:

- `GET/PATCH /api/profile`
- `GET/POST /api/profile/addresses`
- `PATCH/DELETE /api/profile/addresses/{id}`
- `POST /api/profile/addresses/{id}/primary`
- `GET/POST /api/favorites`, `DELETE /api/favorites/{id}`
- `GET/POST /api/history`

Guest atau User:

- `POST /api/comparison`
- `POST /api/vouchers/estimate`

Admin:

- `GET/POST /api/admin/vouchers`, `GET/PATCH/DELETE /api/admin/vouchers/{id}`
- `GET/POST /api/admin/offers/{id}/variant-prices`
- `GET/POST /api/admin/offers/{id}/variant-availability`
- `GET /api/admin/products/{id}/mapping-suggestions`
- `POST /api/admin/products/{id}/mapping/confirm`

Aturan penting:

1. Terapkan `008_sprint3_p2_features.sql` secara manual. Jangan membuat nomor
   migration `008` lain tanpa koordinasi P3.
2. Comparison menghitung harga menu + penyesuaian varian + ongkir + service fee
   dari konfigurasi backend platform, lalu dikurangi estimasi voucher.
   `shippingFee` dan `serviceFee` wajib berasal dari backend, bukan hardcode
   frontend. Seed demo memakai GoFood 10000/2000 dan GrabFood 12000/3000.
3. Ketersediaan platform/varian bersifat konservatif: hanya status eksplisit
   `available` yang dianggap tersedia. Seed demo menyelaraskan seluruh offer
   GoFood dan GrabFood menjadi `available`.
4. Voucher adalah metadata Admin/backend. Jika request tidak mengirim kode
   platform, backend memakai `platforms.default_voucher_code`; kode eksplisit
   dari request tetap diutamakan. Estimasi bukan bukti voucher resmi platform
   dan wajib mempertahankan flag `isEstimate`.
5. Mapping produk selalu dikonfirmasi Admin. Konfirmasi tidak memindahkan riwayat
   varian platform secara otomatis (`variantDataMoved: false`).
6. Favorit menyimpan snapshot nama agar item nonaktif tetap dapat ditampilkan
   tanpa membuka akses ke katalog nonaktif.

Kontrak lengkap: `docs/SPRINT3_P2_API_CONTRACT.md`.

---

## 4. Peran `proxy.js`

- File: `proxy.js` di root (konvensi Next.js 16; `middleware` sudah deprecated).
- Tugas: memanggil `supabase.auth.getUser()` untuk memvalidasi token dan
  menyinkronkan cookie sesi.
- Bukan tempat otorisasi bisnis. Redirect/penolakan akses harus dilakukan di
  route handler atau Server Component dengan `requireAuth`/`requireAdmin`.

---

## 5. Konfigurasi yang Belum Bisa Dikerjakan dari Repo

P2 sudah menyiapkan kode, tetapi hal berikut harus diatur di dashboard
Supabase / Google Cloud:

1. Email provider + **Confirm email** aktif.
2. Site URL dan Redirect URL berisi `/api/auth/callback`.
3. Provider Google aktif beserta Client ID/Secret dan redirect URI Supabase.
4. Provisioning admin pertama secara manual di database.

Rincian langkah ada di `docs/API_CONTRACT.md` bagian 9.

---

## 6. Seed Data Development dan Health Check

- Seed demo: `supabase/seed.sql` (10 restoran fiktif Semarang, 6 kategori,
  40 produk, 15 variant group, 35 variant option, dan 80 offer GoFood +
  GrabFood lengkap dengan harga dan availability).
- Panduan jumlah data, UUID stabil, relasi produk ke dua platform, dan cara
  menjalankan seed manual ada di `docs/SEED_DATA.md`.
- Contoh response katalog (restoran, menu, detail produk) ada di
  `docs/CATALOG_API_CONTRACT.md`.
- Format import katalog Admin ada di `docs/CATALOG_IMPORT_FORMAT.md`.
- Jalankan migration 005 dan 006 secara manual sebelum seed, lalu jalankan
  `supabase/seed.sql`. Seed sudah mengisi `slug` untuk 10 restoran demo.
- Health check Sprint 1: `GET /api/health`.
- Semua data seed berlabel **DEMO** dan bukan data aktual/mitra resmi. Jangan
  menjalankan `db reset` atau `db push` hanya untuk seed.
