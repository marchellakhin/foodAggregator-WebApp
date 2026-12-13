# Bite N Byte API Contract — Auth P2 Sprint 1

Dokumen ini adalah kontrak resmi untuk endpoint autentikasi yang dipakai P1 (frontend)
dan P3 (backend operasional). Kontrak mengikuti implementasi kode, bukan rencana.

## 1. Prinsip Umum

- Base path: `/api/auth`
- Format body: JSON (`Content-Type: application/json`)
- Sesi disimpan sebagai cookie oleh `@supabase/ssr` dan di-refresh otomatis oleh
  `proxy.js`. Client tidak perlu mengirim token manual.
- Semua request dari browser harus same-origin; `fetch` dapat memakai
  `credentials: "same-origin"` (default browser modern).
- Validasi user di server selalu memakai `supabase.auth.getUser()`.

### Format sukses

```json
{
  "data": {}
}
```

### Format error

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Pesan yang aman ditampilkan",
    "details": {}
  }
}
```

`details` bersifat opsional dan hanya berisi informasi non-sensitif (contoh:
`supabaseCode`).

### Objek `user`

```json
{
  "id": "uuid",
  "email": "user@example.com",
  "fullName": "Nama Pengguna",
  "avatarUrl": "https://...",
  "emailConfirmed": true,
  "createdAt": "2026-01-01T00:00:00.000Z"
}
```

### Nilai `role`

- `"user"`
- `"admin"`
- `null` (belum punya baris role; seharusnya tidak terjadi untuk user baru)

Role dibaca dari tabel `public.user_roles`. Registrasi publik selalu mendapat
role `user` lewat trigger database. API tidak menerima field role dari client.

---

## 2. POST /api/auth/register

Mendaftarkan akun email/password melalui Supabase Auth.

### Request

```json
{
  "email": "user@example.com",
  "password": "rahasia123",
  "fullName": "Nama Pengguna"
}
```

- `email`: wajib, string
- `password`: wajib, minimal 6 karakter
- `fullName`: opsional; disimpan ke metadata `full_name` dan dipakai trigger
  membuat `profiles.full_name`

### Response 201

```json
{
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "fullName": "Nama Pengguna",
      "avatarUrl": null,
      "emailConfirmed": false,
      "createdAt": "2026-01-01T00:00:00.000Z"
    },
    "requiresEmailVerification": true
  }
}
```

- `requiresEmailVerification: true` berarti Supabase tidak membuat sesi karena
  konfirmasi email aktif. P1 harus menampilkan status "cek email".
- Jika konfirmasi email dimatikan di dashboard Supabase, `false` dan sesi
  langsung tersedia lewat cookie.

### Error

| Status | Code | Penyebab |
|---|---|---|
| 400 | `INVALID_JSON` | Body bukan JSON valid |
| 400 | `VALIDATION_ERROR` | Email/password kosong atau password < 6 |
| 400 | `SIGNUP_FAILED` | Ditolak Supabase (mis. email tidak valid) |

---

## 3. POST /api/auth/login

Login email/password.

### Request

```json
{
  "email": "user@example.com",
  "password": "rahasia123"
}
```

### Response 200

```json
{
  "data": {
    "user": { "...": "objek user" },
    "role": "user"
  }
}
```

P1 memakai `role` untuk redirect: `admin` ke webapp Admin, `user` ke Explore.

### Error

| Status | Code | Penyebab |
|---|---|---|
| 400 | `INVALID_JSON` | Body bukan JSON valid |
| 400 | `VALIDATION_ERROR` | Email/password kosong |
| 401 | `INVALID_CREDENTIALS` | Email atau password salah |
| 403 | `EMAIL_NOT_VERIFIED` | Email/password benar tetapi email belum dikonfirmasi |

Catatan keamanan: pesan tidak membedakan email tidak terdaftar vs password salah.

---

## 4. POST /api/auth/logout

Menghapus sesi Supabase dan cookie terkait.

### Response 200

```json
{ "data": { "signedOut": true } }
```

### Error

| Status | Code |
|---|---|
| 400 | `LOGOUT_FAILED` |

---

## 5. GET /api/auth/google

Memulai login Google OAuth. Endpoint ini **bukan JSON**, melainkan redirect.

### Request

```
GET /api/auth/google?next=/explore
```

- `next`: opsional, path internal tujuan setelah login (default `/`).
  Hanya path yang diawali `/` dan bukan `//`/`/\` yang diterima.

### Alur

1. Server membuat URL OAuth Supabase (PKCE) dan menyimpan code verifier di cookie.
2. Server redirect ke Google.
3. Google redirect kembali ke Supabase.
4. Supabase redirect ke `GET /api/auth/callback?code=...&next=...`.

### Error

Return JSON `OAUTH_FAILED` (400) bila gagal membuat URL OAuth.

---

## 6. GET /api/auth/callback

Endpoint callback untuk Google OAuth dan tautan verifikasi email.

### Request

```
GET /api/auth/callback?code=...&next=/
```

Mendukung dua bentuk parameter:

- `code` — ditukar dengan `exchangeCodeForSession` (alur PKCE, termasuk OAuth).
- `token_hash` + `type` — diverifikasi dengan `verifyOtp` (fallback tautan email).

### Perilaku

- Sukses: redirect ke `next` (default `/`).
- Gagal: redirect ke `/auth/login?error=<kode>`.
- Endpoint ini tidak mengembalikan JSON.

`next` divalidasi agar tidak menjadi open redirect.

---

## 7. POST /api/auth/resend-verification

Mengirim ulang email verifikasi untuk registrasi email/password.

### Request

```json
{ "email": "user@example.com" }
```

### Response 200

```json
{ "data": { "sent": true } }
```

### Error

| Status | Code |
|---|---|
| 400 | `INVALID_JSON` |
| 400 | `VALIDATION_ERROR` |
| 400 | `RESEND_FAILED` |

---

## 8. GET /api/auth/me

Mengambil user dan role dari sesi saat ini. Dipakai P1 untuk cek sesi awal,
refresh state setelah callback, dan menentukan tampilan berdasarkan role.

### Response 200

```json
{
  "data": {
    "user": { "...": "objek user" },
    "role": "admin"
  }
}
```

### Error

| Status | Code | Penyebab |
|---|---|---|
| 401 | `UNAUTHENTICATED` | Tidak ada sesi valid / token kedaluwarsa |
| 500 | `INTERNAL_ERROR` | Gagal membaca data user/role |

---

## 9. Konfigurasi Supabase Dashboard yang Masih Diperlukan

Kode sudah siap, tetapi konfigurasi berikut harus dilakukan di dashboard
Supabase project (bukan di repo):

### 9.1 Email/password + verifikasi email

- Authentication → Providers → Email: **Enable**.
- Authentication → Providers → Email → **Confirm email**: aktifkan agar email
  wajib diverifikasi sebelum login.
- Pastikan SMTP/email provider Supabase berfungsi (default Supabase dapat
  dipakai untuk development).

### 9.2 URL Configuration

- Authentication → URL Configuration → **Site URL**:
  nilai yang sama dengan `NEXT_PUBLIC_SITE_URL`, mis. `http://localhost:3000`.
- **Redirect URLs** harus mencakup:
  - `http://localhost:3000/api/auth/callback`
  - URL production, mis. `https://bite-n-byte.example.com/api/auth/callback`

### 9.3 Google OAuth

- Buat OAuth Client ID/Secret di Google Cloud Console.
- Google Console → Authorized redirect URI:
  `https://<project-ref>.supabase.co/auth/v1/callback`
- Supabase → Authentication → Providers → Google: aktifkan dan isi Client ID
  dan Client Secret.
- Pastikan consent screen dan test user (jika mode testing) dikonfigurasi.

### 9.4 Role Admin

- Tidak ada pendaftaran Admin lewat API. Registrasi selalu menghasilkan role
  `user` dari trigger database.
- Provisioning admin pertama dilakukan manual di database, mis. dengan menambah
  baris `user_roles (user_id, role)` bernilai `admin` untuk user yang sudah ada.
  Jangan mengekspos operasi ini ke client publik.

---

## 10. Catatan Keamanan

- Secret Supabase (service role key) tidak dipakai dan tidak boleh dikirim ke
  client. Endpoint ini hanya memakai key publik lewat `@supabase/ssr`.
- Otorisasi endpoint Admin tidak dilakukan oleh `proxy.js`; gunakan
  `requireAdmin()` dari `@/lib/auth` di setiap handler yang dilindungi.
- Detail integrasi P1/P3 ada di `docs/INTEGRATION_GUIDE.md`.
