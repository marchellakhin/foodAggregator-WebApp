# Rencana Sprint Bite N Byte — Sprint 1 sampai 4

> **Versi revisi pembagian tim:** 1 Frontend Developer + 2 Backend Developers.
> **Acuan produk:** `README.md`.
> **Tujuan:** membagi pekerjaan secara jelas, menjaga ketiga programmer tetap produktif secara paralel, dan mengurangi ketergantungan yang membuat satu orang harus menunggu pekerjaan orang lain.

---

## 1. Struktur Tim dan Ownership

Pembagian yang digunakan adalah **satu programmer khusus frontend dan dua programmer khusus backend**. Frontend menangani seluruh antarmuka aplikasi pengguna dan webapp Admin. Dua backend dibagi berdasarkan domain: backend inti/katalog dan backend operasional UMKM/promosi.

| Anggota | Posisi | Ownership utama | Cakupan |
|---|---|---|---|
| **Programmer 1 (P1)** | **Frontend Developer** | Seluruh frontend Bite N Byte | Aplikasi pengguna (Guest/User) dan webapp Admin: halaman, navigasi, komponen, state, validasi UI, integrasi API, loading/error/empty state, serta frontend testing. |
| **Programmer 2 (P2)** | **Backend Developer 1 — Core & Catalog** | Backend inti dan katalog | Infrastruktur backend inti, autentikasi/otorisasi bersama, profil/alamat/favorit/riwayat, restoran/menu/kategori/varian, pencarian, CRUD katalog, impor massal, pencocokan platform, perbandingan harga, data harga/ketersediaan, dan scheduler pembaruan katalog. |
| **Programmer 3 (P3)** | **Backend Developer 2 — UMKM & Business Operations** | Backend workflow bisnis | Pengajuan klaim/koreksi/promosi, review Admin, status pengajuan, paket promosi, payment gateway, invoice/deadline/refund, siklus hidup promosi, notifikasi backend, dan statistik operasional. |

### 1.1 Batas tanggung jawab agar tidak tumpang tindih

**P1 — Frontend**
- Mengerjakan seluruh UI aplikasi pengguna dan webapp Admin.
- Tidak membuat aturan bisnis atau akses database langsung di frontend.
- Mengonsumsi API P2 dan P3 melalui kontrak yang disepakati.
- Boleh memakai mock API/fixture selama endpoint backend belum siap.
- Bertanggung jawab atas tampilan, navigasi, state halaman, validasi sisi UI, serta integrasi dan pengujian frontend.

**P2 — Backend Core & Catalog**
- Menjadi owner autentikasi/otorisasi bersama dan layanan data inti.
- Menjadi owner API katalog untuk aplikasi pengguna maupun webapp Admin.
- Menangani CRUD restoran/menu/kategori/varian dan backend impor massal.
- Menangani logika harga, ketersediaan, perbandingan, serta integrasi sumber data platform jika aksesnya tersedia dan layak.
- Menyediakan guard/utility role Admin yang dapat dipakai endpoint milik P3.

**P3 — Backend UMKM & Business Operations**
- Menjadi owner API pengajuan UMKM dan proses review Admin.
- Menangani paket promosi, transaksi pembayaran, deadline, refund, dan status promosi.
- Menangani pencatatan/pengiriman notifikasi dan API statistik operasional.
- Memakai autentikasi dan role guard bersama dari P2; tidak membuat sistem login/role kedua.
- Tidak membuat CRUD katalog restoran/menu karena itu berada di P2.

### 1.2 Pembagian domain backend secara eksplisit

| Domain | Owner | Bukan tanggung jawab |
|---|---|---|
| Auth, role, token/session, verifikasi email | P2 | P3 tidak membuat autentikasi terpisah. |
| User profile, alamat, favorit, riwayat | P2 | P1 hanya membuat UI dan integrasi API. |
| Restaurant, category, product/menu, variant | P2 | P3 tidak membuat tabel/endpoint katalog duplikat. |
| Harga, platform offer, ketersediaan, comparison | P2 | P3 hanya menerima event/notifikasi jika ada kegagalan update. |
| CRUD katalog dan import Excel/CSV | P2 | P1 membuat layar Admin; tidak membuat parser file di frontend. |
| Klaim, koreksi, pengajuan promosi, review/status | P3 | P2 tidak membuat workflow pengajuan UMKM. |
| Paket promosi, invoice, payment, refund, lifecycle promosi | P3 | P1 hanya membuat UI pembayaran/status/penayangan. |
| Notifikasi pengajuan dan notifikasi status | P3 | P1 menampilkan notifikasi pada antarmuka. |
| Statistik inti (user/restoran/menu) | P2 | P3 tidak menghitung ulang seluruh data inti di browser. |
| Statistik operasional (promosi aktif/pengajuan) | P3 | P1 hanya menampilkan hasil endpoint. |

### 1.3 Catatan keseimbangan pekerjaan

P1 memang menangani dua antarmuka, tetapi tidak mengerjakan service/backend. Pekerjaan UI dibagi bertahap: fondasi pada Sprint 1, halaman katalog pada Sprint 2, fitur personal/comparison dan pengajuan pada Sprint 3, lalu pembayaran/promosi/dashboard serta integrasi akhir pada Sprint 4.

P2 dan P3 tetap mempunyai pekerjaan backend yang berjalan pada setiap sprint. P2 fokus pada data dan layanan inti yang dipakai hampir seluruh fitur; P3 fokus pada workflow operasional yang mempunyai status dan proses pembayaran sendiri. Keduanya tidak perlu menunggu frontend selesai untuk mengembangkan dan menguji API.

Jika kapasitas P1 menjadi bottleneck, prioritas pertama adalah alur wajib pengguna dan Admin. Detail kosmetik, animasi, dan edge case non-esensial dikerjakan setelah alur utama berfungsi. P2/P3 membantu dengan kontrak API yang stabil, mock response, dokumentasi, dan test data agar P1 tidak harus menebak struktur respons.

---

## 2. Aturan Kerja Paralel dan Pengurangan Dependensi

### 2.1 Kontrak API sebelum implementasi

Pada awal setiap sprint, P1, P2, dan P3 menyepakati kebutuhan request/response yang akan dipakai sprint tersebut. Kontrak minimal berisi:

- Endpoint dan method.
- Field request dan response beserta tipe datanya.
- Format ID, tanggal/waktu, mata uang, pagination, dan status.
- Bentuk error dan validasi.
- Role yang boleh mengakses endpoint.
- Contoh JSON untuk kondisi berhasil, kosong, gagal, dan tidak memiliki akses.

P2 memelihara kontrak untuk auth, data inti, katalog, alamat, favorit, riwayat, dan comparison. P3 memelihara kontrak untuk UMKM, pengajuan, notifikasi, paket promosi, pembayaran, refund, dan statistik operasional. P1 memberi daftar kebutuhan data setiap layar dan menyesuaikan UI berdasarkan kontrak tersebut.

### 2.2 Mock-first untuk frontend

P1 tidak perlu menunggu endpoint selesai. Setiap halaman menggunakan service/adapter yang memiliki bentuk data sama dengan API final. Contoh:

- Explore memakai mock daftar restoran dan kategori.
- Restaurant Detail memakai mock menu dengan variant group dan platform offer.
- Price Comparison memakai mock hasil harga per platform.
- Form UMKM memakai mock status pengajuan dan catatan Admin.
- Dashboard Admin memakai mock statistik, daftar pengajuan, dan notifikasi.

Ketika endpoint asli siap, P1 cukup mengganti implementasi service dari mock menjadi API tanpa membangun ulang seluruh komponen.

### 2.3 Backend tidak menunggu UI

- P2 mengembangkan endpoint menggunakan seed data dan API test, meskipun layar frontend belum selesai.
- P3 mengembangkan state machine/status workflow, payment sandbox, dan notification service dengan test request, meskipun form belum dibuat P1.
- P2/P3 menyediakan contoh response lebih awal, bukan menunggu UI meminta satu per satu.
- P1 dapat memvalidasi kontrak melalui mock response dan memberi feedback jika field yang dibutuhkan layar belum tersedia.

### 2.4 Integrasi setiap sprint

- **Awal sprint:** definisikan kontrak, acceptance criteria, dan task yang saling bergantung.
- **Awal–tengah sprint:** P1 mengerjakan UI dengan mock; P2/P3 membangun API dan automated tests.
- **Tengah sprint:** integrasikan endpoint yang sudah siap per fitur, bukan menunggu semua endpoint.
- **Akhir sprint:** jalankan skenario end-to-end dan regression test.
- **Demo:** tunjukkan alur yang benar-benar berjalan. Mock harus diberi label sebagai data development dan tidak boleh dianggap data produksi.

### 2.5 Aturan Git dan perubahan

- Gunakan branch per fitur, misalnya `feat/explore-search-ui`, `feat/catalog-api`, `feat/umkm-submission-api`.
- P1 menjadi owner file/komponen frontend; P2 dan P3 tidak mengubah UI secara langsung kecuali ada kesepakatan.
- P2 menjadi owner modul backend inti; P3 menjadi owner modul backend operasional.
- P2 menyediakan konvensi migration dan struktur backend bersama. P3 membuat migration di domain operasionalnya sesuai konvensi tersebut.
- Perubahan kontrak harus disertai contoh JSON terbaru dan pemberitahuan kepada pihak yang menggunakan API.
- PR harus berisi tujuan, ringkasan, cara testing, dan catatan perubahan kontrak/schema.

---

## 3. Peta Target Empat Sprint

| Sprint | Fokus | Hasil utama yang harus dapat didemokan |
|---|---|---|
| **Sprint 1** | Fondasi frontend, backend, database, auth, kontrak API | Aplikasi pengguna dan webapp Admin dapat dijalankan; backend P2/P3 tersedia; login/role dasar dan model data inti disiapkan. |
| **Sprint 2** | Explore, pencarian, katalog, CRUD, impor massal | Guest dapat menemukan restoran/menu; Admin dapat mengelola katalog dan mengimpor data melalui preview/validasi. |
| **Sprint 3** | Price Comparison, fitur personal, dan pengajuan UMKM | Pengguna dapat membandingkan harga dan memakai Profile; pengajuan klaim/koreksi/promosi bisa dibuat dan ditinjau Admin. |
| **Sprint 4** | Pembayaran promosi, automasi harga/ketersediaan, dashboard, integrasi akhir | Alur pembayaran dan promosi selesai; pembaruan data berjalan sesuai kemampuan sumber; seluruh alur utama diuji end-to-end. |

---

# 4. Sprint 1 — Fondasi Sistem dan Kontrak Bersama

## Sprint Goal

Menyiapkan fondasi agar satu frontend developer dan dua backend developer dapat bekerja secara paralel. Pada akhir sprint, aplikasi pengguna dan webapp Admin sudah mempunyai kerangka, backend inti dan backend operasional dapat dijalankan, model data awal tersedia, serta kontrak API dipublikasikan.

## P1 — Frontend Developer

### A. Fondasi aplikasi pengguna
1. Membuat struktur proyek frontend aplikasi pengguna.
2. Menyiapkan routing/navigasi, struktur halaman, folder komponen, asset, service/API, dan state management sesuai stack yang dipilih.
3. Menyiapkan konfigurasi environment untuk development.
4. Membuat komponen dasar yang dipakai bersama: button, input, card, modal, status label, loading, empty state, error state, dan konfirmasi.
5. Membuat tema dasar dan aturan konsistensi tampilan.

### B. Fondasi webapp Admin
1. Membuat kerangka webapp Admin dalam proyek atau aplikasi sesuai arsitektur tim.
2. Menyiapkan routing, layout, sidebar/navigation, header, dan area konten.
3. Membuat komponen dasar webapp: table, pagination, form field, modal, filter, upload field, status badge, dan toast/alert.
4. Menyiapkan halaman placeholder Dashboard, Data Restoran/Menu, Pengajuan UMKM, Paket Promosi, dan Notifikasi.

### C. Navigasi dan autentikasi frontend
1. Membuat UI Login dan Register dengan email/password.
2. Menyediakan tombol Google Sign-In.
3. Menyiapkan tampilan status verifikasi email untuk pendaftaran email/password.
4. Guest yang membuka aplikasi masuk ke Explore.
5. Guest yang membuka Profile diarahkan ke Login/Register.
6. Menyiapkan pengarah halaman berdasarkan role User atau Admin setelah identitas diverifikasi backend.
7. Menyiapkan unauthorized/access-denied state.

### D. Mock dan dokumentasi frontend
1. Membuat mock service untuk auth, kategori, restoran, menu, varian, dan statistik Admin.
2. Mengikuti contoh JSON dari P2/P3.
3. Menyiapkan daftar route dan kebutuhan data per layar.
4. Mencatat komponen yang akan dipakai ulang agar tidak membuat pola UI berbeda pada setiap fitur.

### Output P1
- Kerangka aplikasi pengguna.
- Kerangka webapp Admin.
- Komponen UI dasar.
- UI Login/Register dan role-aware navigation.
- Mock service dan daftar route/kontrak kebutuhan data.

### Acceptance Criteria P1
- Kedua frontend dapat dijalankan di environment development.
- Guest dapat membuka Explore dan diarahkan ke Login/Register saat membuka Profile.
- Login/Register mempunyai validasi input dan state loading/error.
- Route Admin memiliki tampilan akses ditolak untuk role selain Admin.
- Halaman inti sudah memiliki route/placeholder tanpa perlu membangun ulang struktur navigasi pada Sprint 2.

## P2 — Backend Developer 1: Core, Auth, dan Katalog Dasar

### A. Fondasi backend inti
1. Membuat struktur proyek/backend module core.
2. Menyiapkan koneksi database, migration, seed, dan health-check endpoint.
3. Membuat standar response sukses, error, validasi, logging, dan konfigurasi environment.
4. Menyiapkan dokumentasi menjalankan backend dan reset/seed database.

### B. Model data inti
Mendefinisikan model awal:
- User dan role.
- Restaurant.
- Category.
- Product/Menu.
- Variant Group.
- Variant Option.
- Platform Offer untuk hubungan produk dengan GoFood/GrabFood.
- Data harga, ketersediaan, dan timestamp pembaruan.

Definisi field final disepakati bersama dan dicatat di schema/ERD.

### C. Autentikasi dan otorisasi bersama
1. Menyiapkan email/password dan Google Sign-In sesuai provider yang dipilih.
2. Menyiapkan verifikasi email untuk registrasi email/password.
3. Menyiapkan validasi token/session pada backend.
4. Menyiapkan role User dan Admin.
5. Menyediakan middleware/guard `requireAdmin` atau padanannya agar bisa dipakai endpoint P3.
6. Memastikan role Admin tidak dapat dibuat sendiri melalui request publik dari client.
7. Mencatat keputusan reset password sebagai hal yang masih perlu dikonfirmasi bila belum ditentukan.

### D. Kontrak API inti
1. Menyediakan contoh response user/auth.
2. Menyediakan contoh response daftar/detail restoran dan menu.
3. Menetapkan format pagination dan error.
4. Menjelaskan cara frontend mengirim token dan cara backend memeriksa role.

### Output P2
- Backend inti berjalan.
- Database dan migration awal tersedia.
- Auth dan role guard dasar tersedia.
- Model data katalog awal dan dokumentasi kontrak API tersedia.

### Acceptance Criteria P2
- Health check backend berhasil.
- Database dapat diinisialisasi dari migration dan seed.
- Email/password dan Google Sign-In memiliki alur integrasi development.
- Verifikasi email untuk email/password dapat diuji.
- Endpoint terlindungi menolak request tanpa token/role yang sesuai.
- P3 dapat menggunakan role guard yang sama tanpa membuat autentikasi baru.

## P3 — Backend Developer 2: UMKM, Workflow, dan Operasional Dasar

### A. Menyiapkan domain backend operasional
1. Membuat struktur module/service untuk submission, promotion, payment, dan notification.
2. Mengikuti standar response, error, logging, environment, dan migration dari P2.
3. Memisahkan model operasional dari model katalog agar tidak terjadi duplikasi ownership.

### B. Definisi model dan status workflow
Menyiapkan rancangan data untuk:
- UMKM Submission.
- Claim Submission.
- Correction Submission dan item koreksi.
- Promotion Submission.
- Promotion Package.
- Promotion.
- Payment/Invoice.
- Notification.
- Catatan keputusan/revisi Admin.

Menyiapkan daftar status dan transisi berdasarkan README. Jangan menambah status bisnis baru tanpa menyepakati istilah dan maknanya.

### C. Fondasi notifikasi dan file attachment
1. Menyediakan interface/service notifikasi yang dapat dipanggil domain lain.
2. Menentukan event minimal untuk pengajuan baru, perubahan status, peringatan harga, dan status promosi.
3. Menentukan penyimpanan file dokumen klaim/bukti koreksi dengan akses terbatas.
4. Menyusun format payload notifikasi untuk frontend.

### D. Uji kelayakan payment gateway
1. Membandingkan provider yang sesuai dengan kebutuhan transaksi dan refund.
2. Memastikan ada sandbox dan webhook/callback.
3. Mendokumentasikan alur pembayaran, verifikasi, deadline, dan refund.
4. Belum mengunci integrasi produksi sampai provider disetujui tim.

### Output P3
- Struktur backend domain UMKM/promosi/payment/notification.
- Rancangan model dan state transition.
- Kontrak awal pengajuan dan notifikasi.
- Rancangan penyimpanan file yang aman.
- Hasil uji kelayakan payment gateway.

### Acceptance Criteria P3
- P3 dapat menjalankan backend operasional atau module-nya dengan environment development.
- Model/status inti terdokumentasi dan tidak bertentangan dengan README.
- P3 dapat memakai auth/role guard dari P2.
- Bentuk payload notifikasi dan attachment disepakati.
- Provider payment gateway memiliki opsi sandbox yang dapat diuji atau keterbatasannya tercatat.

## Integrasi Sprint 1

1. P1 menguji UI Login/Register menggunakan mock response P2.
2. P2 menguji endpoint auth, role, dan seed data menggunakan request test.
3. P3 menguji role guard P2 pada satu endpoint operasional contoh.
4. P1 dan P3 menyepakati bentuk data pengajuan/notifikasi menggunakan mock; backend tidak perlu menunggu halaman selesai.
5. Ketiga programmer menyepakati kontrak inti untuk Sprint 2 sebelum sprint berakhir.

**Sprint 1 selesai jika:** dua frontend shell dapat dijalankan, backend core dan operasional siap dikembangkan, kontrak API dipublikasikan, dan auth/role dasar dapat diuji.

---

# 5. Sprint 2 — Explore, Katalog, CRUD, dan Impor Massal

## Sprint Goal

Membuat pengalaman penemuan restoran/menu dapat digunakan dan membuat Admin dapat mengelola data katalog. Backend operasional P3 berjalan paralel menyiapkan endpoint pengajuan UMKM awal agar tidak menumpuk pada Sprint 4.

## P1 — Frontend: Explore, Search, Detail, dan Admin Katalog

### A. Explore/Homepage
1. Membuat search bar.
2. Menampilkan kategori makanan.
3. Menampilkan rekomendasi restoran.
4. Menampilkan area promosi menggunakan data endpoint atau mock yang mengikuti kontrak.
5. Menangani loading, empty state, error state, dan refresh bila dibutuhkan.

### B. Search Results
1. Membuat halaman hasil pencarian restoran/menu sesuai hasil dari API.
2. Mendukung infinite scroll/pagination.
3. Menyediakan filter dan pengurutan sesuai keputusan produk yang sudah ditentukan.
4. Mempertahankan keyword, filter, sorting, dan posisi scroll ketika kembali dari Restaurant Detail.
5. Mencegah request pagination ganda ketika pengguna menggulir cepat.

### C. Restaurant Detail
1. Menampilkan profil restoran.
2. Menampilkan katalog menu berdasarkan kategori.
3. Membuat search bar yang langsung memfilter menu pada halaman tersebut.
4. Membuat filter platform dengan default semua platform serta opsi GoFood/GrabFood.
5. Mempertahankan keyword, filter platform, kategori, dan posisi scroll ketika kembali dari Product Detail.

### D. Product Detail
1. Menampilkan detail menu dan kelompok varian.
2. Mewajibkan satu pilihan pada setiap kelompok varian yang tersedia.
3. Mengirim pilihan varian ke alur Price Comparison pada Sprint 3.
4. Tidak menyembunyikan pilihan hanya karena tidak tersedia di salah satu platform; ketersediaan ditentukan response backend.

### E. Webapp Admin — CRUD katalog
1. Membuat daftar restoran dengan pencarian/filter/pagination.
2. Membuat form tambah/edit restoran.
3. Membuat daftar menu dengan filter restoran/kategori.
4. Membuat form tambah/edit menu.
5. Membuat pengelolaan kategori dan kelompok/opsi varian.
6. Membuat konfirmasi hapus dan validasi form.

### F. Webapp Admin — Import UI
1. Membuat download template.
2. Membuat upload `.xlsx` dan `.csv`.
3. Membuat layar preview.
4. Menampilkan baris valid, tidak valid, dan kandidat duplikat.
5. Membuat pilihan update/skip untuk kandidat duplikat.
6. Membuat opsi impor data valid saja atau batalkan seluruh proses.
7. Membuat tampilan hasil impor dan unduh laporan error.

### Output P1
- Explore dan Search Results.
- Restaurant Detail dan Product Detail.
- Admin UI untuk CRUD katalog.
- Wizard UI untuk impor massal.

### Acceptance Criteria P1
- Guest dapat mencari restoran/menu dan membuka detail.
- Infinite scroll berjalan tanpa hasil duplikat karena request berulang.
- Kembali dari halaman detail mempertahankan state sesuai keputusan README.
- Search di Restaurant Detail memfilter katalog tanpa pindah halaman.
- Admin dapat memakai layar CRUD dan wizard impor dengan mock/endpoint sesuai kontrak.

## P2 — Backend: API Katalog, CRUD, Search, dan Import

### A. API publik katalog
1. API daftar restoran dengan keyword, kategori, filter, sorting, dan pagination.
2. API detail restoran.
3. API daftar kategori.
4. API daftar menu per restoran.
5. API detail produk/menu yang mencakup variant group, variant option, dan data platform.
6. Validasi query dan konsistensi format response.

### B. CRUD Admin untuk katalog
1. CRUD restoran.
2. CRUD kategori.
3. CRUD menu/produk.
4. CRUD variant group dan variant option.
5. Validasi relasi restoran/kategori/varian.
6. Proteksi seluruh operasi mutasi dengan role Admin.

### C. Import massal backend
1. Mendukung `.xlsx` dan `.csv`.
2. Menyediakan template dan definisi kolom wajib/opsional.
3. Memvalidasi ekstensi, ukuran/tipe file, kolom, tipe nilai, harga, dan referensi data.
4. Menghasilkan preview dan hasil validasi per baris.
5. Mendeteksi kandidat duplikat restoran berdasarkan nama dan alamat, termasuk variasi penulisan sebagai saran pencocokan.
6. Menyediakan pilihan update atau skip untuk kandidat duplikat.
7. Pada update, hanya kolom bernilai baru dan valid yang diperbarui; kolom lain mempertahankan data lama.
8. Menyediakan opsi commit hanya baris valid atau membatalkan seluruh proses.
9. Menyediakan laporan error yang dapat diunduh.
10. Memungkinkan pengunggahan ulang baris bermasalah tanpa mengulang baris yang sudah berhasil.

### D. Testing dan seed
1. Menyediakan seed restoran/menu/kategori/varian/platform untuk frontend.
2. Unit test untuk parsing file, validasi, duplikat, update parsial, skip, dan cancel.
3. Integration test untuk pagination dan endpoint mutasi Admin.

### Output P2
- API katalog publik.
- API CRUD katalog.
- API preview/commit import.
- Template dan laporan error.
- Dokumentasi endpoint dan seed data.

### Acceptance Criteria P2
- API memenuhi kontrak yang dibutuhkan P1.
- Mutasi katalog hanya dapat dilakukan Admin.
- File Excel/CSV valid menghasilkan preview.
- Duplikat tidak ditimpa tanpa pilihan Admin.
- Import valid-only dan cancel berjalan sesuai pilihan.
- Update parsial tidak menghapus nilai lama yang tidak disediakan di file.

## P3 — Backend: Fondasi Pengajuan UMKM dan Data Operasional

### A. API paket promosi untuk dibaca
1. Membuat model paket promosi.
2. Menyediakan endpoint daftar paket aktif untuk frontend pengguna.
3. Menyediakan endpoint detail paket.
4. Menyiapkan endpoint Admin untuk tambah/edit/nonaktifkan paket (CRUD lengkap dapat diselesaikan bertahap Sprint 3–4).
5. Menjaga snapshot harga paket untuk transaksi yang sudah dibuat agar perubahan harga paket tidak mengubah invoice lama.

### B. Model dan API pengajuan UMKM tahap awal
1. Membuat API untuk memilih/mencari bisnis terdaftar dengan memanfaatkan endpoint katalog P2.
2. Membuat struktur submission untuk klaim, koreksi, dan promosi.
3. Menyiapkan upload metadata/dokumen pendukung dengan pemeriksaan akses.
4. Membuat endpoint create/read pengajuan milik user.
5. Membuat endpoint daftar pengajuan Admin dengan tiga kategori/tab.
6. Menyiapkan pagination dan filter status.

### C. Fondasi status dan catatan
1. Menerapkan status Menunggu Persetujuan, Ditunda, Disetujui, Ditolak, dan Dibatalkan sesuai konteks.
2. Menyimpan catatan Admin untuk penolakan atau permintaan revisi.
3. Menyediakan endpoint detail pengajuan terbaru tanpa menampilkan riwayat revisi lama pada panel detail Admin.
4. Menyiapkan aturan pengiriman ulang: setelah diperbaiki/dikirim ulang status kembali Menunggu Persetujuan.

### D. Event dan notifikasi awal
1. Menyiapkan event pengajuan baru untuk notifikasi Admin.
2. Menyiapkan event perubahan status untuk notifikasi User di webapp.
3. Menentukan payload dan status delivery.
4. Menghubungkan service email Admin jika provider tersedia; jika belum, gunakan adapter/mock dan dokumentasikan.

### Output P3
- API paket promosi.
- API create/read pengajuan UMKM tahap awal.
- Model status dan catatan Admin.
- Kontrak event notifikasi.

### Acceptance Criteria P3
- User dapat membuat dan membaca pengajuan miliknya sendiri melalui API.
- User tidak dapat membaca pengajuan user lain.
- Admin dapat mengambil daftar pengajuan berdasarkan jenis dan status.
- Pengajuan baru menghasilkan event untuk notifikasi Admin.
- Paket promosi dapat ditampilkan di frontend melalui endpoint atau mock kontrak yang sama.

## Integrasi Sprint 2

- P1 mengintegrasikan Explore/Search/Restaurant/Product dengan API P2 secara bertahap.
- P1 mengintegrasikan halaman CRUD/import Admin setelah endpoint P2 siap; sebelum itu gunakan mock.
- P3 memastikan pencarian bisnis memakai ID/response restoran milik P2, bukan membuat tabel bisnis duplikat.
- P1 dapat mulai membuat halaman UMKM dengan mock status dan paket jika masih ada kapasitas; integrasi penuh dilakukan Sprint 3.

**Sprint 2 selesai jika:** alur menemukan restoran/menu dapat didemokan, Admin bisa CRUD katalog, dan impor massal memiliki preview/validasi yang berfungsi.

---

# 6. Sprint 3 — Price Comparison, Profile, dan Pengajuan UMKM

## Sprint Goal

Menyelesaikan alur perbandingan harga dan fitur personal pengguna, sekaligus mengaktifkan proses pengajuan UMKM sampai review Admin. Pembayaran promosi belum harus selesai di sprint ini, tetapi kontrak dan daftar paket sudah siap.

## P1 — Frontend: Comparison, Profile, UMKM, dan Review Admin

### A. Price Comparison
1. Membuat layar perbandingan dengan urutan GoFood terlebih dahulu, GrabFood kedua.
2. Menampilkan total estimasi biaya dan komponen biaya yang dikirim backend.
3. Menampilkan label Harga Termurah berdasarkan total biaya terendah.
4. Hanya menampilkan platform yang menyediakan kombinasi varian yang dipilih.
5. Menampilkan pesan jika kedua platform tidak menyediakan kombinasi tersebut.
6. Membuat tombol Buka GoFood dan Buka GrabFood pada masing-masing kartu.
7. Menampilkan konfirmasi sebelum meninggalkan Bite N Byte.
8. Membuka aplikasi platform jika terpasang atau versi web jika tidak terpasang.
9. Mempertahankan produk, varian, alamat, dan hasil perbandingan saat kembali.

### B. Profile, alamat, favorit, dan riwayat
1. Membuat tampilan informasi akun dan edit profil.
2. Membuat daftar/tambah/edit/hapus alamat.
3. Memungkinkan user menetapkan alamat utama melalui Profile.
4. Membuat pilihan apakah alamat baru dari Price Comparison menjadi alamat utama.
5. Memperbarui perbandingan saat alamat diganti.
6. Menangani penghapusan alamat utama dan kondisi tanpa alamat.
7. Membuat Favorit dengan tab Restoran dan Menu.
8. Membuat perilaku Guest: login/register lalu otomatis menyimpan intent favorit setelah login sukses.
9. Menampilkan item favorit yang tidak tersedia dengan status dan tanpa navigasi detail.
10. Membuat Riwayat Aktivitas: pencarian, restoran/menu yang dibuka, dan riwayat comparison yang hanya menampilkan nama produk serta restoran.

### C. Halaman pengantar UMKM dan form pengajuan
1. Membuat halaman pengantar UMKM yang hanya diakses dari Profile.
2. Menampilkan pilihan Klaim Profil Bisnis, Ajukan Koreksi Data, dan Ajukan Promosi Berbayar.
3. Menampilkan daftar riwayat pengajuan lengkap dengan jenis, detail, tanggal, dan status.
4. Form klaim: cari/pilih bisnis terdaftar, identitas pemohon, informasi bisnis, dokumen bukti, tautan media sosial/kontak resmi.
5. Form koreksi: pilih satu bisnis, tambah beberapa item koreksi, alasan, usulan perbaikan, dan bukti pendukung.
6. Form promosi tahap awal: pilih bisnis dan paket, isi materi serta periode promosi.
7. Menampilkan status, catatan Admin, dan action memperbaiki/mengirim ulang pengajuan yang ditolak/ditunda.
8. Menampilkan informasi bahwa bisnis Terverifikasi tidak dapat diklaim kembali.

### D. Webapp Admin — Review pengajuan
1. Membuat tiga tab terpisah: Klaim Profil Bisnis, Koreksi Data, Promosi Berbayar.
2. Menampilkan daftar dengan pencarian, filter status, tanggal, dan pagination.
3. Membuat panel detail pengajuan terbaru beserta data dan dokumen.
4. Membuat aksi Setujui, Tolak, dan Minta Revisi.
5. Menyediakan kolom catatan Admin.
6. Menampilkan indikator/notifikasi pengajuan baru dan perubahan status.

### Output P1
- Price Comparison dan state retention.
- Profile/alamat/Favorit/Riwayat.
- Halaman pengantar UMKM dan tiga form pengajuan.
- Webapp Admin untuk review pengajuan.

### Acceptance Criteria P1
- Perbandingan menampilkan urutan platform dan label harga termurah sesuai response API.
- State perbandingan dipertahankan saat kembali dari aplikasi eksternal.
- Alamat utama dan favorit dapat dikelola.
- Pengguna dapat mengirim ketiga jenis pengajuan dengan validasi form.
- Admin dapat membuka detail dan memilih keputusan dari UI.
- Status dan catatan Admin terlihat di sisi pengguna.

## P2 — Backend: Comparison, Profile, Harga, dan Data Platform

**Status implementasi Sprint 3 P2:** endpoint dan service sudah tersedia di
`app/api/**` dan `lib/server/sprint3/**`; migration manual yang dibutuhkan adalah
`supabase/migrations/008_sprint3_p2_features.sql`. Kontrak request/response ada
di `docs/SPRINT3_P2_API_CONTRACT.md`, dan langkah integrasi frontend ada di
`docs/INTEGRATION_GUIDE.md` bagian 3.9.

### A. API Profile dan aktivitas pengguna
1. API baca/edit profil.
2. API tambah/edit/hapus/list alamat.
3. API set alamat utama dan aturan ketika alamat utama dihapus.
4. API tambah/hapus/list Favorit dengan pemisahan restoran dan menu.
5. API Riwayat Aktivitas untuk pencarian, restoran/menu dibuka, dan comparison.
6. Membatasi data Profile/Alamat/Favorit/Riwayat hanya kepada pemilik akun.

### B. API Price Comparison
1. Menerima product ID, varian terpilih, dan alamat/lokasi perbandingan.
2. Mengambil platform offer yang cocok dengan kombinasi varian.
3. Mengembalikan hanya platform yang tersedia untuk kombinasi tersebut.
4. Mengembalikan pesan/hasil kosong jika kedua platform tidak tersedia.
5. Menghitung atau mengembalikan estimasi biaya berdasarkan rumus yang disetujui tim.
6. Menyediakan hasil yang dapat mempertahankan konteks comparison untuk layar saat pengguna kembali.
7. Menyediakan informasi timestamp harga terakhir untuk setiap platform.

### C. Mapping katalog lintas platform
1. Memastikan satu produk Bite N Byte dapat mempunyai offer dari GoFood dan GrabFood.
2. Menyediakan data platform item yang tetap terpisah dari katalog gabungan.
3. Menyediakan saran pencocokan berdasarkan nama dan informasi produk.
4. Menyediakan API Admin untuk mengonfirmasi saran atau menghubungkan produk secara manual.
5. Memungkinkan menu tanpa pasangan tampil sebagai produk tersendiri dan dihubungkan kemudian.
6. Menyimpan satu daftar varian gabungan tetapi availability per platform/varian.

### D. Pengelolaan harga/ketersediaan manual
1. Menyediakan API Admin untuk input/koreksi harga per platform.
2. Menyimpan harga terakhir yang berhasil diperoleh dan timestamp update.
3. Menyediakan API untuk perubahan ketersediaan per platform.
4. Menghindari penghapusan harga terakhir jika sumber otomatis gagal.
5. Menyediakan timestamp dan sumber perubahan yang dibutuhkan untuk debugging meskipun riwayat perubahan tidak ditampilkan pada UI.

### E. Evaluasi sumber data
1. Membuktikan apakah pengambilan harga/ketersediaan otomatis dapat dilakukan dari sumber yang tersedia dan sesuai ketentuan.
2. Membuat adapter/provider interface agar sumber data dapat diganti.
3. Jika akses otomatis belum tersedia, memastikan input manual Admin tetap berfungsi.

### Output P2
- API Profile/Address/Favorite/History.
- API Price Comparison.
- Mapping produk-platform dan varian.
- API pembaruan harga/ketersediaan manual.
- Laporan kelayakan provider data otomatis.

### Acceptance Criteria P2
- User hanya dapat mengakses data personal miliknya.
- Comparison menyaring platform sesuai varian dan availability.
- Harga terakhir tetap tersedia saat update eksternal gagal.
- Harga dan availability dapat dikelola manual per platform.
- Menu yang hanya tersedia di satu platform tetap muncul.

## P3 — Backend: Workflow Pengajuan, Review, dan Notifikasi

### A. API klaim profil bisnis
1. Menerima klaim hanya untuk bisnis yang sudah terdaftar.
2. Menyimpan identitas pemohon, informasi bisnis, bukti dokumen, dan tautan media sosial/kontak resmi.
3. Menolak pengajuan baru jika bisnis sudah berstatus Terverifikasi sesuai aturan produk.
4. Saat disetujui, memberi status verifikasi pada bisnis melalui mekanisme yang terkoordinasi dengan P2; tidak memberikan hak CRUD katalog kepada pemohon.

### B. API koreksi data
1. Menerima beberapa item koreksi dalam satu pengajuan untuk satu bisnis yang sama.
2. Menyimpan nilai/kolom yang ingin dikoreksi, usulan baru, alasan, dan bukti pendukung.
3. Menyediakan pilihan tindakan Admin setelah disetujui: menerapkan koreksi otomatis atau melakukan update manual.
4. Menjaga seluruh perubahan data katalog melalui service P2, bukan menulis langsung ke tabel katalog dengan cara berbeda.

### C. API review dan transisi status
1. Menyediakan daftar pengajuan per jenis.
2. Menyediakan detail pengajuan terbaru dan dokumen.
3. Mengizinkan Admin menyetujui, menolak, atau meminta revisi.
4. Menyimpan catatan/alasan keputusan.
5. Mengubah status menjadi Ditunda saat meminta revisi.
6. Mengubah kembali ke Menunggu Persetujuan ketika pengguna mengirim ulang.
7. Memastikan hanya pemilik pengajuan yang dapat memperbaiki dan mengirim ulang.

### D. API pengajuan promosi tahap awal
1. Menerima bisnis, paket, materi, dan periode promosi.
2. Memvalidasi paket aktif serta ketentuannya.
3. Mengizinkan pembatalan mandiri hanya sebelum disetujui.
4. Mewajibkan alasan pembatalan dan menyimpan status Dibatalkan.
5. Menyediakan endpoint daftar/riwayat promosi dan status untuk user.

### E. Notifikasi
1. Pengajuan baru mengirim notifikasi ke Admin melalui webapp dan email.
2. Perubahan status dari Admin mengirim notifikasi webapp kepada user, tanpa email.
3. Menyediakan API daftar/baca notifikasi untuk frontend.
4. Mencatat status delivery dan mencegah event duplikat menimbulkan notifikasi ganda.

### Output P3
- Workflow backend klaim/koreksi/promosi tahap pengajuan.
- API Admin review.
- Status/catatan dan proses revisi.
- Notifikasi Admin/User.
- API riwayat pengajuan.

### Acceptance Criteria P3
- Ketiga jenis pengajuan dapat dibuat dan dibaca oleh pemiliknya.
- Admin dapat menyetujui/menolak/meminta revisi.
- Pengajuan Ditunda dapat diperbaiki dan dikirim ulang.
- Klaim yang disetujui menandai bisnis Terverifikasi tetapi tidak memberikan akses CRUD.
- Notifikasi baru Admin dan perubahan status User mengikuti channel yang disepakati.

## Integrasi Sprint 3

1. P1 mengintegrasikan comparison UI dengan API P2.
2. P1 mengintegrasikan Profile/Alamat/Favorit/Riwayat dengan API P2.
3. P1 mengintegrasikan form UMKM dan panel Admin review dengan API P3.
4. P3 memakai ID bisnis dan endpoint katalog dari P2; tidak membuat duplikasi data restoran.
5. Untuk koreksi yang disetujui, P3 memanggil service resmi P2 untuk menerapkan perubahan katalog.
6. Ketiga programmer menguji skenario user mengajukan, Admin memproses, dan user menerima status/catatan.

**Sprint 3 selesai jika:** perbandingan harga dapat didemokan dengan data development/terkontrol, fitur personal utama berfungsi, dan alur pengajuan UMKM dapat dibuat serta diproses Admin.

---

# 7. Sprint 4 — Pembayaran, Promosi, Automasi, dan Stabilitas

## Sprint Goal

Menyelesaikan siklus promosi berbayar, pembaruan harga/ketersediaan otomatis sejauh sumber data memungkinkan, dashboard/notifikasi, dan integrasi penuh aplikasi pengguna dengan webapp Admin.

## P1 — Frontend: Pembayaran, Promosi, Dashboard, dan Finalisasi UI

### A. User — Promosi Berbayar
1. Menyelesaikan tampilan pilihan paket dan detail ketentuan.
2. Menampilkan ringkasan pengajuan yang sudah disetujui Admin.
3. Menampilkan instruksi dan batas waktu pembayaran.
4. Membuat aksi lanjut ke payment gateway/checkout sesuai integrasi provider.
5. Menampilkan status pembayaran yang diambil dari backend, bukan menganggap redirect berhasil sebagai bukti pembayaran.
6. Menangani status Menunggu Pembayaran, Kedaluwarsa, Dibatalkan, Ditolak, Ditunda, Aktif, dan Selesai.
7. Menampilkan status refund bila backend menyediakan informasi tersebut.
8. Menampilkan riwayat promosi dengan detail yang disimpan.

### B. Admin — Paket Promosi dan Dashboard
1. Membuat UI pengelolaan paket promosi: tambah, edit, dan nonaktifkan. Paket yang sudah direferensikan submission tidak dihapus permanen agar snapshot/riwayat tetap konsisten.
2. Mengelola harga, durasi, dan ketentuan paket.
3. Membuat layar review promosi dan penerbitan instruksi pembayaran jika belum selesai di Sprint 3.
4. Membuat dashboard statistik dengan data jumlah pengguna, restoran, menu, promosi aktif, dan jumlah pengajuan berdasarkan status.
5. Menggabungkan endpoint statistik P2 dan P3 sesuai kontrak.

### C. Explore — Penayangan Promosi
1. Menampilkan bagian khusus Promosi.
2. Menampilkan promosi pada rekomendasi restoran dengan label Promosi.
3. Menampilkan banner promosi.
4. Hanya menampilkan promosi yang pembayaran berhasil dan periode promosi aktif.
5. Menghilangkan promosi setelah periode berakhir.

### D. Notifikasi dan alert
1. Menampilkan notifikasi pengajuan/status untuk user.
2. Menampilkan notifikasi pengajuan baru untuk Admin.
3. Menampilkan indikator dan notifikasi webapp untuk peringatan harga gagal lebih dari 24 jam.
4. Menampilkan status kedaluwarsa di riwayat tanpa notifikasi khusus kepada UMKM.

### E. Integration dan regression frontend
1. Uji Guest → Explore → Search → Restaurant → Product → Comparison.
2. Uji login/register, email verification, dan role-based redirect.
3. Uji Profile, alamat, Favorit, dan Riwayat.
4. Uji semua form UMKM dan revisi.
5. Uji Admin CRUD/import/review/paket promosi.
6. Uji responsive layout, loading, empty, error, network failure, dan session expiry.

### Output P1
- UI pembayaran dan riwayat promosi.
- CRUD paket promosi pada webapp.
- Dashboard statistik.
- Penayangan promosi pada Explore.
- UI notifikasi/alert dan regression test lengkap.

### Acceptance Criteria P1
- User bisa melihat instruksi pembayaran dan status terbaru dari backend.
- Status pembayaran tidak ditentukan hanya oleh hasil redirect frontend.
- Admin dapat mengelola paket promosi melalui UI.
- Dashboard menampilkan statistik dari API.
- Promosi aktif tampil sesuai periode dan pembayaran.
- Notifikasi/alert tampil sesuai role dan channel.

## P2 — Backend: Scheduler Harga, Ketersediaan, dan Hardening Core

**Status implementasi Sprint 4 P2 (Tahap 1-7):** migration manual
`supabase/migrations/019_sprint4_p2_price_sync.sql`, service-role client,
provider simulation (`demo`/`manual`/`null`), job runner, scheduler berbasis
external cron, stale alert/event adapter, dashboard sync, override manual, dan
visibilitas availability sudah diimplementasikan. Kontrak ada di
`docs/SPRINT4_P2_API_CONTRACT.md`. Tidak ada scraping/provider eksternal; data
`demo` adalah simulasi dan tidak boleh disebut harga aktual. Endpoint cron
internal membutuhkan `CATALOG_SYNC_SECRET`, dan scheduler baru aktif setelah cron
deployment dikonfigurasi. Migration baru setelah migration P2 019 harus memakai nomor 020 atau lebih. Event `catalog.price_update_stale` diproduksi P2 dan dikonsumsi P3;
detail integrasi ada di `docs/NOTIFICATION_EVENT_INTEGRATION.md` bagian 16.

### A. Pembaruan harga otomatis setiap 3 jam
1. Membuat scheduler server-side dengan interval setiap 3 jam.
2. Menggunakan provider/adapter yang sudah lolos uji kelayakan dan sesuai ketentuan sumber data.
3. Menyimpan harga terakhir yang berhasil diperoleh dan waktu update.
4. Mencegah job ganda untuk platform/item/periode yang sama.
5. Menangani timeout/error tanpa menghapus harga terakhir yang valid.
6. Memberi hasil job yang dapat dibaca Admin/service monitoring.

### B. Pembaruan harga manual
1. Menyediakan endpoint/tindakan Admin untuk memicu pembaruan sekarang.
2. Menyediakan endpoint input harga manual per platform.
3. Memperbarui timestamp sesuai waktu input manual.
4. Mengirim event bahwa update berhasil agar peringatan terkait dapat ditutup.

### C. Peringatan jika data tidak diperbarui lebih dari 24 jam
1. Memeriksa umur timestamp pembaruan per platform.
2. Menghasilkan event ketika data belum berhasil diperbarui lebih dari 24 jam.
3. Mencegah event/alert duplikat tanpa kontrol.
4. Mengirim event melalui kontrak yang dikonsumsi P3 untuk notifikasi/dashboard Admin.
5. Menutup status alert setelah pembaruan manual/otomatis berhasil sesuai aturan.

### D. Ketersediaan menu dan varian
1. Memperbarui availability secara otomatis jika sumber data tersedia.
2. Menyediakan pembaruan manual Admin per platform/varian.
3. Menyembunyikan menu ketika tidak tersedia di kedua platform.
4. Menampilkan kembali menu ketika tersedia di salah satu platform.
5. Memastikan satu katalog gabungan tetap menyimpan status masing-masing platform secara terpisah.
6. Menangani konflik update otomatis dan override manual berdasarkan keputusan final tim. Selama keputusan belum ada, jangan menimpa override manual secara diam-diam.

### E. Hardening core dan import
1. Uji file besar dan validasi impor.
2. Uji duplikasi nama/alamat dan variasi penulisan.
3. Uji update parsial dan retry baris gagal.
4. Optimasi pencarian/pagination.
5. Periksa otorisasi seluruh endpoint mutasi katalog.
6. Uji isolasi data alamat/favorit/riwayat antar-user.
7. Review logging, error handling, secret, dan file attachment.

### Output P2
- Scheduler harga 3 jam jika provider tersedia.
- Endpoint pembaruan harga manual.
- Deteksi harga lebih dari 24 jam dan event alert.
- Pembaruan availability dan visibilitas menu.
- API katalog/import yang sudah di-hardening.

### Acceptance Criteria P2
- Scheduler tidak menghasilkan update ganda.
- Saat provider gagal, harga terakhir tetap tampil dengan timestamp.
- Alert baru diterbitkan setelah lebih dari 24 jam.
- Update manual yang berhasil memperbarui timestamp dan menutup alert terkait.
- Menu kembali tampil ketika tersedia pada minimal satu platform.
- Jika provider eksternal tidak tersedia/layak, fitur manual tetap berfungsi dan data development tidak disebut harga aktual.

## P3 — Backend: Payment Gateway, Refund, Promosi, Dashboard, dan Notifikasi Final

**Status implementasi P3 dari checkpoint source 16 Desember 2026:** CRUD paket, invoice, Midtrans webhook, expiry, payment reconciliation, promotion lifecycle, promotion feed, statistik operasional P3, dan antrean refund review sudah tersedia pada source. Retry refund otomatis oleh Admin untuk kasus Midtrans `refund` berstatus `failed` telah ditambahkan melalui `POST /api/admin/payments/refund-reviews/[invoiceId]/retry` dan migration `021_admin_refund_retry.sql`. Endpoint ini melakukan Get Status API + validasi invoice, memakai refund key yang sama, claim row-lock/lease 60 detik, serta menyimpan Admin peminta retry terakhir. `manual_required`/`manual_refund` tetap tidak dapat di-retry otomatis. Penerapan migration 021 di Supabase, integrasi deployment, dan pengujian Midtrans Sandbox end-to-end masih harus diverifikasi.

### A. CRUD paket promosi
1. Menambah, mengedit, dan menonaktifkan paket promosi. Paket yang sudah digunakan pengajuan tidak dihapus permanen; gunakan soft delete.
2. Mengelola harga, durasi, dan ketentuan.
3. Menyediakan endpoint paket untuk UI pengguna.
4. Menggunakan snapshot harga paket untuk transaksi yang sudah dibuat agar harga yang berubah tidak mengubah invoice lama.

### B. Persetujuan dan instruksi pembayaran
1. Setelah Admin menyetujui pengajuan promosi, membuat instruksi pembayaran.
2. Nominal mengikuti harga paket yang dipilih.
3. Menetapkan deadline 7 × 24 jam sejak instruksi diterbitkan.
4. Menyimpan invoice/reference ID dan status pembayaran.

### C. Payment gateway
1. Mengintegrasikan sandbox provider yang telah dipilih.
2. Membuat checkout/payment session dari server.
3. Memverifikasi signature/callback/webhook di server.
4. Menjadikan webhook idempotent agar callback berulang tidak menggandakan pembayaran/aktivasi.
5. Memperbarui status pembayaran hanya setelah verifikasi server berhasil.
6. Tidak menyimpan data kartu atau kredensial pembayaran sensitif di database Bite N Byte.

### D. Kedaluwarsa pembayaran
1. Membuat job server-side untuk memeriksa deadline.
2. Jika belum dibayar setelah 7 × 24 jam, ubah status menjadi Kedaluwarsa.
3. Tidak mengirim notifikasi khusus kepada User untuk expiry; status cukup terlihat di riwayat.
4. Menangani callback terlambat agar tidak mengaktifkan promosi yang sudah tidak valid.

### E. Aktivasi, penyelesaian, dan refund
1. Jika pembayaran berhasil dan tanggal mulai belum tiba, simpan status menunggu jadwal/terjadwal sesuai state model yang disepakati.
2. Mengaktifkan promosi otomatis pada tanggal mulai jika pembayaran berhasil.
3. Mengubah status menjadi Selesai setelah periode berakhir.
4. Menghentikan penayangan promosi di Explore setelah periode berakhir.
5. Jika pembayaran berhasil setelah tanggal mulai terlewati, batalkan pengajuan.
6. Memproses refund otomatis ke metode pembayaran semula.
7. Menyimpan reference ID, status, waktu, dan hasil refund.
8. Jika refund gagal, tandai sebagai perlu penanganan Admin; jangan mengklaim refund sukses sebelum dikonfirmasi provider.

### F. Dashboard dan notifikasi backend
1. Menyediakan statistik jumlah promosi aktif dan jumlah pengajuan menurut status.
2. Menyediakan statistik operasional untuk dashboard.
3. Menyediakan notifikasi webapp dan email Admin saat pengajuan baru.
4. Menyediakan notifikasi webapp User ketika status pengajuan berubah.
5. Menyediakan notifikasi webapp Admin untuk alert harga >24 jam dari event P2.
6. Memastikan data status tetap dapat dilihat pada halaman riwayat meskipun notifikasi gagal terkirim.

### Output P3
- CRUD paket promosi.
- Integrasi sandbox payment gateway.
- Invoice dan deadline 7 hari.
- Expiry, aktivasi terjadwal, selesai, dan refund.
- API statistik operasional.
- Service notifikasi final.

### Acceptance Criteria P3
- Nominal mengikuti snapshot harga paket.
- Deadline dihitung 7 × 24 jam di server.
- Pembayaran sukses hanya setelah verifikasi webhook/server.
- Webhook berulang tidak menggandakan transaksi.
- Promosi aktif hanya jika pembayaran berhasil dan periode berjalan.
- Pembayaran setelah tanggal mulai terlewati memicu pembatalan dan proses refund otomatis.
- Status refund menggambarkan hasil yang dikonfirmasi provider.
- Notifikasi Admin/User mengikuti channel yang disepakati.

## Integrasi Sprint 4

1. P1 mengintegrasikan layar pembayaran dan status ke API P3.
2. P1 mengintegrasikan dashboard dengan statistik P2 dan P3.
3. P2 mengirim event kegagalan update harga kepada service notifikasi P3 melalui kontrak `catalog.price_update_stale` di `docs/SPRINT4_P2_API_CONTRACT.md`.
4. P3 mengirim daftar promosi aktif melalui API yang digunakan Explore P1.
5. P1, P2, dan P3 menjalankan regression dan end-to-end test lintas semua domain.
6. Sumber data eksternal yang belum tersedia harus ditandai belum terintegrasi; fitur manual tetap dijalankan sebagai fallback.

**Sprint 4 selesai jika:** alur utama User, Admin, dan UMKM berjalan terintegrasi; pembayaran dan siklus promosi dapat diuji melalui sandbox; automasi data berjalan jika sumber tersedia; serta semua keterbatasan yang belum selesai terdokumentasi.

---

## 8. Matriks Dependensi dan Cara Menghindari Waktu Tunggu

| Kebutuhan | Owner backend | Frontend yang memakai | Strategi agar tidak menunggu |
|---|---|---|---|
| Auth, token, role | P2 | P1 | P2 memberikan kontrak dan token test pada Sprint 1; P1 memakai mock auth terlebih dahulu. |
| Katalog, search, detail | P2 | P1 | P2 menyediakan seed dan contoh JSON; P1 menyelesaikan UI dengan fixture. |
| CRUD dan import | P2 | P1 (Admin UI) | P1 membuat wizard berdasarkan kontrak preview/commit; P2 mengembangkan parser dan endpoint secara paralel. |
| Profile/alamat/favorit/riwayat | P2 | P1 | P2 mendefinisikan endpoint per fitur; P1 mengerjakan UI dan state retention dengan mock. |
| Price Comparison | P2 | P1 | Sepakati payload produk/varian/alamat dan response platform sebelum UI final; gunakan data development sementara. |
| Pengajuan UMKM | P3 | P1 | P3 menerbitkan status/payload lebih awal; P1 membuat form dan halaman status menggunakan mock. |
| Review UMKM Admin | P3 | P1 | P3 membangun API status dan catatan; P1 membangun tiga tab review tanpa menunggu service selesai. |
| Paket promosi | P3 | P1 | Endpoint daftar paket disiapkan Sprint 2; P1 dapat menggunakan mock package sebelum API siap. |
| Payment/refund | P3 | P1 | P3 menguji sandbox dan webhook terpisah; P1 membangun UI status dari mock response yang sama. |
| Promosi aktif di Explore | P3 | P1 | P3 menyiapkan endpoint promotion feed; P1 menyiapkan komponen Explore dengan fixture. |
| Scheduler harga/availability | P2 | P1 dan P3 | P2 menguji scheduler tanpa UI; P3 menyiapkan konsumsi event alert dengan fixture. |
| Alert harga dan notifikasi | P2 menghasilkan event; P3 mengelola notifikasi | P1 | Tetapkan satu format event sejak Sprint 3; P2 tidak perlu membuat UI/notifikasi sendiri. |
| Dashboard statistik | P2: statistik inti; P3: statistik operasional | P1 | Pisahkan endpoint statistik inti dan operasional; P1 menggabungkan hasil di dashboard. |

### Aturan dependensi wajib

1. Endpoint yang belum selesai tidak boleh menghentikan pengerjaan UI; gunakan mock sesuai kontrak.
2. Backend tidak perlu menunggu UI selesai; uji endpoint menggunakan Postman/HTTP client/test otomatis.
3. P2 dan P3 tidak mengubah model domain satu sama lain tanpa koordinasi.
4. P3 memakai ID restoran/menu dari P2, bukan membuat salinan tabel bisnis.
5. P3 tidak menerapkan koreksi katalog dengan menulis tabel langsung; gunakan service/API katalog P2.
6. P2 mengirim event harga gagal ke P3 menggunakan kontrak event, bukan mengakses kode notifikasi P3 secara langsung.
7. Perubahan kontrak harus disertai contoh response terbaru.

---

## 9. Pembagian Testing

| Jenis testing | P1 — Frontend | P2 — Backend Core | P3 — Backend Operations |
|---|---|---|---|
| Unit test | Komponen, state, form, navigasi | Auth, katalog, validasi, comparison, import | Status pengajuan, pembayaran, deadline, refund, notifikasi |
| API test | Consumer/kontrak API dari UI | Auth, profile, catalog, import, price | Submission, review, promotion, payment, notification |
| Integration test | User app + API dan Admin webapp + API | Database/provider dan API core | Database/payment provider/notification |
| End-to-end | Alur Guest/User dan UI Admin | Memvalidasi hasil data/response untuk alur core | Memvalidasi alur pengajuan, review, pembayaran, promosi |
| Regression | Navigasi, state, loading, error, responsive | Data, auth, katalog, harga, import | Status, deadline, payment, refund, notification |

### Skenario test wajib

**User Application**
- Guest membuka Explore tanpa login.
- Guest membuka Profile dan diarahkan ke Login/Register.
- Guest menekan Favorit, login, lalu item otomatis masuk Favorit.
- Search → Restaurant Detail → Product Detail.
- State pencarian/filter/scroll tetap tersimpan saat kembali.
- Memilih varian yang hanya tersedia di satu platform.
- Comparison menampilkan hanya platform yang sesuai.
- Mengganti alamat memicu hitung ulang.
- Kembali dari aplikasi/web GoFood/GrabFood tanpa kehilangan state.

**Admin dan katalog**
- CRUD restoran/menu/kategori/varian.
- Upload file Excel/CSV valid dan tidak valid.
- Duplikat update/skip.
- Import valid-only atau cancel.
- Laporan error dapat diunduh dan baris gagal dapat diunggah ulang.
- Endpoint Admin menolak akses User.

**UMKM dan promosi**
- Pengajuan klaim/koreksi/promosi.
- Admin approve/reject/request revision.
- Pengguna mengirim ulang setelah revisi.
- Pembatalan promosi sebelum persetujuan dengan alasan.
- Pembayaran sukses, gagal, expiry 7 hari, aktif sesuai tanggal, selesai, dan refund.
- Callback payment berulang tidak menggandakan transaksi.

**Automasi harga dan availability**
- Job harga berjalan sesuai interval.
- Provider gagal tetapi harga lama tetap tersedia.
- Alert muncul setelah lebih dari 24 jam.
- Update manual memperbarui timestamp dan menutup alert.
- Menu disembunyikan jika tidak tersedia di kedua platform dan muncul kembali jika tersedia di salah satu platform.

---

## 10. Definition of Ready dan Definition of Done

### Definition of Ready

Task siap dikerjakan jika:
- Tujuan dan output task jelas.
- Acceptance criteria tersedia.
- Untuk frontend: desain/flow dan bentuk data sudah diketahui atau mock contract tersedia.
- Untuk backend: request/response, aturan validasi, akses role, dan model data sudah diketahui.
- Owner dan reviewer jelas.
- Dependensi eksternal memiliki mock/fallback jika belum tersedia.

### Definition of Done

Task dianggap selesai jika:
- Implementasi memenuhi acceptance criteria.
- Unit/integration test relevan dijalankan.
- Loading, empty, error, dan unauthorized state ditangani sesuai kebutuhan.
- Validasi frontend dan backend diterapkan pada tempat yang tepat.
- Perubahan schema/API didokumentasikan.
- Tidak ada secret atau API key di repository.
- PR sudah direview dan digabung ke branch integrasi.
- Fitur dapat didemokan di environment development.

---

## 11. Keputusan yang Harus Ditetapkan Lebih Awal

| Keputusan | Dampak jika terlambat | Target penyelesaian | Pengusul utama |
|---|---|---|---|
| Stack aplikasi pengguna dan webapp Admin | Struktur frontend dan integrasi bisa berubah | Sebelum Sprint 1 | P1 + tim |
| Stack backend/database/hosting | Struktur API dan migration bisa berubah | Sebelum Sprint 1 | P2 + P3 |
| Provider auth dan cara provisioning role Admin | Login/role tidak dapat diuji konsisten | Sprint 1 | P2 |
| Rumus estimasi total biaya dan komponennya | Comparison tidak bisa dinyatakan final | Awal Sprint 3 | P1 + P2 |
| Akses teknis/legal data GoFood dan GrabFood | Scheduler otomatis mungkin tidak dapat dibuat | Akhir Sprint 1 / awal Sprint 2 | P2 |
| Payment gateway dan dukungan refund | Pembayaran promosi tidak dapat diuji penuh | Akhir Sprint 2 | P3 |
| Prioritas perubahan availability manual vs otomatis | Scheduler bisa menimpa input Admin | Sebelum automasi Sprint 4 | P2 + tim |
| Status saat pembayaran sukses tetapi tanggal mulai belum tiba | UI dan scheduler dapat berbeda asumsi | Awal Sprint 4 | P1 + P3 |
| Detail reset password | Alur lupa password belum final | Sebelum autentikasi final | P1 + P2 |

Jika keputusan belum selesai saat targetnya tiba, gunakan pendekatan aman: mock data berlabel development, pembaruan manual, atau fitur yang belum diaktifkan. Jangan menganggap integrasi eksternal sudah tersedia jika belum dibuktikan.

---

## 12. Skenario Demo per Sprint

### Demo Sprint 1
1. Menjalankan aplikasi pengguna.
2. Guest masuk Explore dan membuka Profile menuju Login/Register.
3. Menjalankan webapp Admin dan membuka kerangka Dashboard.
4. Menjalankan backend P2 dan memeriksa health check, auth/role, serta seed.
5. Menjalankan backend P3 dan menguji struktur/service workflow awal.

### Demo Sprint 2
1. Guest mencari restoran/menu.
2. Hasil pencarian menggunakan pagination/infinite scroll.
3. Pengguna membuka Restaurant Detail dan memfilter/mencari menu.
4. Pengguna membuka Product Detail dan memilih varian.
5. Admin membuat/mengedit/menghapus restoran dan menu.
6. Admin mengunggah Excel/CSV, melihat preview, memeriksa duplikat, dan mengunduh laporan error.

### Demo Sprint 3
1. Pengguna membuka Price Comparison.
2. Platform ditampilkan berdasarkan ketersediaan varian dan label termurah.
3. Pengguna membuka platform eksternal dan kembali tanpa kehilangan state.
4. Pengguna mengelola alamat, Favorit, dan Riwayat.
5. Pengguna mengirim klaim/koreksi/promosi.
6. Admin menyetujui/menolak/meminta revisi.
7. Pengguna melihat status dan catatan Admin.

### Demo Sprint 4
1. Admin mengelola paket promosi.
2. Pengajuan promosi disetujui dan instruksi pembayaran diterbitkan.
3. User melakukan pembayaran melalui sandbox.
4. Sistem menangani expiry, aktivasi sesuai tanggal, selesai, atau refund.
5. Promosi aktif tampil di Explore dan hilang setelah selesai.
6. Admin melihat statistik dan notifikasi.
7. Sistem menunjukkan pembaruan harga/availability atau fallback manual jika sumber data otomatis tidak tersedia.
8. Semua alur utama dijalankan dalam regression test.

---

## 13. Risiko dan Batasan Teknis

### 13.1 Data GoFood dan GrabFood

Pembaruan otomatis hanya dinyatakan selesai jika sumber data benar-benar tersedia, stabil, dan penggunaannya sesuai ketentuan platform. Jika belum, tetap sediakan adapter/provider interface, mock development berlabel, serta input manual Admin. Jangan menjadikan scraping yang belum diverifikasi sebagai fondasi produk.

### 13.2 Payment Gateway

Gunakan sandbox terlebih dahulu. Signature webhook harus diverifikasi server; webhook harus idempotent; deadline dihitung server; pembayaran tidak boleh dianggap berhasil hanya karena redirect frontend; refund dianggap berhasil hanya setelah provider mengonfirmasi.

### 13.3 Scheduler

Scheduler harga, expiry pembayaran, aktivasi promosi, dan akhir promosi harus berjalan di server. Jangan mengandalkan browser atau aplikasi pengguna yang sedang terbuka.

### 13.4 Keamanan

- User hanya boleh membaca/mengubah profil, alamat, Favorit, dan riwayat miliknya.
- UMKM tidak mendapat endpoint CRUD katalog.
- Seluruh endpoint Admin memvalidasi role di backend.
- Dokumen klaim dan bukti koreksi memiliki akses terbatas.
- Jangan menyimpan password, token, atau data pembayaran sensitif secara plaintext.

### 13.5 Beban satu Frontend Developer

Karena P1 menangani aplikasi pengguna dan webapp Admin, tim harus menghindari perubahan UI besar yang tidak direncanakan di tengah sprint. P1 perlu mendapatkan kontrak API, contoh JSON, dan mock sedini mungkin. P2/P3 tidak menunggu UI untuk menguji backend. Jika kapasitas frontend tidak cukup, prioritaskan alur inti dan pindahkan penyempurnaan visual/non-esensial ke backlog setelah fitur fungsional selesai.

---

## 14. Checklist Kesepakatan Tim

- [ ] Struktur tim disetujui: 1 Frontend Developer, 2 Backend Developers.
- [ ] P1 menjadi owner seluruh frontend aplikasi pengguna dan webapp Admin.
- [ ] P2 menjadi owner backend core, auth, katalog, data personal, search, comparison, import, dan scheduler katalog.
- [ ] P3 menjadi owner backend UMKM, review, paket promosi, payment, refund, lifecycle promosi, notifikasi, dan statistik operasional.
- [ ] Stack frontend, backend, database, hosting, dan storage dikonfirmasi.
- [ ] Kontrak model inti dan format API dipublikasikan.
- [ ] Mock API/seed data tersedia sejak awal.
- [ ] Role guard bersama dari P2 digunakan P3.
- [ ] P3 menggunakan ID/data restoran dari P2 dan tidak membuat tabel katalog duplikat.
- [ ] Rumus estimasi biaya ditetapkan sebelum Comparison dinyatakan final.
- [ ] Kelayakan sumber data GoFood/GrabFood dibuktikan.
- [ ] Payment gateway dan sandbox diuji sebelum alur pembayaran dinyatakan selesai.
- [ ] Prioritas manual vs otomatis untuk availability disepakati sebelum scheduler aktif.
- [ ] Acceptance criteria tiap sprint disetujui semua programmer.

---

## 15. Kesimpulan

Pembagian final yang digunakan dalam dokumen ini adalah:

- **P1 — Frontend:** seluruh UI aplikasi pengguna dan webapp Admin.
- **P2 — Backend Core & Catalog:** auth/role, data inti, katalog, pencarian, CRUD, import, profile, alamat, favorit, riwayat, comparison, harga, availability, dan scheduler katalog.
- **P3 — Backend UMKM & Business Operations:** pengajuan UMKM, review Admin, status, paket promosi, payment gateway, invoice, expiry, refund, lifecycle promosi, notifikasi, dan statistik operasional.

Dengan pembagian ini, P1 dapat membangun UI menggunakan mock sementara P2 dan P3 mengembangkan API serta test secara paralel. Integrasi dilakukan per fitur di setiap sprint, bukan menunggu seluruh backend atau seluruh frontend selesai. Setiap domain memiliki owner yang jelas sehingga mengurangi pekerjaan ganda, konflik file/schema, dan waktu tunggu antarprogrammer.
