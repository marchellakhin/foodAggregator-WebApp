# Bite N Byte

**Bite N Byte** adalah aplikasi web untuk menemukan restoran dan menu,
melihat detail produk, serta membandingkan estimasi biaya pesanan di
GoFood dan GrabFood. Pengguna dapat memilih platform tujuan dan
melanjutkan pemesanan melalui aplikasi atau situs platform tersebut.

Aplikasi ini juga menyediakan fitur akun pengguna, pengajuan layanan
UMKM, serta webapp Admin untuk mengelola katalog, pengajuan, promosi,
pembayaran, dan operasional aplikasi.

## Fitur

### Guest dan User

-   Menjelajahi halaman Explore sebagai halaman utama.
-   Mencari restoran dan menu.
-   Melihat detail restoran, rating, jam operasional, menu, dan varian
    produk.
-   Membandingkan estimasi harga GoFood dan GrabFood, termasuk harga
    varian, biaya platform, dan voucher yang tersedia di data aplikasi.
-   Melanjutkan ke GoFood atau GrabFood melalui tautan platform.
-   Registrasi dan login menggunakan email/password atau Google Sign-In.
-   Verifikasi email dan pengiriman ulang email verifikasi.
-   Mengelola profil dan beberapa alamat.
-   Menyimpan restoran dan menu ke Favorit.
-   Melihat Riwayat Aktivitas dan notifikasi.

Guest dapat menjelajahi Explore dan detail restoran/menu. Fitur personal
seperti Profile, Favorit, dan Riwayat memerlukan login.

### Fitur UMKM

-   Mengajukan klaim profil bisnis yang sudah terdaftar.
-   Mengajukan koreksi data bisnis.
-   Mengajukan promosi berbayar dengan memilih paket.
-   Melihat daftar dan detail pengajuan beserta status, catatan Admin,
    dan lampiran.
-   Melihat invoice dan melanjutkan pembayaran promosi.

Pengajuan diproses oleh Admin. UMKM tidak mendapatkan akses langsung
untuk mengubah data utama restoran atau katalog.

### Webapp Admin

-   Melihat statistik pada Dashboard.
-   Mengelola restoran, kategori, menu, grup varian, dan opsi varian.
-   Mengelola data penawaran, harga, dan ketersediaan per platform.
-   Mengimpor katalog melalui CSV/XLSX dengan template, preview,
    validasi, deteksi duplikat, pilihan tindakan, dan laporan hasil.
-   Mengelola pemetaan produk antarplatform.
-   Memantau sinkronisasi harga dan peringatan data harga yang
    kedaluwarsa.
-   Meninjau pengajuan klaim, koreksi, dan promosi UMKM.
-   Mengelola paket promosi.
-   Melihat invoice dan meninjau proses refund.
-   Melihat notifikasi operasional.

## Alur Penggunaan Aplikasi (User Flow)

### 1. Guest dan User

```text
Buka Bite N Byte
       |
       v
Halaman Explore
       |
       v
Cari atau pilih restoran
       |
       v
Lihat detail restoran dan menu
       |
       v
Pilih menu dan lihat detail produk
       |
       v
Pilih varian/add-on (jika tersedia)
       |
       v
Bandingkan estimasi biaya GoFood dan GrabFood
       |
       v
Pilih platform tujuan
       |
       v
Login jika diminta untuk melanjutkan tindakan
       |
       v
Lanjut ke GoFood atau GrabFood
```

Guest dapat menjelajahi Explore serta melihat detail restoran dan menu tanpa login. Login diperlukan untuk fitur personal dan tindakan tertentu, seperti menyimpan favorit, mengakses riwayat/profil, serta melanjutkan tindakan pemesanan yang diproteksi. Setelah memilih platform, pengguna diarahkan ke layanan GoFood atau GrabFood; transaksi makanan tidak diproses di Bite N Byte.

**Alur akun:** Pengguna dapat mendaftar atau login menggunakan email/password maupun Google Sign-In. Untuk pendaftaran email, pengguna melakukan verifikasi email sebelum menggunakan fitur akun yang memerlukannya.

### 2. UMKM

```text
Login sebagai User
       |
       v
Masuk ke fitur UMKM
       |
       v
Ajukan klaim atau koreksi profil bisnis
       |
       v
Pilih paket promosi (untuk pengajuan promosi)
       |
       v
Buat pengajuan
       |
       v
Lakukan pembayaran promosi jika diperlukan
       |
       v
Admin meninjau pengajuan
       |
       v
Pantau status dan catatan pengajuan
```

UMKM dapat memantau daftar serta detail pengajuan, status proses, catatan Admin, invoice, dan pembayaran melalui halaman UMKM.

### 3. Admin

```text
Login sebagai Admin
       |
       v
Admin Dashboard
       |
       +------------------------------+
       |                              |
       v                              v
Kelola Katalog                 Tinjau Pengajuan UMKM
       |                              |
       v                              v
Tambah/edit restoran,          Periksa detail dan lampiran
kategori, menu, varian                |
       |                              v
       v                        Terima/tolak atau proses
Import katalog CSV/XLSX              pengajuan
       |                              |
       v                              v
Upload file dan preview        Pantau invoice, pembayaran,
       |                       promosi, dan refund
       v
Validasi dan deteksi duplikat
       |
       v
Pilih tindakan dan jalankan import
       |
       v
Lihat hasil import
```

Admin juga dapat mengelola penawaran harga dan ketersediaan per platform, pemetaan produk, paket promosi, notifikasi, serta operasional katalog.

## Perbandingan GoFood dan GrabFood

Katalog Bite N Byte menggunakan satu identitas restoran dan produk. Data
harga serta ketersediaan disimpan sebagai penawaran terpisah untuk
masing-masing platform. Perbandingan mempertimbangkan kombinasi varian
yang dipilih, data harga, biaya platform, dan voucher yang tersedia di
sistem.

Platform dengan estimasi biaya terendah dapat diberi penanda **Harga
Termurah**. Jika produk atau kombinasi varian tidak tersedia di salah
satu platform, platform tersebut tidak ditampilkan sebagai pilihan yang
tersedia.

Setelah memilih platform, pengguna diarahkan ke GoFood atau GrabFood.
Bite N Byte tidak memproses pesanan makanan secara langsung.

> **Catatan integrasi platform:** Repository ini belum berisi integrasi
> resmi untuk mengambil harga dan ketersediaan langsung dari API GoFood
> atau GrabFood. Mekanisme sinkronisasi katalog saat ini menyediakan
> provider `demo`, `manual`, dan `null`. Provider `demo` menghasilkan
> data harga/ketersediaan simulasi terjadwal; provider `manual` tidak
> mengambil snapshot eksternal. Data demo pada seed juga bersifat
> fiktif, bukan data atau penawaran resmi merchant.

## Teknologi

  Bagian                 Teknologi
  ---------------------- --------------------------------
  Framework web          Next.js 16
  UI                     React 19
  Bahasa                 TypeScript dan JavaScript
  Styling                Tailwind CSS 4
  Backend dan database   Supabase
  Autentikasi            Supabase Auth, `@supabase/ssr`
  Pembayaran promosi     Midtrans Snap
  Email transaksional    Resend
  Import katalog         ExcelJS
  Ikon                   Lucide React
  Pengujian              Node.js test runner
  Otomasi terjadwal      GitHub Actions

Versi dependency lengkap tersedia di `package.json`.

## Menjalankan Project Secara Lokal (Opsional)

### Prasyarat

-   Node.js yang mendukung Next.js 16.
-   npm.
-   Project Supabase yang sudah disiapkan.
-   Kredensial layanan eksternal jika ingin menguji fitur terkait,
    seperti Resend atau Midtrans.

### 1. Clone repository

``` bash
git clone https://github.com/marchellakhin/foodAggregator-WebApp.git
cd foodAggregator-WebApp
```

### 2. Install dependency

``` bash
npm install
```

### 3. Siapkan environment variables

Salin `.env.example` menjadi `.env.local`, lalu isi nilai sesuai project
Supabase dan layanan yang akan digunakan.

PowerShell:

``` powershell
Copy-Item .env.example .env.local
```

Variabel utama:

  ----------------------------------------------------------------------------
  Variable                                 Kegunaan
  ---------------------------------------- -----------------------------------
  `NEXT_PUBLIC_SUPABASE_URL`               URL project Supabase

  `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`   Publishable key Supabase

  `SUPABASE_SECRET_KEY`                    Secret key untuk operasi server
                                           yang memerlukan hak istimewa

  `NEXT_PUBLIC_SITE_URL`                   URL aplikasi untuk redirect
                                           autentikasi dan pembayaran

  `RESEND_API_KEY`                         API key Resend

  `RESEND_FROM_EMAIL`                      Alamat pengirim email

  `MIDTRANS_ENVIRONMENT`                   Environment Midtrans (`sandbox`
                                           atau `production`)

  `MIDTRANS_SERVER_KEY`                    Server key Midtrans

  `MIDTRANS_MERCHANT_ID`                   Merchant ID Midtrans

  `MIDTRANS_SIGNATURE_SECRET_KEY`          Secret untuk verifikasi signature
                                           notifikasi Midtrans
  ----------------------------------------------------------------------------

Sinkronisasi katalog, notifikasi internal, dan rekonsiliasi pembayaran
juga memakai secret khusus. Lihat `.env.example` serta workflow di
`.github/workflows/` untuk daftar lengkap dan konfigurasi
penjadwalannya.

**Jangan commit `.env.local` atau membagikan secret key, token, maupun
kredensial layanan ke repository.**

### 4. Siapkan database Supabase

Terapkan file SQL di `supabase/migrations/` secara berurutan dari nomor
`001` sampai migration terbaru melalui Supabase SQL Editor atau
mekanisme migrasi yang telah dikonfigurasi untuk project.

Untuk data demonstrasi lokal, jalankan `supabase/seed.sql` setelah
schema siap. Seed tersebut berisi data restoran dan menu fiktif untuk
pengembangan/demo. Paket promosi contoh tersedia di
`supabase/seed-promotion-packages.sql`.

Seed katalog **tidak membuat akun Supabase Auth maupun akun Admin**.
Akun demo perlu disiapkan pada Supabase Auth dan diberikan role yang
sesuai di tabel `user_roles`.

### 5. Jalankan development server

``` bash
npm run dev
```

Buka <http://localhost:3000>.

### 6. Build dan pengujian

``` bash
npm run build
npm test
npm run lint
```

## Demo Accounts

Akun berikut disediakan khusus untuk kebutuhan demo:

| Role | Email | Password |
|---|---|---|
| User | `nabilakayla.005@gmail.com` | `nabkay005` |
| Admin | `alyssashane2607@gmail.com` | `123456` |

## Sinkronisasi Katalog dan Otomasi

Repository menyediakan GitHub Actions untuk menjalankan beberapa
pekerjaan terjadwal, antara lain: - Sinkronisasi harga/ketersediaan
katalog setiap tiga jam. - Pengiriman email notifikasi UMKM secara
berkala. - Rekonsiliasi status pembayaran promosi. - Rekonsiliasi
peringatan harga katalog.

Workflow membutuhkan konfigurasi repository variables/secrets, termasuk
`APP_BASE_URL` dan secret endpoint terkait. Detail nama konfigurasi
dapat dilihat pada file workflow di `.github/workflows/`.

Provider sinkronisasi default adalah `demo` sesuai `.env.example`.
Karena itu, sinkronisasi terjadwal tidak berarti harga live
GoFood/GrabFood sedang diambil dari API resmi.

## Dokumentasi

Dokumentasi teknis tambahan tersedia di folder `docs/`, antara lain: -
`API_CONTRACT.md` dan `API_CONTRACT_REVISED.md` --- kontrak API. -
`CATALOG_API_CONTRACT.md` --- API katalog. - `CATALOG_IMPORT_FORMAT.md`
--- format file import katalog. - `INTEGRATION_GUIDE.md` --- panduan
integrasi autentikasi. - `NOTIFICATION_EVENT_INTEGRATION.md` ---
integrasi event dan notifikasi. - `OPERATIONAL_DESIGN.md` --- rancangan
operasional. - `PAYMENT_GATEWAY_FEASIBILITY.md` --- dokumentasi
kelayakan payment gateway. - `SEED_DATA.md` --- keterangan data demo.

## Catatan

-   Fitur yang memerlukan kredensial eksternal hanya dapat digunakan
    setelah environment variables dan konfigurasi layanan terkait
    disiapkan.
-   Midtrans menggunakan `sandbox` sebagai nilai default di
    `.env.example`; transaksi production memerlukan konfigurasi
    production yang valid.
-   Data seed dan provider `demo` hanya untuk kebutuhan pengembangan dan
    demonstrasi.
-   Ketersediaan fitur di deployment bergantung pada konfigurasi
    database, Supabase Auth, storage, environment variables, dan GitHub
    Actions.
