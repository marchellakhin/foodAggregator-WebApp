# Bite N Byte — Product & User Flow Specification

> **Dokumen acuan bersama (single source of truth) untuk kebutuhan fungsional Bite N Byte.**
> Dokumen ini merangkum keputusan yang sudah disepakati dalam diskusi user flow. Tujuannya agar seluruh anggota tim menggunakan pemahaman dan asumsi produk yang sama saat membuat user flow, flowchart, desain UI/UX, database, API, dan implementasi.

**Status dokumen:** Draft kebutuhan fungsional berdasarkan hasil diskusi  
**Bahasa:** Indonesia  
**Cakupan:** Aplikasi pengguna (Guest/User), fitur UMKM, dan webapp Admin  

---

## 1. Tujuan dan Gambaran Produk

Bite N Byte adalah aplikasi yang membantu pengguna menemukan restoran dan menu, melihat detail produk, serta membandingkan estimasi biaya menu yang tersedia di **GoFood** dan **GrabFood**. Setelah membandingkan, pengguna dapat melanjutkan ke platform yang dipilih.

Bite N Byte juga menyediakan:

- Informasi restoran dan katalog menu yang dikelola secara terpusat.
- Fitur favorit dan riwayat aktivitas untuk pengguna yang sudah login.
- Fitur pengajuan UMKM untuk klaim profil bisnis, koreksi data, dan promosi berbayar.
- Webapp Admin untuk mengelola data, memproses pengajuan UMKM, mengatur paket promosi, dan memantau operasional data.

### 1.1 Prinsip utama produk

1. **Explore adalah halaman awal sekaligus homepage.** Pengguna tidak diarahkan ke dashboard lain saat membuka aplikasi.
2. **Satu produk di katalog Bite N Byte dapat terhubung ke data GoFood dan GrabFood.** Profil produk dan daftar varian dikelola sebagai data gabungan, sedangkan harga dan ketersediaan per platform tetap terpisah.
3. **Admin adalah satu-satunya pihak yang melakukan CRUD data utama restoran dan menu.** UMKM dapat mengajukan klaim atau koreksi, tetapi tidak mengubah data secara langsung.
4. **Guest tetap dapat menjelajahi Bite N Byte.** Login diperlukan untuk fitur personal seperti Favorit dan akses Profile.
5. **Status pengajuan harus dapat dilacak.** Pengguna dapat melihat status dan catatan Admin melalui halaman UMKM di Profile.

---

## 2. Jenis Pengguna dan Hak Akses

| Jenis | Keterangan | Hak akses utama |
|---|---|---|
| **Guest** | Pengguna yang belum login | Melihat Explore, mencari restoran/menu, membuka detail, dan melakukan perbandingan harga. Tidak dapat menyimpan Favorit. |
| **User** | Pengguna yang sudah login | Seluruh akses Guest, ditambah Profile, pengelolaan alamat, Favorit, Riwayat Aktivitas, dan fitur pengajuan UMKM. |
| **Admin** | Pengelola Bite N Byte melalui webapp | Mengelola data restoran/menu, memproses pengajuan UMKM, mengelola paket promosi, dan melihat statistik dashboard. |

### 2.1 Aturan role

- Semua Admin memiliki hak akses penuh yang sama. Tidak ada pembagian role Admin bertingkat dalam kebutuhan yang sudah disepakati.
- Admin dan User menggunakan halaman login Bite N Byte yang sama. Setelah login, sistem memeriksa role dan mengarahkan pengguna ke halaman yang sesuai.
- Guest dapat langsung membuka Explore tanpa login.
- Guest yang membuka Profile diarahkan ke Login/Register.
- Tidak ada fitur pengelolaan akun pengguna di webapp Admin. Admin tidak memiliki kebutuhan CRUD akun pengguna berdasarkan keputusan saat ini.

### 2.2 Ringkasan pengalihan halaman setelah login

| Kondisi | Halaman tujuan |
|---|---|
| Guest membuka aplikasi | Explore |
| Guest membuka Profile | Login/Register |
| User berhasil login | Explore |
| Admin berhasil login | Dashboard Admin (webapp) |

---

## 3. Navigasi dan Struktur Halaman

### 3.1 Bottom navigation

Untuk versi cakupan saat ini, bottom navigation aplikasi pengguna hanya memiliki dua menu:

1. **Explore** — sekaligus menjadi homepage.
2. **Profile** — berisi informasi akun, alamat, aktivitas, Favorit, dan menu UMKM.

Tidak ada tab bottom navigation terpisah untuk Search, Favorit, atau UMKM.

### 3.2 Peta halaman tingkat tinggi

```mermaid
flowchart TD
    A[Pengguna membuka Bite N Byte] --> B[Explore / Homepage]
    B --> C[Search Results]
    B --> D[Restaurant Detail]
    C --> D
    D --> E[Product Detail]
    E --> F[Price Comparison]
    F --> G[GoFood atau GrabFood]
    G --> F
    B --> H[Profile]
    H --> I{Sudah login?}
    I -->|Belum| J[Login / Register]
    I -->|Sudah| K[Profile User]
    J --> K
    K --> L[Favorit]
    K --> M[Riwayat Aktivitas]
    K --> N[Menu UMKM]
    N --> O[Pengantar UMKM dan Riwayat Pengajuan]
    O --> P[Klaim Profil Bisnis]
    O --> Q[Ajukan Koreksi Data]
    O --> R[Ajukan Promosi Berbayar]
```

---

## 4. Explore / Homepage

Explore adalah halaman pertama yang dibuka pengguna, baik Guest maupun User.

### 4.1 Komponen utama Explore

- Search bar.
- Kategori makanan.
- Rekomendasi restoran.
- Konten/promosi UMKM.
- Bagian khusus Promosi.
- Banner promosi.

### 4.2 Rekomendasi restoran

Rekomendasi restoran mempertimbangkan beberapa faktor:

- Kemiripan kategori makanan dengan kebutuhan atau pencarian pengguna.
- Lokasi restoran yang lebih dekat.
- Popularitas restoran.
- Rating restoran.

**Catatan:** Faktor-faktor tersebut sudah disepakati sebagai pertimbangan rekomendasi. Bobot, rumus pemeringkatan, dan urutan prioritas teknis belum ditentukan.

### 4.3 Penayangan promosi berbayar

Promosi UMKM yang sudah memenuhi syarat untuk ditayangkan dapat muncul dalam tiga bentuk:

1. Bagian khusus **Promosi** di Explore.
2. Rekomendasi restoran dengan label **Promosi**.
3. Banner promosi di Explore.

Promosi hanya boleh ditayangkan ketika:

- Pembayaran berhasil; dan
- Periode promosi sedang aktif.

Promosi yang sudah selesai tidak lagi ditampilkan di Explore, tetapi riwayatnya tetap tersimpan di halaman UMKM.

---

## 5. Search Results

Search Results menampilkan hasil pencarian restoran dan/atau makanan berdasarkan kata kunci pengguna.

### 5.1 Pemuatan hasil

- Menggunakan **infinite scroll**.
- Hasil berikutnya dimuat saat pengguna menggulir ke bawah.

### 5.2 Mempertahankan kondisi pencarian

Ketika pengguna membuka Restaurant Detail lalu kembali ke Search Results, sistem mempertahankan:

- Kata kunci pencarian.
- Filter yang sedang digunakan.
- Pengurutan hasil.
- Posisi scroll.

Halaman tidak kembali ke kondisi awal dan tidak otomatis mengatur ulang pencarian.

---

## 6. Restaurant Detail

Restaurant Detail menampilkan informasi restoran dan katalog menu dari restoran tersebut.

### 6.1 Pencarian menu di dalam restoran

- Tersedia search bar khusus untuk mencari menu di restoran yang sedang dibuka.
- Hasil pencarian langsung memfilter katalog menu pada halaman yang sama.
- Pengguna tidak diarahkan ke halaman Search Results baru.

### 6.2 Pengelompokan dan filter katalog

- Menu dikelompokkan berdasarkan kategori, misalnya makanan utama, minuman, dan camilan.
- Terdapat filter platform **GoFood** dan **GrabFood**.
- Secara default, semua platform ditampilkan.
- Pengguna dapat memilih GoFood saja, GrabFood saja, atau keduanya.
- Katalog tetap berfungsi sebagai katalog gabungan; filter platform hanya mempersempit menu berdasarkan ketersediaan platform.

### 6.3 Mempertahankan kondisi halaman

Ketika pengguna membuka Product Detail lalu kembali, Restaurant Detail mempertahankan:

- Kata kunci pencarian menu.
- Filter platform.
- Kategori yang dipilih.
- Posisi scroll.

---

## 7. Product Detail

Product Detail menampilkan informasi satu produk/menu yang dipilih dari katalog Bite N Byte.

### 7.1 Pemilihan varian

- Varian dikelompokkan berdasarkan jenisnya, misalnya ukuran dan tingkat kepedasan.
- Pengguna wajib memilih satu opsi dari setiap kelompok varian yang tersedia.
- Daftar pilihan varian menggunakan struktur gabungan di Bite N Byte.

### 7.2 Varian yang tidak tersedia di salah satu platform

Pengguna tetap boleh memilih kombinasi varian meskipun kombinasi tersebut tidak tersedia di salah satu platform.

Saat pengguna masuk ke Price Comparison:

- Hanya platform yang menyediakan kombinasi varian tersebut yang ditampilkan.
- Jika kombinasi tidak tersedia di GoFood maupun GrabFood, tampilkan pesan bahwa produk dengan kombinasi varian tersebut sedang tidak tersedia di kedua platform.

---

## 8. Price Comparison

Price Comparison menampilkan perbandingan estimasi biaya produk/varian yang dipilih di GoFood dan GrabFood.

### 8.1 Urutan platform

Urutan kartu platform selalu:

1. GoFood.
2. GrabFood.

Urutan tidak berubah berdasarkan platform yang lebih murah.

### 8.2 Penanda harga termurah

- Platform dengan total biaya paling rendah diberi label **Harga Termurah**.
- Jika hanya satu platform yang menyediakan kombinasi varian, hanya platform tersebut yang ditampilkan.
- Jika keduanya tidak menyediakan kombinasi varian, tampilkan pesan tidak tersedia.

### 8.3 Tombol menuju platform eksternal

Setiap kartu platform memiliki tombol masing-masing:

- **Buka GoFood**.
- **Buka GrabFood**.

Sebelum pengguna meninggalkan Bite N Byte, tampilkan konfirmasi. Setelah dikonfirmasi:

- Buka aplikasi GoFood/GrabFood jika aplikasi terkait terpasang.
- Jika aplikasi tidak terpasang, buka versi web platform tersebut.

### 8.4 Kondisi ketika kembali dari platform eksternal

Ketika pengguna kembali ke Bite N Byte, halaman Price Comparison mempertahankan:

- Produk yang dibandingkan.
- Kombinasi varian.
- Alamat yang digunakan.
- Hasil perbandingan sebelumnya.

Hasil sebelumnya tidak otomatis dimuat ulang hanya karena pengguna kembali dari GoFood atau GrabFood.

### 8.5 Perubahan alamat pada Price Comparison

- Pengguna dapat mengganti alamat dari halaman Price Comparison.
- Setelah alamat diganti, Bite N Byte langsung menghitung ulang estimasi biaya untuk alamat baru.
- Sistem menanyakan apakah alamat baru ingin dijadikan alamat utama.
- Jika pengguna memilih menjadikannya alamat utama, alamat utama di Profile diperbarui.
- Jika tidak, alamat utama yang tersimpan tetap sama.

---

## 9. Profile, Alamat, Favorit, dan Riwayat Aktivitas

### 9.1 Isi Profile untuk User

Profile pengguna yang sudah login memiliki bagian:

- Informasi akun.
- Edit profil.
- Kelola alamat.
- Riwayat Aktivitas.
- Favorit.
- Menu khusus UMKM.
- Logout.

### 9.2 Pengelolaan alamat

- Pengguna dapat menyimpan beberapa alamat.
- Pengguna memilih sendiri satu alamat sebagai alamat utama melalui Profile.
- Alamat utama digunakan sebagai alamat default dalam proses perbandingan harga.
- Jika alamat utama dihapus sementara alamat lain masih tersimpan, sistem otomatis menetapkan salah satu alamat lain sebagai alamat utama.
- Jika satu-satunya alamat dihapus, pengguna boleh melanjutkan tanpa alamat utama sampai menambahkan alamat baru.

**Belum ditentukan:** aturan pemilihan alamat pengganti secara otomatis jika terdapat beberapa alamat tersimpan.

### 9.3 Favorit

- Guest tidak dapat menambahkan restoran/menu ke Favorit.
- Jika Guest menekan tombol Favorit, sistem meminta login/register.
- Setelah login berhasil, restoran/menu yang tadi dipilih otomatis ditambahkan ke Favorit.
- Halaman Favorit memiliki dua tab: **Restoran** dan **Menu**.
- User dapat menghapus item dari Favorit.
- Restoran favorit membuka Restaurant Detail.
- Menu favorit membuka Product Detail.
- Item Favorit yang sudah tidak tersedia tetap ditampilkan dengan keterangan bahwa data tidak tersedia, tetapi tidak dapat dibuka.

### 9.4 Riwayat Aktivitas

Riwayat Aktivitas mencakup:

- Riwayat pencarian restoran dan makanan.
- Restoran yang pernah dibuka.
- Menu yang pernah dibuka.
- Riwayat perbandingan harga.

Riwayat perbandingan harga hanya menampilkan:

- Nama produk.
- Nama restoran.

Rincian harga, varian, alamat, dan detail biaya dari perbandingan lama tidak perlu disimpan/ditampilkan sebagai bagian riwayat berdasarkan keputusan saat ini.

---

## 10. Autentikasi

### 10.1 Metode autentikasi

Bite N Byte mendukung:

1. Email dan password.
2. Google Sign-In.

### 10.2 Verifikasi email

Untuk akun yang mendaftar menggunakan email dan password:

- Pengguna wajib memverifikasi email sebelum dapat login.

**Belum ditentukan:** detail verifikasi untuk Google Sign-In, alur lupa password, aturan password, dan detail field registrasi.

### 10.3 Login Admin dan User

- Admin dan User menggunakan halaman login Bite N Byte yang sama.
- Sistem mengecek role setelah autentikasi.
- Admin diarahkan ke Dashboard Admin.
- User diarahkan ke Explore.

---

## 11. Fitur UMKM

### 11.1 Akses ke fitur UMKM

- Fitur UMKM hanya dapat diakses melalui menu khusus UMKM di Profile.
- Tidak ada tombol pengajuan klaim/koreksi/promosi langsung di Restaurant Detail atau Explore.
- Saat dibuka, pengguna melihat halaman pengantar UMKM terlebih dahulu.

### 11.2 Halaman pengantar UMKM

Halaman pengantar menyediakan tiga pilihan:

1. Klaim Profil Bisnis.
2. Ajukan Koreksi Data.
3. Ajukan Promosi Berbayar.

Halaman ini juga menampilkan riwayat pengajuan secara lengkap, meliputi jenis pengajuan, detail, tanggal, dan status.

### 11.3 Status dan notifikasi pengajuan UMKM

Status umum pengajuan yang digunakan:

- **Menunggu Persetujuan** — menunggu pemeriksaan Admin.
- **Ditunda** — Admin meminta revisi; pengguna perlu memperbaiki pengajuan.
- **Disetujui** — pengajuan diterima.
- **Ditolak** — pengajuan ditolak dengan catatan/alasan dari Admin.

Aturan revisi:

- Admin dapat menyetujui, menolak, atau meminta revisi.
- Jika Admin meminta revisi, status menjadi **Ditunda**.
- Pengguna melihat catatan revisi, memperbaiki pengajuan, lalu mengirim ulang.
- Setelah dikirim ulang, status kembali menjadi **Menunggu Persetujuan**.
- Jika pengajuan ditolak, pengguna juga dapat memperbaiki pengajuan yang sama dan mengirimkannya kembali untuk ditinjau ulang.

Notifikasi:

- Admin menerima notifikasi pengajuan baru melalui webapp dan email.
- Pengguna menerima perubahan status dari Admin melalui notifikasi webapp Bite N Byte saja, tanpa email.

Saat Admin membuka detail pengajuan, Admin melihat informasi versi pengajuan terbaru, termasuk data dan dokumen pendukung. Riwayat revisi maupun pengajuan lain dari pengguna tidak ditampilkan pada halaman detail tersebut.

---

## 12. Klaim Profil Bisnis

### 12.1 Alur klaim

1. Pengguna membuka menu UMKM di Profile.
2. Pengguna memilih Klaim Profil Bisnis.
3. Pengguna mencari bisnis yang sudah terdaftar di Bite N Byte.
4. Pengguna memilih profil bisnis yang ingin diklaim.
5. Pengguna mengisi identitas pemohon dan informasi bisnis.
6. Pengguna mengunggah dokumen bukti kepemilikan/kewenangan.
7. Pengguna memberikan tautan media sosial atau kontak resmi bisnis.
8. Pengguna mengirim pengajuan kepada Admin.
9. Admin meninjau dan menyetujui, menolak, atau meminta revisi.

Klaim hanya berlaku untuk profil bisnis yang sudah terdaftar di Bite N Byte. Pengajuan klaim bukan jalur untuk mendaftarkan bisnis baru.

### 12.2 Dampak klaim disetujui

- Profil bisnis menampilkan label publik **Terverifikasi**.
- User yang mengklaim hanya memperoleh tanda/status bahwa bisnis tersebut telah terverifikasi sebagai miliknya.
- User/UMKM tidak memperoleh hak CRUD.
- Seluruh pengelolaan profil bisnis, katalog, menu, dan informasi lainnya tetap menjadi wewenang Admin.
- Jika suatu bisnis sudah berstatus Terverifikasi, pengguna lain tidak lagi melihat tombol untuk mengajukan klaim atas bisnis tersebut.

---

## 13. Pengajuan Koreksi Data

### 13.1 Alur pengajuan

1. Pengguna memilih Ajukan Koreksi Data.
2. Pengguna mencari dan memilih satu bisnis yang sudah terdaftar.
3. Pengguna memilih bagian data yang dianggap salah.
4. Pengguna memasukkan usulan perbaikan.
5. Pengguna menjelaskan alasan koreksi.
6. Pengguna mengunggah bukti pendukung.
7. Pengguna mengirim pengajuan kepada Admin.

### 13.2 Banyak koreksi dalam satu pengajuan

- Satu pengajuan boleh berisi beberapa koreksi.
- Seluruh koreksi dalam satu formulir harus ditujukan ke bisnis yang sama.

### 13.3 Setelah pengajuan disetujui

Admin dapat memilih salah satu cara:

- **Terapkan otomatis:** sistem memperbarui data berdasarkan usulan koreksi yang disetujui.
- **Perbarui manual:** Admin mengubah data sendiri berdasarkan usulan koreksi.

Pengguna tidak mengubah data secara langsung, termasuk setelah klaim bisnis disetujui.

---

## 14. Pengajuan Promosi Berbayar

### 14.1 Alur pengajuan

1. Pengguna memilih Ajukan Promosi Berbayar.
2. Pengguna mencari dan memilih bisnis yang sudah terdaftar di Bite N Byte.
3. Pengguna memilih paket promosi yang disediakan Bite N Byte.
4. Pengguna mengisi materi promosi dan periode promosi sesuai ketentuan paket.
5. Pengguna mengirim pengajuan.
6. Admin meninjau pengajuan.
7. Jika disetujui, Admin menerbitkan instruksi pembayaran melalui webapp.
8. Pengguna membayar melalui payment gateway terintegrasi.
9. Setelah pembayaran berhasil, promosi dijadwalkan/diaktifkan berdasarkan tanggal mulai yang dipilih.

### 14.2 Paket promosi

- Paket promosi disediakan oleh Bite N Byte.
- Nominal pembayaran otomatis mengikuti harga paket yang dipilih.
- Admin memiliki CRUD operasional terhadap paket promosi, meliputi menambah, mengedit, dan menonaktifkan paket. Paket yang sudah pernah digunakan pengajuan tidak dihapus permanen agar riwayat dan snapshot harga tetap terjaga.
- Data paket mencakup harga, durasi, dan ketentuan.

### 14.3 Batas waktu pembayaran

- Sistem menetapkan batas waktu pembayaran dengan durasi tetap untuk semua pengajuan.
- Durasi yang disepakati adalah **7 × 24 jam** sejak instruksi pembayaran diterbitkan.
- Jika pembayaran belum berhasil sampai batas waktu, status berubah menjadi **Kedaluwarsa**.
- Perubahan menjadi Kedaluwarsa tidak memerlukan notifikasi khusus kepada pengguna; status cukup diperbarui di riwayat pengajuan.

### 14.4 Aktivasi dan akhir periode

- Promosi otomatis aktif sesuai tanggal mulai yang dipilih pengguna, selama pembayaran sudah berhasil.
- Jika pembayaran berhasil setelah tanggal mulai promosi terlewati (meskipun masih dalam batas waktu pembayaran), pengajuan dibatalkan.
- Untuk kondisi tersebut, pembayaran dikembalikan otomatis (*automatic refund*) ke metode pembayaran semula.
- Setelah periode promosi berakhir, status menjadi **Selesai**.
- Promosi berstatus Selesai tidak lagi ditampilkan di Explore.
- Riwayat dan detail promosi tetap tersimpan di halaman UMKM.

### 14.5 Pembatalan oleh pengguna

- Pengguna dapat membatalkan pengajuan selama pengajuan belum disetujui Admin.
- Pengguna wajib mengisi alasan pembatalan.
- Status berubah menjadi **Dibatalkan**.
- Pengajuan tetap tersimpan di riwayat.

### 14.6 Pengajuan ditolak atau perlu revisi

- Jika ditolak, pengguna dapat memperbaiki pengajuan yang sama dan mengirimkannya kembali.
- Jika Admin meminta revisi, status menjadi **Ditunda**.
- Setelah pengguna mengirim ulang hasil revisi, status kembali menjadi **Menunggu Persetujuan**.
- Admin meninjau ulang pengajuan tersebut.

### 14.7 Status Implementasi Payment Gateway

Midtrans telah dipilih sebagai payment gateway Bite N Byte dengan pendekatan Midtrans Snap sebagai arah integrasi awal.

Fondasi pembayaran pada backend sudah tersedia, meliputi:

- Tabel `public.payment_invoices` untuk menyimpan informasi invoice pembayaran.
- RPC `issue_umkm_promotion_invoice()` untuk menyimpan invoice gateway dan mengubah status pengajuan promosi menjadi `pending_payment`.
- Trigger `set_p3_payment_due_at()` untuk menetapkan batas pembayaran selama 7 × 24 jam sejak invoice diterbitkan.
- Helper `calculatePaymentDueAt()` dan `isPaymentDeadlinePassed()` untuk pengelolaan batas pembayaran.
- Helper `shouldCancelAndRefundLatePayment()` untuk memeriksa pembayaran yang berhasil setelah tanggal mulai promosi.

Fondasi backend integrasi transaksi Midtrans sudah tersedia, meliputi pembuatan transaksi Snap, webhook dengan verifikasi signature dan Get Status API, invoice deadline tujuh hari, rekonsiliasi dan expiry invoice, serta Cancel/Refund untuk pembayaran setelah tanggal mulai promosi. Jadwal promosi dibuat otomatis dari snapshot paket setelah pembayaran terverifikasi dan tepat waktu.

Pendaftaran merchant, aktivasi metode pembayaran, pengujian transaksi melalui Sandbox end-to-end, serta verifikasi scheduler pada deployment tetap diperlukan sebelum integrasi dinyatakan siap produksi.

### 14.8 Siklus status promosi

Status yang telah disebutkan dalam diskusi:

| Status | Makna |
|---|---|
| Menunggu Persetujuan | Pengajuan menunggu peninjauan Admin. |
| Ditunda | Admin meminta revisi dari pengguna. |
| Ditolak | Pengajuan ditolak; pengguna dapat memperbaiki dan mengirim ulang. |
| Menunggu Pembayaran | Pengajuan disetujui dan instruksi pembayaran telah diterbitkan. |
| Kedaluwarsa | Batas pembayaran 7 × 24 jam terlewati tanpa pembayaran berhasil. |
| Dibatalkan | Pengguna membatalkan pengajuan sebelum disetujui Admin. |
| Aktif | Promosi sedang berjalan dan ditampilkan di Explore. |
| Selesai | Periode promosi telah berakhir. |

**Catatan:** Backend mengirim `details.promotion.lifecycle.status` sebagai status turunan `scheduled`, `active`, atau `completed` berdasarkan waktu dan record jadwal. Nilai tersebut tidak menambah status baru pada kolom `umkm_submissions.status`; label final yang ditampilkan UI tetap mengikuti kesepakatan P1. Pembayaran yang terkonfirmasi setelah deadline invoice tetapi sebelum tanggal mulai ditandai `payment_review_required` dan tidak membuat jadwal otomatis karena aturan refund untuk kondisi tersebut belum ditetapkan.

---

## 15. Webapp Admin

### 15.1 Dashboard utama

Dashboard Admin menampilkan ringkasan statistik:

- Jumlah pengguna.
- Jumlah restoran.
- Jumlah menu.
- Jumlah promosi aktif.
- Jumlah pengajuan UMKM berdasarkan status.

### 15.2 Menu pengajuan UMKM

Pengajuan dipisahkan menjadi tiga menu/tab:

1. Klaim Profil Bisnis.
2. Koreksi Data.
3. Promosi Berbayar.

Admin mendapat notifikasi ketika ada pengajuan baru melalui:

- Notifikasi webapp.
- Email.

Untuk tiap pengajuan, Admin dapat:

- Menyetujui.
- Menolak dengan catatan/alasan.
- Meminta revisi dengan catatan yang harus ditindaklanjuti pengguna.

Admin melihat data dan dokumen dari versi pengajuan terbaru saja pada halaman detail.

### 15.3 Notifikasi perubahan status kepada pengguna

Jika status pengajuan berubah karena tindakan Admin, pengguna menerima notifikasi melalui webapp Bite N Byte. Tidak ada email untuk notifikasi perubahan status kepada pengguna.

### 15.4 Pengelolaan paket promosi

Admin dapat menambah, mengedit, dan menonaktifkan paket promosi. Paket yang dinonaktifkan tidak lagi ditampilkan sebagai pilihan baru, tetapi data paket dan relasi submission lama tetap dipertahankan agar riwayat dan snapshot transaksi tidak rusak. Informasi yang dapat dikelola mencakup harga, durasi, dan ketentuan.

### 15.5 Pengelolaan akun pengguna

Tidak termasuk cakupan webapp Admin. Tidak ada kebutuhan untuk menampilkan daftar akun pengguna atau melakukan CRUD akun pengguna.

---

## 16. Pengelolaan Data Restoran dan Menu

### 16.1 Cakupan data

Admin mengelola:

- Profil restoran/UMKM.
- Katalog menu.
- Harga GoFood dan GrabFood.
- Kategori makanan.
- Varian produk.
- Informasi pendukung lain yang ditampilkan di Bite N Byte.

### 16.2 Metode pengelolaan

**Individual:** Admin dapat menambah, mengedit, dan menghapus data satu per satu.

**Massal:** Admin dapat mengimpor data melalui unggah file.

### 16.3 Format file impor

Format yang didukung:

- Excel (`.xlsx`).
- CSV (`.csv`).
- Template khusus yang dapat diunduh dari webapp Bite N Byte.

### 16.4 Alur impor

1. Admin mengunggah file.
2. Sistem memvalidasi format dan isi file.
3. Sistem menampilkan preview data.
4. Sistem menampilkan hasil validasi, termasuk data valid, tidak valid, dan kemungkinan duplikat.
5. Admin memilih untuk mengimpor data valid saja atau membatalkan seluruh proses.
6. Sistem memproses data sesuai pilihan Admin.

### 16.5 Penanganan duplikat

- Sistem mencocokkan nama dan alamat restoran.
- Sistem perlu mempertimbangkan kemungkinan perbedaan penulisan nama agar duplikat tidak terlewat.
- Data yang terdeteksi sebagai duplikat ditandai untuk diperiksa Admin.
- Admin dapat memilih memperbarui data yang sudah ada atau melewati data tersebut.
- Jika diperbarui, hanya kolom yang mempunyai nilai baru dan valid yang diperbarui.
- Kolom lain tetap menggunakan data lama.

### 16.6 Penanganan baris tidak valid

- Baris tidak valid dilewati otomatis.
- Sistem menampilkan alasan kesalahan.
- Admin dapat mengunduh laporan error.
- Admin dapat memperbaiki file dan mengunggah ulang baris yang bermasalah tanpa mengulang seluruh proses impor.

### 16.7 Ringkasan hasil impor

Setelah proses selesai, tampilkan:

- Jumlah data berhasil diimpor.
- Jumlah data diperbarui.
- Jumlah data dilewati.
- Jumlah data gagal.
- Detail tiap baris.
- Status impor tiap baris.
- Alasan kegagalan untuk baris yang gagal.

---

## 17. Struktur Katalog Gabungan dan Data Platform

### 17.1 Konsep data gabungan

Bite N Byte memiliki satu katalog gabungan. Profil restoran dan identitas produk/menu tidak perlu dibuat sebagai produk terpisah hanya karena menu tersedia di dua platform.

Secara konseptual:

- **Data produk bersama:** identitas produk, nama, deskripsi/informasi produk, kategori, dan daftar varian.
- **Data per platform:** harga dan ketersediaan di GoFood serta GrabFood.

### 17.2 Pencocokan menu GoFood dan GrabFood

- Sistem memberikan saran pencocokan berdasarkan nama dan informasi produk.
- Admin mengonfirmasi saran yang sesuai.
- Admin dapat melakukan pencocokan manual jika saran sistem tidak sesuai.
- Jika sistem tidak menemukan pasangan, menu tetap masuk sebagai produk tersendiri.
- Admin dapat menghubungkan produk tersebut dengan produk lain di kemudian hari.

### 17.3 Varian

- Daftar varian adalah daftar gabungan pada tingkat produk.
- Ketersediaan setiap varian tetap diatur per platform.
- Satu varian dapat tersedia di GoFood tetapi tidak tersedia di GrabFood, atau sebaliknya.

### 17.4 Harga per platform

Harga GoFood dan GrabFood dikelola terpisah. Sistem dapat mengambil harga otomatis jika sumber data/akses memungkinkan, dan Admin dapat memperbarui harga secara manual.

---

## 18. Pembaruan Harga dan Ketersediaan

### 18.1 Pembaruan harga otomatis dan manual

- Sistem mencoba memperbarui harga setiap **3 jam**.
- Admin dapat memicu pembaruan kapan saja melalui tombol **Perbarui Harga**.
- Jika akses data otomatis tersedia dan berhasil, sistem menggunakan harga terbaru yang diperoleh.
- Jika data otomatis tidak tersedia atau tidak sesuai, Admin dapat memasukkan harga secara manual.

### 18.2 Ketika pembaruan harga gagal

- Harga terakhir yang berhasil diperoleh tetap ditampilkan.
- Waktu pembaruan terakhir tetap ditampilkan.
- Jika harga tidak berhasil diperbarui selama **lebih dari 24 jam**, sistem memberikan peringatan kepada Admin.

Peringatan muncul melalui:

- Indikator pada Dashboard Admin.
- Notifikasi webapp Bite N Byte.

### 18.3 Penanganan oleh Admin

Admin dapat:

1. Mencoba mengambil harga terbaru kembali melalui tombol pembaruan.
2. Memasukkan harga secara manual untuk platform terkait.

Setelah Admin berhasil memperbarui harga secara manual:

- Peringatan kegagalan otomatis dihapus.
- Waktu pembaruan terakhir diperbarui berdasarkan waktu input manual.
- Harga terbaru ditampilkan kepada pengguna.

Admin hanya perlu melihat harga terbaru dan waktu pembaruan terakhir. Riwayat perubahan harga tidak menjadi kebutuhan tampilan saat ini.

### 18.4 Ketersediaan menu

- Sistem memperbarui status ketersediaan secara otomatis jika data tersedia.
- Admin tetap dapat mengubah ketersediaan secara manual untuk masing-masing platform.
- Jika menu tidak tersedia di kedua platform, menu disembunyikan dari Bite N Byte.
- Jika menu hanya tersedia di satu platform, menu tetap ditampilkan dengan informasi platform yang tersedia.
- Jika menu kembali tersedia di salah satu atau kedua platform, sistem otomatis menampilkannya kembali.

**Belum diputuskan:** prioritas antara perubahan ketersediaan manual oleh Admin dan data ketersediaan otomatis yang datang kemudian. Aturan ini perlu ditentukan agar pembaruan otomatis tidak tanpa sengaja menimpa keputusan Admin.

---

## 19. Ringkasan Notifikasi

| Peristiwa | Penerima | Kanal |
|---|---|---|
| Pengajuan UMKM baru masuk | Admin | Webapp dan email |
| Status pengajuan UMKM berubah karena tindakan Admin | User/UMKM | Notifikasi webapp saja |
| Batas pembayaran promosi habis dan status menjadi Kedaluwarsa | User/UMKM | Tidak ada notifikasi khusus; status diperbarui di riwayat |
| Harga gagal diperbarui lebih dari 24 jam | Admin | Indikator dashboard dan notifikasi webapp |

---

## 20. Aturan Mempertahankan State Saat Navigasi

Aturan ini penting untuk implementasi agar pengguna tidak kehilangan konteks saat membuka halaman detail atau berpindah ke platform eksternal.

| Navigasi | State yang harus dipertahankan ketika kembali |
|---|---|
| Search Results → Restaurant Detail → kembali | Kata kunci, filter, pengurutan, posisi scroll |
| Restaurant Detail → Product Detail → kembali | Kata kunci menu, filter platform, kategori, posisi scroll |
| Price Comparison → GoFood/GrabFood → kembali | Produk, kombinasi varian, alamat, hasil perbandingan sebelumnya |

---

## 21. Hal yang Belum Diputuskan / Perlu Validasi

Bagian ini sengaja dipisahkan dari kebutuhan yang sudah disepakati. Jangan menganggap item di bawah sebagai keputusan final sebelum dikonfirmasi bersama.

### 21.1 Keputusan produk yang masih terbuka

1. **Prioritas ketersediaan manual vs otomatis:** jika Admin sudah mengatur ketersediaan secara manual, apakah data otomatis boleh menimpa nilai tersebut?
2. **Lupa password:** apakah tersedia fitur reset melalui email, dan bagaimana alurnya?
3. **Status promosi sebelum tanggal mulai:** setelah pembayaran berhasil tetapi tanggal mulai belum tiba, nama status apa yang ditampilkan (misalnya Terjadwal)?
4. **Pembatalan saat Ditunda:** apakah pengguna tetap boleh membatalkan promosi ketika status Ditunda karena belum disetujui?
5. **Alamat utama pengganti:** jika alamat utama dihapus dan ada beberapa alamat lain, bagaimana sistem memilih alamat pengganti?
6. **Detail pencarian dan filter:** daftar filter, metode pengurutan, dan aturan pencarian yang tersedia belum dirinci.
7. **Detail rekomendasi:** bobot kategori, jarak, popularitas, dan rating belum ditentukan.
8. **Detail perhitungan biaya:** komponen biaya yang membentuk estimasi total (harga menu, ongkir, biaya layanan, biaya lain) dan sumber datanya belum dirinci.
9. **Detail registrasi:** field wajib, aturan password, dan perilaku akun Google yang belum diverifikasi email belum ditentukan.
10. **Role Admin:** cara pemberian role Admin dan proses pembuatan akun Admin belum dijelaskan.
11. **Aturan pencocokan produk:** threshold kecocokan, atribut pembanding, dan proses penanganan hasil pencocokan yang ambigu belum dirinci.
12. **Aturan deteksi duplikat selain restoran:** pencocokan nama dan alamat sudah disebut untuk restoran; aturan deduplikasi menu, kategori, dan varian belum dirinci.
13. **Format template impor:** struktur kolom, template per entitas, dan validasi spesifik belum ditentukan.

### 21.2 Validasi teknis yang wajib dilakukan

1. **Akses data GoFood dan GrabFood:** kemampuan mengambil harga dan ketersediaan otomatis setiap tiga jam perlu divalidasi secara teknis dan dari sisi ketentuan penggunaan masing-masing platform. Jangan menganggap API resmi atau akses otomatis tersedia sebelum diverifikasi.
2. **Integrasi payment gateway:** Midtrans telah dipilih sebagai provider dengan Midtrans Snap sebagai pendekatan checkout awal. Merchant onboarding, aktivasi metode pembayaran, transaksi Sandbox, callback/webhook, dan verifikasi status pembayaran masih perlu diimplementasikan dan diuji.
3. **Refund otomatis:** Midtrans menyediakan refund untuk metode pembayaran tertentu dengan ketentuan yang berbeda. Kelayakan refund setiap channel, batas waktu pengajuan, penanganan kegagalan, dan alternatif refund manual harus dikonfirmasi sebelum menjanjikan refund otomatis untuk seluruh metode pembayaran.
4. **Penjadwalan promosi:** sistem harus mampu mengaktifkan promosi pada tanggal mulai, mengakhiri promosi pada tanggal akhir, dan menghentikan penayangan ketika periode berakhir.
5. **Scheduler pembaruan harga:** pastikan pekerjaan terjadwal setiap tiga jam tidak menimbulkan pembaruan ganda dan mencatat waktu pembaruan secara konsisten.
6. **Lokasi dan estimasi biaya:** sumber koordinat, izin lokasi, geocoding, serta cara menghitung biaya berdasarkan alamat perlu didefinisikan.
7. **Email Admin:** provider email, alamat penerima, dan mekanisme retry ketika email gagal belum ditentukan.

---

## 22. Prinsip Implementasi agar Tidak Berbeda Asumsi

Gunakan prinsip berikut saat menerjemahkan README menjadi desain dan kode:

1. **Jangan memberi hak CRUD kepada UMKM.** Pengajuan klaim yang disetujui hanya memberi label Terverifikasi, bukan akses mengubah data.
2. **Semua data utama tetap dikendalikan Admin.** Ini mencakup profil bisnis, menu, kategori, varian, harga, dan informasi lain yang ditampilkan.
3. **Jangan membuat katalog terpisah untuk masing-masing platform.** Gunakan satu identitas produk Bite N Byte dengan data harga/ketersediaan per platform.
4. **Jangan mengasumsikan data otomatis selalu tersedia.** Pengambilan data platform eksternal harus dianggap bergantung pada akses yang sudah divalidasi.
5. **Jangan menghapus item Favorit yang tidak tersedia.** Item tetap ditampilkan, diberi keterangan, dan tidak bisa dibuka.
6. **Jangan menghapus riwayat pengajuan UMKM.** Status, detail, dan riwayat pengajuan tetap dapat dilihat pengguna.
7. **Jangan mengubah state halaman tanpa alasan.** Terapkan aturan mempertahankan state yang tercantum di Bagian 20.
8. **Pisahkan keputusan final dan keputusan terbuka.** Jika ada kebutuhan baru, tandai sebagai usulan sampai disetujui tim.
9. **Catat status dan waktu perubahan yang relevan.** Terutama untuk pengajuan, pembayaran, promosi, serta pembaruan harga.
10. **Jangan memperluas cakupan tanpa kesepakatan.** Contohnya, pengelolaan akun User oleh Admin tidak termasuk cakupan saat ini.

---

## 23. Checklist Kesepahaman Tim

Gunakan checklist ini saat review user flow, desain, atau implementasi.

- [ ] Explore menjadi homepage dan bottom navigation hanya Explore serta Profile.
- [ ] Guest dapat menjelajahi Explore, tetapi Profile dan Favorit memerlukan login.
- [ ] Search Results memakai infinite scroll dan mempertahankan state saat kembali.
- [ ] Restaurant Detail memiliki pencarian menu, kategori, serta filter GoFood/GrabFood.
- [ ] Product Detail mewajibkan pemilihan satu opsi dari tiap kelompok varian.
- [ ] Price Comparison mengurutkan GoFood sebelum GrabFood dan memberi label Harga Termurah.
- [ ] Kembali dari aplikasi eksternal mempertahankan data perbandingan sebelumnya.
- [ ] Alamat utama dikelola pengguna melalui Profile.
- [ ] Favorit memiliki tab Restoran dan Menu.
- [ ] Riwayat perbandingan hanya menyimpan nama produk dan restoran untuk tampilan riwayat.
- [ ] Fitur UMKM hanya diakses dari Profile.
- [ ] Klaim bisnis tidak memberikan hak CRUD kepada UMKM.
- [ ] Koreksi data dan promosi harus melalui persetujuan Admin.
- [ ] Pengajuan revisi berubah menjadi Ditunda dan kembali Menunggu Persetujuan setelah dikirim ulang.
- [ ] Promosi menggunakan paket, payment gateway, batas pembayaran tujuh hari, dan refund otomatis pada kondisi yang disepakati.
- [ ] Admin menerima pengajuan baru melalui webapp dan email.
- [ ] User menerima perubahan status pengajuan melalui webapp saja.
- [ ] Admin dapat mengelola data secara individual maupun massal.
- [ ] Impor menyediakan preview, validasi, penanganan duplikat, laporan error, dan ringkasan hasil.
- [ ] Katalog menggunakan satu identitas produk dengan harga/ketersediaan per platform.
- [ ] Pembaruan harga otomatis dijadwalkan setiap tiga jam dan dapat dipicu manual.
- [ ] Kegagalan pembaruan harga lebih dari 24 jam memicu peringatan Admin.
- [ ] Menu disembunyikan jika tidak tersedia di kedua platform dan tampil kembali jika tersedia.
- [ ] Keputusan yang masih terbuka sudah ditinjau sebelum implementasi final.

---

## 24. Cara Memelihara Dokumen Ini

Dokumen ini adalah acuan yang dapat diperbarui.

Jika ada keputusan baru:

1. Bahas dan sepakati terlebih dahulu.
2. Perbarui bagian terkait pada README.
3. Pindahkan item dari **Hal yang Belum Diputuskan** ke bagian kebutuhan final setelah disepakati.
4. Perbarui user flow, flowchart, desain UI/UX, dan implementasi agar sesuai dengan keputusan baru.
5. Catat perubahan penting pada riwayat revisi di bawah.

### Riwayat revisi

| Versi | Perubahan |
|---|---|
| 0.1 | Penyusunan awal berdasarkan rangkuman diskusi user flow Bite N Byte: aplikasi pengguna, fitur UMKM, webapp Admin, pengelolaan katalog, impor data, pembaruan harga, dan daftar keputusan terbuka. |

---

**Catatan akhir:** README ini merangkum keputusan yang sudah muncul dalam diskusi, bukan bukti bahwa semua integrasi eksternal atau detail teknis sudah tersedia. Bagian *Hal yang Belum Diputuskan / Perlu Validasi* harus digunakan sebagai daftar klarifikasi sebelum kebutuhan teknis dianggap final.
