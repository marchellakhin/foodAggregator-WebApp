# P3 – Keputusan dan Analisis Kelayakan Payment Gateway Midtrans (Sprint 1)

**Project:** Bite N Byte Food Aggregator
**Payment Gateway Terpilih:** Midtrans
**Pendekatan Integrasi:** Midtrans Snap
**Tanggal Penelitian:** 12 Desember 2026
**Tanggal Penyesuaian Teknis:** 16 Desember 2026
**Status:** Midtrans Snap Client, Checkout Service, invoice API, webhook, signature verification, Get Status API client, RPC pemrosesan notifikasi, serta kode reconciliation/expiry worker telah disiapkan pada backend P3. Migration 013–015 dan konfigurasi scheduler harus diverifikasi/diterapkan pada Supabase dan GitHub Actions. Merchant onboarding, transaksi Sandbox end-to-end, integrasi checkout frontend, promosi pascapembayaran, dan penyelesaian kebijakan refund masih menjadi pekerjaan Sprint 4.

---

## 1. Keputusan Pemilihan Provider

Midtrans dipilih sebagai payment gateway Bite N Byte untuk mendukung alur pembayaran invoice paket promosi UMKM.

Pendekatan integrasi awal yang dipilih adalah **Midtrans Snap**, yaitu layanan pembayaran dengan halaman checkout yang disediakan oleh Midtrans. Penggunaan Snap tetap perlu disesuaikan dengan metode pembayaran yang diaktifkan pada akun merchant serta kesepakatan tim mengenai pengalaman pembayaran yang akan digunakan pada aplikasi.

Keputusan ini merupakan penetapan arah pengembangan payment gateway project. Keputusan tersebut bukan berarti akun merchant sudah terdaftar, kredensial Production sudah diperoleh, atau transaksi end-to-end sudah berhasil diuji.

Pemilihan Midtrans didasarkan pada beberapa pertimbangan:

- Midtrans menyediakan berbagai metode pembayaran di Indonesia yang sesuai dengan kebutuhan pembayaran paket promosi UMKM menggunakan Rupiah.
- Snap menyediakan halaman checkout yang dikelola oleh Midtrans.
- Tersedia lingkungan Sandbox dan simulator pembayaran untuk pengujian selama pengembangan.
- HTTP(S) Notification dan pemeriksaan status transaksi dapat mendukung pemrosesan pembayaran secara asinkron.
- API refund tersedia untuk metode pembayaran tertentu, dengan ketentuan yang bergantung pada jenis transaksi dan kelayakan akun merchant.

Pemilihan Midtrans tidak berarti seluruh metode pembayaran dan fitur refund otomatis tersedia untuk Bite N Byte. Ketersediaannya tetap harus dikonfirmasi melalui akun merchant yang digunakan.

Referensi resmi:

- [Metode pembayaran yang didukung Midtrans](https://docs.midtrans.com/docs/apa-saja-metode-pembayaran-yang-disediakan-oleh-midtrans)
- [Dokumentasi Midtrans Snap](https://docs.midtrans.com/docs/snap)

## 2. Ruang Lingkup Sprint 1 dan Batas Implementasi

Sprint 1 mencakup analisis kelayakan payment gateway dan dokumentasi provider yang dipilih. Sprint ini belum mencakup implementasi pemrosesan pembayaran secara penuh maupun penyelesaian transaksi menggunakan Midtrans.

### 2.1 Rencana pekerjaan integrasi pembayaran

Beberapa pekerjaan berikut masih menjadi pengembangan pada sprint berikutnya:

- Membuat atau menyiapkan invoice lokal dan merchant reference yang unik untuk pengajuan promosi yang telah disetujui.
- Meminta pembuatan transaksi Snap melalui route backend yang tepercaya.
- Menyimpan `order_id` Midtrans, referensi transaksi provider, nominal pembayaran, mata uang, waktu kedaluwarsa, dan status pembayaran pada invoice lokal.
- Menyimpan Snap token dan URL checkout sesuai kesepakatan pemetaan database.
- Mengarahkan pengguna ke URL checkout atau menggunakan integrasi Snap frontend sesuai keputusan tim.
- Menerima dan memverifikasi HTTP(S) Notification Midtrans melalui endpoint server yang dapat diakses secara publik.
- Memperbarui status invoice dan promosi secara idempotent berdasarkan status transaksi provider yang sudah diverifikasi.
- Melakukan rekonsiliasi melalui Midtrans Get Status API jika notifikasi terlambat atau status transaksi belum dapat dipastikan.
- Menangani invoice kedaluwarsa, pembatalan, permintaan refund, dan hasil pemrosesan refund.

Server Key dan Signature Secret Key Midtrans tidak boleh ditempatkan pada kode browser, environment variable yang bersifat publik, repository, atau request yang dikirim oleh client.

Kredensial Midtrans memiliki fungsi yang berbeda:

| Kredensial | Fungsi | Penyimpanan |
|---|---|---|
| Client Key | Konfigurasi Snap.js pada sisi frontend jika menggunakan integrasi Snap.js | Dapat digunakan pada frontend sesuai ketentuan integrasi Midtrans |
| Server Key | Mengotorisasi permintaan API Midtrans dari backend, seperti pembuatan transaksi Snap | Hanya pada environment atau secret backend |
| Signature Secret Key | Memverifikasi nilai `signature_key` pada notifikasi Midtrans | Hanya pada environment atau secret backend |

Server Key dan Signature Secret Key harus dijaga kerahasiaannya.

Browser tidak boleh dipercaya untuk menentukan bahwa sebuah invoice sudah dibayar.

Dalam dokumentasi Access Keys Midtrans saat ini, Signature Secret Key merupakan kredensial yang terpisah dari Server Key. Sebelum 28 Oktober 2026, integrasi tertentu mungkin masih menggunakan nilai yang sama, tetapi integrasi baru harus membedakan kedua kredensial tersebut.

Referensi resmi:

- [Access Keys dan perbedaan kredensial Midtrans](https://docs.midtrans.com/docs/access-keys)

### 2.2 Fondasi database dan helper yang sudah tersedia

Walaupun pemrosesan pembayaran belum diimplementasikan pada Sprint 1, repository sudah memiliki fondasi database dan helper untuk mendukung pembayaran promosi.

Implementasi tersebut terutama tersedia pada:

- `supabase/migrations/002_operational_schema.sql`
- `lib/server/payment/payment-policy.js`

Komponen yang sudah tersedia meliputi:

**A. Tabel invoice pembayaran**

Tabel `public.payment_invoices` digunakan untuk menyimpan informasi invoice pembayaran.

| Kolom | Fungsi |
|---|---|
| `id` | UUID invoice lokal |
| `submission_id` | Referensi pengajuan promosi |
| `provider` | Provider payment gateway |
| `provider_invoice_id` | ID atau referensi invoice dari provider |
| `external_reference` | Referensi eksternal atau merchant yang unik |
| `amount` | Nominal pembayaran |
| `currency` | Kode mata uang ISO, dengan default `IDR` |
| `payment_url` | URL pembayaran atau checkout dari provider |
| `payment_status` | Status siklus pembayaran |
| `issued_at` | Waktu penerbitan invoice |
| `due_at` | Batas waktu pembayaran lokal |
| `paid_at` | Waktu pembayaran berhasil |
| `expired_at` | Waktu invoice ditandai kedaluwarsa |
| `refund_status` | Status proses refund |
| `refund_reference` | Referensi refund dari provider |
| `refund_requested_at` | Waktu permintaan refund |
| `refunded_at` | Waktu refund berhasil |
| `refund_failure_reason` | Informasi kegagalan refund |
| `provider_payload` | Metadata dari provider dalam format JSONB |
| `created_at` / `updated_at` | Waktu pembuatan dan pembaruan data |

Tabel tersebut memiliki unique constraint pada `external_reference` dan unique partial index pada `(provider, provider_invoice_id)` apabila `provider_invoice_id` tidak bernilai NULL.

Kolom `provider_payload` dapat digunakan untuk menyimpan metadata dari provider yang diperlukan backend. Kolom ini tidak boleh digunakan untuk mengekspos secret atau informasi pembayaran sensitif kepada browser.

Saat ini belum terdapat kolom khusus bernama `snap_token` dan `transaction_id`. Cara penyimpanannya, baik melalui `provider_payload` maupun penambahan kolom baru, perlu ditentukan ketika implementasi pembayaran dilakukan.

**B. RPC penerbitan invoice**

Database sudah menyediakan RPC:

`issue_umkm_promotion_invoice(p_submission_id, p_provider, p_provider_invoice_id, p_external_reference, p_payment_url)`

RPC ini menjalankan beberapa proses:

- Memastikan pemanggil merupakan Admin.
- Memastikan submission ditemukan.
- Memastikan tipe submission adalah `promotion`.
- Memastikan status submission sudah `approved`.
- Mengambil nominal dan mata uang dari snapshot paket promosi.
- Menambahkan invoice ke `public.payment_invoices`.
- Mengubah status submission menjadi `pending_payment`.
- Mengembalikan informasi invoice berupa `invoiceId`, `submissionId`, `provider`, `amount`, `currency`, `paymentUrl`, `paymentStatus`, `issuedAt`, dan `dueAt`.

RPC yang tersedia saat ini mengharuskan server membuat invoice pada provider terlebih dahulu sebelum memanggil RPC untuk menyimpan informasinya ke database.

Nominal dan mata uang tidak diterima sebagai nilai tepercaya dari client. Keduanya diambil dari snapshot paket promosi yang sudah tersimpan.

RPC tersebut merupakan fondasi database, bukan bukti bahwa API pembayaran maupun integrasi Midtrans sudah selesai.

**C. Trigger batas pembayaran invoice**

Migration juga menyediakan function:

`set_p3_payment_due_at()`

Trigger `trg_payment_invoices_due_at` dijalankan sebelum insert invoice atau update pada `issued_at`.

Trigger menentukan nilai:

```text
due_at = issued_at + 168 hours
```

Terdapat pula index untuk pencarian invoice berstatus pending berdasarkan `due_at`.

**D. Helper kebijakan pembayaran**

File `lib/server/payment/payment-policy.js` menyediakan:

- `PAYMENT_DEADLINE_HOURS`
- `PAYMENT_DEADLINE_MS`
- `calculatePaymentDueAt()`
- `isPaymentDeadlinePassed()`
- `shouldCancelAndRefundLatePayment()`

Helper tersebut digunakan untuk menghitung batas pembayaran tujuh hari dan memeriksa aturan bisnis ketika pembayaran berhasil setelah tanggal mulai promosi.

Namun, helper tersebut belum melakukan pemanggilan API provider, memperbarui invoice, atau mengeksekusi refund secara otomatis.

### 2.3 Status implementasi saat ini

| Komponen | Status |
|---|---|
| Tabel database `payment_invoices` | Sudah diimplementasikan |
| RPC `issue_umkm_promotion_invoice()` | Sudah diimplementasikan |
| Trigger `set_p3_payment_due_at()` | Sudah diimplementasikan |
| Helper batas pembayaran tujuh hari | Sudah diimplementasikan |
| Helper aturan pembayaran terlambat | Sudah diimplementasikan |
| Midtrans Snap Client | Sudah diimplementasikan |
| Validasi konfigurasi dan request Snap | Sudah diimplementasikan |
| Checkout Service | Sudah diimplementasikan |
| API penerbitan invoice Admin | Sudah diimplementasikan |
| API pembacaan invoice User | Sudah diimplementasikan |
| Automated test pembayaran | Sudah diimplementasikan |
| Midtrans Sandbox transaction end-to-end | Belum diuji |
| Integrasi checkout frontend | Belum diimplementasikan |
| Endpoint webhook Midtrans | Sudah diimplementasikan |
| Signature verification | Sudah diimplementasikan |
| Midtrans Get Status API client | Sudah diimplementasikan |
| Verifikasi status transaksi melalui webhook | Sudah diimplementasikan |
| Rekonsiliasi terjadwal dan pemulihan transaksi | Kode worker dan endpoint tersedia; aktivasi workflow dan pengujian Sandbox masih diperlukan |
| Penyimpanan transaction ID | Sudah diimplementasikan pada migration 013 |
| Atomic payment notification RPC | Sudah disiapkan pada migration 013, belum diterapkan |
| Scheduler otomatis invoice kedaluwarsa | Kode worker, RPC expiry, dan workflow tersedia melalui migration 015; penerapan migration dan konfigurasi GitHub Actions masih diperlukan |
| Integrasi refund | Belum diimplementasikan |

Implementasi checkout saat ini menggunakan pendekatan provider-first mengikuti RPC database yang sudah tersedia. Backend meminta pembuatan transaksi Midtrans Snap terlebih dahulu, kemudian menerbitkan invoice melalui RPC database.

Apabila transaksi berhasil dibuat oleh provider tetapi penyimpanan invoice lokal gagal atau hasil RPC tidak dapat dipastikan, Checkout Service akan menandai kondisi tersebut sebagai membutuhkan rekonsiliasi. Service tidak otomatis membuat transaksi baru secara sembarangan untuk menghindari duplikasi transaksi pembayaran.

**Pertimbangan desain lanjutan:**

RPC `issue_umkm_promotion_invoice()` yang tersedia saat ini menyimpan invoice setelah server berhasil membuat invoice pada provider.

Apabila Sprint 4 memilih pendekatan *local invoice first*, yaitu membuat invoice lokal sebelum meminta transaksi kepada Midtrans, maka RPC atau schema yang ada perlu diperluas atau disesuaikan.

Tim perlu menetapkan urutan proses tersebut sebelum mengimplementasikan payment route agar tidak terjadi transaksi provider yang berhasil dibuat tetapi gagal dicatat pada database lokal.

## 3. Alasan Midtrans Sesuai dengan Kebutuhan Project

Bite N Byte memiliki kebutuhan pembayaran untuk paket promosi UMKM menggunakan mata uang Rupiah.

Midtrans menyediakan beberapa metode pembayaran di Indonesia, antara lain:

- Transfer bank dan Virtual Account.
- E-wallet.
- QRIS.
- Kartu kredit.
- Pembayaran melalui gerai atau toko fisik.
- Layanan kredit tanpa kartu.

Midtrans juga memungkinkan merchant memilih metode pembayaran tertentu, sehingga tidak harus mengaktifkan seluruh channel yang tersedia.

Snap menjadi pendekatan checkout awal yang diprioritaskan karena menyediakan halaman pembayaran yang dikelola oleh Midtrans. Dengan pendekatan tersebut, Bite N Byte dapat mengurangi kebutuhan untuk membangun dan memelihara antarmuka pembayaran setiap metode secara terpisah.

Metode pembayaran yang benar-benar dapat digunakan tetap bergantung pada aktivasi channel pada akun merchant dan kebutuhan pembayaran yang disepakati oleh tim.

Referensi resmi:

- [Metode pembayaran yang didukung Midtrans](https://docs.midtrans.com/docs/apa-saja-metode-pembayaran-yang-disediakan-oleh-midtrans)
- [Dokumentasi Midtrans Snap](https://docs.midtrans.com/docs/snap)

### 3.1 Perbandingan dengan Provider Alternatif

Xendit Payment Requests dipertimbangkan sebagai alternatif Midtrans Snap.

Perbandingan berikut merupakan analisis kualitatif untuk mendukung keputusan Sprint 1. Perbandingan ini bukan penawaran biaya khusus merchant ataupun hasil pengujian integrasi menggunakan akun project.

| Pertimbangan | Midtrans Snap | Xendit Payment Requests |
|---|---|---|
| Pendekatan checkout | Hosted checkout Snap sesuai dengan alur pembayaran paket promosi yang direncanakan. | Payment Request API mendukung objek pembayaran dan webhook status, sedangkan pengalaman checkout bergantung pada metode pembayaran dan produk yang dipilih. |
| Pengujian pengembangan | Midtrans menyediakan Sandbox dan simulator pembayaran. | Xendit menyediakan Test Mode untuk pengembangan/UAT dan memerlukan konfigurasi webhook untuk menerima pembaruan pembayaran. |
| Status pembayaran | HTTP(S) Notification dan Get Status API dapat digunakan untuk verifikasi serta rekonsiliasi. | Webhook status Payment dan Payment Request mendukung pembaruan status secara asinkron. |
| Refund | Refund API tersedia untuk metode pembayaran dan transaksi tertentu yang sudah berstatus settled. Transaksi pada status lain dapat memerlukan Cancel API. Kelayakan merchant dan metode pembayaran tetap harus dikonfirmasi. | Refund API mendukung proses asinkron dan menyediakan webhook hasil refund berhasil atau gagal. |
| Keamanan pengulangan request | Refund menggunakan `refund_key`. Midtrans mendokumentasikan penggunaan key yang sama untuk retry hingga tujuh hari sejak percobaan pertama. | Refund menggunakan referensi dari provider dan penanganan penyelesaian melalui webhook. Implementasi harus mengikuti kontrak idempotency dan referensi terbaru dari provider. |
| Batasan utama | Ketersediaan refund dan channel bergantung pada akun merchant serta jenis pembayaran. | Pemilihan produk/channel, kelayakan merchant, dan biaya perlu dikonfirmasi untuk akun project. |

**Keputusan tetap menggunakan Midtrans Snap.**

Midtrans sudah sesuai dengan arah pengembangan Bite N Byte. Fitur hosted checkout, Sandbox, notifikasi status, serta kemampuan refund untuk metode pembayaran tertentu sudah cukup untuk mendukung keputusan awal pada tahap feasibility.

Xendit tetap menjadi alternatif yang memungkinkan. Namun, perpindahan provider membutuhkan keputusan baru dari tim serta penyesuaian payment contract dan desain sebelum implementasi Sprint 4.

Perbandingan ini tidak digunakan untuk menentukan provider berdasarkan biaya transaksi. Biaya akhir bergantung pada kelayakan merchant, kombinasi metode pembayaran, kategori bisnis, dan penawaran komersial dari provider.

Contoh biaya publik Midtrans pada Bagian 8 juga tidak dapat dibandingkan langsung dengan penawaran Xendit yang khusus diberikan kepada suatu akun merchant.

Referensi resmi:

- [Persiapan integrasi dan Test Mode Xendit](https://docs.xendit.co/docs/payments-integration-setup)
- [Webhook Payments API Xendit](https://docs.xendit.co/docs/payments-api-webhooks)
- [Permintaan refund Xendit](https://docs.xendit.co/docs/refund-payment-request)
- [Refund Transactions API Midtrans](https://docs.midtrans.com/reference/refund-transaction)

## 4. Kelayakan Penggunaan Sandbox

Midtrans menyediakan lingkungan Sandbox untuk pengembangan dan pengujian pembayaran.

Menurut dokumentasi Midtrans, transaksi Sandbox bukan pembayaran sungguhan, tidak membutuhkan dana asli, dan menggunakan simulator berbasis web untuk menirukan respons dari provider pembayaran atau bank.

Sandbox tersedia melalui pendaftaran merchant dan dapat digunakan secara gratis.

Dokumentasi simulator mencakup beberapa skenario pembayaran, seperti:

- Kartu kredit.
- Virtual Account dan transfer bank.
- E-wallet.
- QRIS.
- Gerai pembayaran.
- Layanan kredit tanpa kartu.

Beberapa pengalaman yang melibatkan perpindahan ke aplikasi pembayaran, seperti membuka aplikasi e-wallet asli, hanya disimulasikan melalui web simulator pada Sandbox.

Oleh karena itu, perilaku perpindahan ke aplikasi pembayaran yang sebenarnya tidak boleh langsung diasumsikan akan sama berdasarkan hasil pengujian Sandbox.

Sandbox dan Production menggunakan kredensial serta lingkungan transaksi yang berbeda. Transaksi Production melibatkan pembayaran sungguhan dan biaya transaksi yang berlaku.

**Penilaian:**

Midtrans Sandbox layak digunakan untuk pengujian pembayaran end-to-end setelah tim memiliki akses Sandbox, metode pembayaran yang dibutuhkan sudah diaktifkan pada lingkungan pengujian, dan URL notifikasi yang dapat diakses secara publik sudah dikonfigurasi.

Pendaftaran merchant Production dan aktivasi metode pembayaran sungguhan tetap merupakan kebutuhan yang terpisah.

Referensi resmi:

- [Pengujian pembayaran pada Sandbox](https://docs.midtrans.com/docs/testing-payment-on-sandbox)
- [Akun dan lingkungan Midtrans](https://docs.midtrans.com/docs/midtrans-account)

## 5. Alur Pembayaran dan Verifikasi Webhook

### 5.1 Alur pembayaran yang direkomendasikan

Alur pembayaran harus mengikuti proses persetujuan promosi dan fondasi invoice yang sudah tersedia.

Berikut alur integrasi yang direkomendasikan untuk Sprint 4 dan masih memerlukan kesepakatan desain akhir:

1. User mengajukan paket promosi.
2. Admin memeriksa dan menyetujui pengajuan promosi.
3. Backend tepercaya mengambil harga dan mata uang dari snapshot paket promosi yang tersimpan.
4. Backend membuat merchant reference atau `order_id` unik untuk percobaan pembayaran.
5. Backend meminta pembuatan transaksi Snap kepada Midtrans menggunakan Server Key.
6. Midtrans mengembalikan Snap token dan URL pengalihan checkout.
7. Backend tepercaya memanggil `issue_umkm_promotion_invoice()` untuk menyimpan referensi provider, external reference, URL checkout, dan informasi invoice.
8. RPC mengambil nominal dan mata uang dari snapshot paket promosi, membuat invoice lokal, serta mengubah status submission menjadi `pending_payment`.
9. Invoice lokal memperoleh batas pembayaran tujuh hari berdasarkan `issued_at`.
10. Informasi checkout yang diperlukan frontend dikembalikan kepada client.
11. Pelanggan menyelesaikan atau meninggalkan pembayaran melalui Snap.
12. Midtrans mengirim HTTP(S) Notification ke Bite N Byte ketika pembayaran berhasil atau status transaksi berubah.
13. Backend memverifikasi notifikasi, memeriksa identitas invoice, nominal, dan mata uang, kemudian melakukan perubahan status secara idempotent.
14. Jika notifikasi terlambat atau belum dapat dipastikan, backend dapat memeriksa status transaksi melalui Midtrans Get Status API.
15. Setelah pembayaran berhasil, backend menerapkan aturan aktivasi atau penjadwalan promosi berdasarkan `starts_at`.

**Batas implementasi saat ini:**

Langkah 7 mengikuti kontrak RPC database yang sudah tersedia. RPC mengharuskan invoice pada provider dibuat terlebih dahulu sebelum informasi invoice disimpan ke database lokal.

Pemetaan Snap token, URL pengalihan, transaction ID, dan `provider_invoice_id` masih perlu ditentukan pada saat implementasi. Database saat ini belum menyediakan kolom khusus `snap_token` dan `transaction_id`.

Tim juga harus menentukan penanganan ketika pembuatan transaksi Snap berhasil, tetapi penyimpanan invoice lokal gagal. Proses rekonsiliasi atau pemulihan perlu disiapkan agar transaksi provider yang tidak tercatat di database dapat ditangani.

### 5.2 Keaslian notifikasi pembayaran

HTTP(S) Notification Midtrans menyediakan field `signature_key` yang digunakan untuk memverifikasi keaslian notifikasi.

Formula perhitungan signature Midtrans saat ini:

```text
SHA512(order_id + status_code + gross_amount + SignatureSecretKey)
```

Backend perlu melakukan langkah berikut:

1. Membaca `order_id`, `status_code`, dan `gross_amount` dari notifikasi.
2. Menggunakan Signature Secret Key yang disimpan secara rahasia di server.
3. Menghitung SHA512 signature yang diharapkan.
4. Membandingkan hasil perhitungan secara aman dengan `signature_key` dari notifikasi.
5. Menolak notifikasi yang memiliki signature tidak valid.
6. Memeriksa invoice lokal dan referensi transaksi sebelum memperbarui status pembayaran.

**Perbedaan fungsi kredensial:**

- `Server Key` digunakan untuk mengotorisasi permintaan API Midtrans dari backend, seperti pembuatan transaksi Snap.
- `Signature Secret Key` digunakan untuk memverifikasi `signature_key` pada notifikasi yang masuk.
- `Client Key` digunakan pada integrasi sisi frontend jika diperlukan oleh pendekatan Snap yang dipilih.

Sejak 28 Oktober 2026, Signature Secret Key didokumentasikan sebagai kredensial terpisah dari Server Key. Integrasi baru tidak boleh menganggap kedua nilai tersebut dapat saling menggantikan.

Alternatif pemeriksaan keaslian notifikasi yang didokumentasikan Midtrans adalah dengan meminta status transaksi langsung melalui Get Status API.

Endpoint notifikasi harus dapat diakses oleh Midtrans secara publik. HTTPS sangat disarankan. Untuk pengujian lokal menggunakan Sandbox, public HTTPS tunnel dapat digunakan untuk mengekspos callback endpoint lokal.

Referensi resmi:

- [HTTP(S) Notification / Webhooks](https://docs.midtrans.com/docs/https-notification-webhooks)
- [Access Keys Midtrans](https://docs.midtrans.com/docs/access-keys)

### 5.3 Ketentuan transaksi dianggap berhasil

Midtrans merekomendasikan penggunaan `transaction_status` sebagai acuan utama status transaksi.

Pembayaran dapat dianggap berhasil ketika:

- `transaction_status` bernilai `settlement`; atau
- `transaction_status` bernilai `capture` untuk transaksi kartu; dan
- `status_code` menunjukkan transaksi berhasil (`200`); dan
- apabila `fraud_status` tersedia, nilainya adalah `accept`.

Tidak semua metode pembayaran menghasilkan `fraud_status`. Tidak adanya field tersebut tidak otomatis berarti transaksi gagal.

Backend juga wajib memeriksa:

- `order_id` sesuai dengan external reference invoice lokal.
- `gross_amount` sesuai dengan nominal invoice yang diharapkan.
- Mata uang sesuai dengan mata uang invoice.
- Transaksi berasal dari akun merchant dan lingkungan yang benar.
- Invoice lokal berada dalam status yang mengizinkan perubahan tersebut.

Notifikasi pembayaran yang berhasil tidak boleh langsung mengaktifkan promosi tanpa memeriksa aturan bisnis promosi yang berlaku.

Referensi resmi:

- [HTTP(S) Notification Midtrans](https://docs.midtrans.com/docs/https-notification-webhooks)

### 5.4 Idempotency dan keamanan pemrosesan

Midtrans menjelaskan bahwa notifikasi duplikat dapat terjadi pada kondisi tertentu.

Oleh karena itu, Bite N Byte perlu menerapkan ketentuan berikut:

- Menggunakan referensi invoice/order lokal sebagai business key yang unik.
- Menyimpan transaction ID dari provider serta informasi status yang diperlukan untuk audit dan rekonsiliasi.
- Menerapkan perubahan status database secara atomik dan idempotent.
- Mencegah aktivasi promosi lebih dari satu kali ketika notifikasi yang sama diterima berulang kali.
- Menghindari perubahan status final invoice akibat notifikasi lama atau duplikat.
- Tidak membiarkan notifikasi yang belum diverifikasi atau pengalihan frontend mengubah status invoice menjadi `paid`.
- Tidak mencatat Server Key, Signature Secret Key, atau informasi pembayaran sensitif yang tidak diperlukan ke dalam log.
- Menyediakan mekanisme rekonsiliasi untuk notifikasi yang gagal diproses atau diterima tidak berurutan.

Schema database saat ini memiliki unique constraint pada `external_reference` dan unique partial index pada `(provider, provider_invoice_id)`.

Idempotensi pemrosesan notifikasi telah diimplementasikan melalui webhook handler dan RPC database. Pengujian integrasi pada database Supabase masih diperlukan setelah migration diterapkan.

Referensi resmi:

- [HTTP(S) Notification / Webhooks](https://docs.midtrans.com/docs/https-notification-webhooks)

## 6. Batas Waktu Invoice dan Kedaluwarsa Transaksi

Bite N Byte menggunakan batas waktu invoice lokal pada:

`public.payment_invoices.due_at`

Batas waktu tersebut disimpan sebagai timestamp UTC dan harus ditegakkan oleh backend.

### 6.1 Batas waktu invoice lokal yang sudah tersedia

Migration `002_operational_schema.sql` saat ini menyediakan:

- `issued_at`: waktu ketika invoice diterbitkan.
- `due_at`: batas waktu pembayaran.
- `paid_at`: waktu pembayaran berhasil.
- `expired_at`: waktu invoice ditandai kedaluwarsa.

Trigger `set_p3_payment_due_at()` menetapkan:

```text
due_at = issued_at + 168 hours
```

Helper `calculatePaymentDueAt()` pada `lib/server/payment/payment-policy.js` menerapkan perhitungan tujuh hari yang sama.

Helper `isPaymentDeadlinePassed()` mengembalikan `true` ketika waktu sekarang sudah mencapai atau melewati `due_at`.

Schema invoice juga memiliki index untuk pencarian invoice pending berdasarkan `due_at`.

**Penting:** nama kolom yang digunakan adalah `due_at`, bukan `expires_at`.

Trigger hanya menetapkan batas waktu pembayaran. Scheduled backend job tetap diperlukan untuk menandai invoice dan submission promosi yang melewati tenggat sebagai `expired`.

Kode scheduler invoice kedaluwarsa tersedia melalui `lib/server/payment/payment-reconciliation-worker.js`, endpoint internal `/api/internal/payments/reconcile`, migration `015_payment_invoice_expiry.sql`, dan workflow `.github/workflows/reconcile-promotion-payments.yml`. Migration dan konfigurasi workflow harus diterapkan sebelum proses berjalan di lingkungan Supabase/production.

### 6.2 Kedaluwarsa Midtrans Snap

Midtrans Snap memiliki aturan kedaluwarsa sendiri yang harus dibedakan dari batas waktu invoice Bite N Byte.

Berdasarkan dokumentasi Midtrans saat ini:

- Masa berlaku default Snap token dan redirect URL adalah 24 jam.
- Masa berlaku Snap token dan redirect URL dapat dikonfigurasi.
- Batas maksimum masa berlaku Snap token adalah tujuh hari.
- Masa berlaku halaman Snap dan masa berlaku instruksi pembayaran pada setiap metode pembayaran merupakan hal yang berbeda.
- Kedaluwarsa halaman Snap tidak otomatis berarti instruksi pembayaran yang sudah diterbitkan menjadi tidak berlaku.

Midtrans mendukung pengaturan masa kedaluwarsa transaksi melalui object `expiry`:

```json
{
  "expiry": {
    "start_time": "2026-12-15 10:00:00 +0700",
    "duration": 7,
    "unit": "days"
  }
}
```

Parameter:

| Parameter | Fungsi |
|---|---|
| `start_time` | Waktu eksplisit dimulainya perhitungan kedaluwarsa |
| `duration` | Durasi masa berlaku |
| `unit` | Satuan waktu: `day`, `hour`, atau `minute` |

`start_time` sebaiknya ditetapkan secara eksplisit agar pada metode pembayaran asinkron, hitungan masa kedaluwarsa tidak baru dimulai ketika pelanggan memilih dan mengonfirmasi metode pembayaran.

Dokumentasi Midtrans juga membedakan masa berlaku halaman Snap dengan masa berlaku masing-masing metode pembayaran. Kedaluwarsa halaman Snap tidak menghasilkan webhook ketika halaman itu sendiri berakhir.

Backend tetap harus menegakkan `payment_invoices.due_at`, terlepas dari pengaturan masa berlaku halaman Snap maupun instruksi pembayaran.

Sebelum menandai invoice sebagai `expired`, backend memeriksa status transaksi terbaru dari Midtrans. Worker hanya meneruskan invoice pending terverifikasi atau invoice dengan lookup 404 ketika transaction ID tersimpan ke RPC expiry. Kegagalan provider/jaringan tidak dianggap sebagai bukti transaksi tidak dibayar. Invoice expired yang provider status terakhirnya masih pending/authorize/capture juga diperiksa ulang (dengan interval minimum 15 menit per invoice) untuk memulihkan pembayaran tepat waktu ketika webhook tertunda.

Tim juga perlu menentukan kebijakan pemeriksaan manual dan refund untuk pembayaran yang masuk setelah batas waktu lokal. Apabila `transaction_id` belum tersimpan, Midtrans Get Status API dengan order ID tidak dapat digunakan untuk BI-SNAP dan DANA; respons 404 pada kondisi tersebut tidak boleh langsung meng-expire invoice dan memerlukan pemeriksaan lanjutan.

Referensi resmi:

- [Snap Advanced Feature – Custom Expiry](https://docs.midtrans.com/docs/snap-advanced-feature)
- [Expire a Snap Session](https://docs.midtrans.com/reference/expire-a-snap-session)
- [Midtrans JSON Objects – Expiry](https://docs.midtrans.com/reference/json-objects)

### 6.3 Pembayaran berhasil setelah tanggal mulai promosi

Bite N Byte memiliki aturan bisnis tersendiri untuk pembayaran yang berhasil setelah tanggal mulai promosi yang dipilih pengguna.

Berdasarkan ketentuan bisnis project:

- Promosi diaktifkan atau dijadwalkan berdasarkan tanggal mulai yang dipilih setelah pembayaran berhasil.
- Jika pembayaran berhasil setelah tanggal mulai promosi terlewati, pengajuan promosi harus dibatalkan.
- Pembayaran tersebut harus dikembalikan secara otomatis ke metode pembayaran asal, dengan mempertimbangkan kemampuan provider dan kelayakan refund setiap metode pembayaran.
- Aturan ini tetap berlaku meskipun pembayaran masih berada dalam batas waktu invoice tujuh hari.

Helper yang sudah tersedia:

`shouldCancelAndRefundLatePayment({ paidAt, promotionStartsAt })`

Helper tersebut menerapkan perbandingan:

```text
paidAt > promotionStartsAt
```

Nilai `true` dikembalikan ketika waktu pembayaran berhasil lebih lambat daripada tanggal mulai promosi.

Helper tersebut hanya mengevaluasi kondisi aturan bisnis. Helper belum melakukan pembatalan promosi, pembaruan invoice, atau pemanggilan Midtrans Refund API.

Proses pembatalan dan refund secara aktual masih menjadi pekerjaan implementasi berikutnya.

Ketersediaan refund dari Midtrans harus diperiksa berdasarkan metode pembayaran yang digunakan sebelum fitur refund otomatis dianggap berlaku untuk seluruh channel.

## 7. Kelayakan Refund dan Dampaknya terhadap Aturan Bisnis

### 7.1 Kemampuan refund Midtrans

Midtrans Refund Transactions API mendokumentasikan permintaan refund untuk transaksi yang sudah berada pada status `Settlement`.

Untuk transaksi dengan status:

- `Pending`
- `Authorize`
- `Capture`

Midtrans mengarahkan merchant untuk menggunakan Cancel API, bukan Refund API.

Refund Transactions API saat ini mencantumkan metode pembayaran yang didukung berikut:

- `credit_card`
- `gopay`
- `shopeepay`
- `dana`
- `ovo`
- `qris`
- `kredivo`
- `akulaku`

Ketersediaan refund bergantung pada kelayakan akun merchant, metode pembayaran yang diaktifkan, saldo yang tersedia, dan pembatasan setiap metode pembayaran.

Jangka waktu pengajuan refund juga berbeda menurut metode pembayaran dan jenis transaksinya.

Contoh periode yang tercantum pada dokumentasi API Midtrans:

| Metode / jenis transaksi | Jangka waktu refund |
|---|---:|
| ShopeePay JumpApp | 365 hari |
| QRIS ON-US (acquirer dan issuer ShopeePay) | 365 hari |
| QRIS OFF-US (acquirer ShopeePay, issuer lain) | 7 hari |
| Kredivo | 14 hari |
| DANA | 45 hari |
| OVO merchant reguler | 7 hari |
| OVO merchant OTA | 180 hari |
| GoPay QRIS ON-US | 45 hari |
| GoPay QRIS OFF-US | 7 hari |
| GoPay Tokenization | 180 hari |
| GoPay Deeplink | 45 hari |
| Transaksi GoPay lainnya | 180 hari |

Jangka waktu tersebut harus dikonfirmasi kembali berdasarkan metode pembayaran yang benar-benar diaktifkan dan klasifikasi akun merchant.

Artikel bantuan refund Midtrans menjelaskan dukungan secara lebih umum dan menyebutkan bahwa metode yang tidak didukung perlu dikembalikan oleh merchant secara langsung di luar alur provider.

Oleh karena itu, Bite N Byte harus memastikan kelayakan refund setiap metode pembayaran sebelum menjanjikan refund otomatis kepada pengguna.

### 7.2 Refund key dan mekanisme pengulangan request

Refund API menggunakan `refund_key` yang dibuat oleh merchant sebagai identifier unik permintaan refund.

Ketentuan penggunaan:

- Buat refund key unik untuk setiap permintaan refund baru.
- Gunakan kembali key yang sama saat mencoba ulang permintaan refund yang sama.
- Jangan membuat refund key baru hanya untuk mengulangi operasi refund yang sama.
- Buat key baru hanya untuk permintaan refund yang benar-benar berbeda.
- Simpan referensi refund dan informasi respons provider untuk keperluan rekonsiliasi.

Midtrans mendokumentasikan bahwa refund key yang sama dapat digunakan kembali untuk retry hingga tujuh hari sejak percobaan refund pertama. Setelah periode tersebut, key yang sama tidak dapat digunakan kembali untuk retry baru.

Refund API juga menjelaskan bahwa ShopeePay dan OVO saat ini belum mendukung partial refund.

Pemrosesan refund harus tetap asinkron dan idempotent. Record invoice/refund lokal tidak boleh langsung ditandai selesai hanya karena permintaan refund berhasil dikirim.

### 7.3 Notifikasi dan penyelesaian refund

Midtrans mendokumentasikan dua jenis notifikasi refund:

1. Notifikasi awal refund tanpa `bank_confirmed_at`.
2. Notifikasi refund berikutnya yang memuat `bank_confirmed_at`.

Notifikasi kedua yang sudah memuat `bank_confirmed_at` direkomendasikan sebagai konfirmasi bahwa refund telah berhasil dikonfirmasi oleh bank atau provider pembayaran.

Bite N Byte perlu menggunakan informasi tersebut untuk membedakan antara permintaan refund yang baru diterima untuk diproses dan refund yang sudah dikonfirmasi selesai.

Referensi resmi:

- [Midtrans Refund Transactions API](https://docs.midtrans.com/reference/refund-transaction)
- [Cara melakukan refund transaksi](https://docs.midtrans.com/docs/how-can-i-refund-transaction)
- [Midtrans Direct Refund Transaction](https://docs.midtrans.com/reference/direct-refund-transaction)

### 7.4 Schema refund yang sudah tersedia

Tabel `public.payment_invoices` saat ini sudah menyediakan beberapa kolom untuk kebutuhan refund.

| Kolom | Fungsi |
|---|---|
| `refund_status` | Status refund saat ini |
| `refund_reference` | Referensi refund dari provider |
| `refund_requested_at` | Waktu permintaan refund |
| `refunded_at` | Waktu refund berhasil diselesaikan |
| `refund_failure_reason` | Informasi kegagalan refund |

Constraint database saat ini mengizinkan nilai berikut:

| Status database | Keterangan |
|---|---|
| `not_requested` | Belum ada permintaan refund |
| `pending` | Refund sedang diproses |
| `refunded` | Refund ditandai berhasil diselesaikan |
| `failed` | Pemrosesan refund gagal |

Constraint tambahan:

- Jika `refund_status` bukan `not_requested`, maka `payment_status` harus bernilai `paid`.
- Jika `refund_status` bernilai `refunded`, maka `refunded_at` tidak boleh NULL.
- Payment status dan refund status dikelola secara terpisah. Artinya, invoice yang sudah dibayar tetap dapat memiliki refund berstatus pending atau failed.

Istilah berikut dapat digunakan sebagai usulan status workflow aplikasi yang lebih terperinci:

- `refund_requested`
- `refund_pending`
- `refunded`
- `refund_failed`
- `manual_refund_required`

Namun, tidak seluruh istilah tersebut merupakan nilai status database saat ini. Jika ingin disimpan sebagai status terpisah, diperlukan perubahan pada schema dan constraint database.

### 7.5 Dampak terhadap Bite N Byte

Kebutuhan bisnis Bite N Byte adalah mengembalikan pembayaran ketika pembayaran berhasil setelah tanggal mulai promosi terlewati.

Namun, kemampuan refund Midtrans tidak berlaku secara universal untuk seluruh metode pembayaran.

Oleh karena itu:

- Metode pembayaran yang didukung dapat menggunakan Midtrans Refund API apabila kelayakan merchant dan status transaksinya memenuhi ketentuan.
- Transaksi dengan status yang tidak mengizinkan Refund API mungkin perlu menggunakan Cancel API.
- Metode pembayaran yang tidak didukung dapat memerlukan refund manual oleh merchant.
- Invoice harus menyimpan referensi refund dan status pemrosesannya.
- Promosi tidak boleh ditampilkan sebagai promosi yang berhasil diaktifkan ketika aturan pembatalan akibat keterlambatan pembayaran berlaku.
- Kegagalan refund harus dapat diketahui oleh Admin agar dapat ditindaklanjuti.

**Kesimpulan:** refund otomatis memungkinkan untuk metode pembayaran Midtrans tertentu. Namun, fitur tersebut belum dapat dijanjikan untuk seluruh channel sebelum kelayakan merchant, saldo yang tersedia, batasan metode pembayaran, dan prosedur penanganan manual dikonfirmasi.

Implementasi backend menyediakan `GET /api/admin/payments/refund-reviews` untuk antrean kasus late-payment refund `failed` atau `manual_required`, serta `POST /api/admin/payments/refund-reviews/[invoiceId]/retry` untuk retry otomatis oleh Admin pada refund Midtrans berstatus `failed`. Retry memverifikasi status provider terlebih dahulu dan memakai kembali refund key yang sama melalui claim database atomik. Kasus `manual_required` tetap tidak dapat di-retry otomatis. Status `refunded` hanya disimpan setelah provider mengonfirmasi refund yang sama dan mengembalikan `bank_confirmed_at` yang valid.

## 8. Contoh Biaya Transaksi yang Dipublikasikan

Halaman harga Midtrans Indonesia mempublikasikan contoh biaya penerimaan pembayaran berikut.

Nominal pada tabel berikut merupakan contoh tarif publik yang dicocokkan dengan halaman harga pada 15 Desember 2026.

| Metode pembayaran | Contoh biaya yang dipublikasikan |
|---|---:|
| Transfer bank / Virtual Account | IDR 4.000 per transaksi berhasil |
| GoPay | 2% |
| QRIS | 0,7% |
| ShopeePay | 2% |
| DANA | 1,5% |
| OVO | 1,5% |
| Kartu kredit | 2,9% + IDR 2.000 |
| Indomaret | IDR 5.000 per transaksi |
| Alfamart / Alfamidi / DAN+DAN | IDR 5.000 per transaksi |
| Akulaku PayLater | 1,7% |
| Kredivo | 2% |

Nominal tersebut merupakan contoh biaya berdasarkan informasi publik, bukan penawaran harga yang mengikat untuk Bite N Byte.

Biaya aktual dapat berbeda berdasarkan:

- Kategori merchant atau jenis bisnis.
- Metode pembayaran yang diaktifkan.
- Perlakuan pajak.
- Perjanjian dengan merchant.
- Status akun dan ketentuan komersial yang berlaku.

Halaman harga Midtrans juga menjelaskan bahwa biaya berbeda dapat berlaku untuk bisnis gaming dan produk digital.

Tarif yang benar-benar berlaku perlu dikonfirmasi kembali kepada Midtrans ketika proses pendaftaran merchant sebelum digunakan untuk perhitungan bisnis atau informasi kepada pelanggan.

Referensi resmi:

- [Biaya Midtrans Indonesia](https://midtrans.com/id/biaya)

## 9. Keputusan dan Hal yang Masih Perlu Dikonfirmasi

### 9.1 Keputusan yang telah ditetapkan

- [x] Midtrans dipilih sebagai payment gateway untuk arah pengembangan Bite N Byte.
- [x] Midtrans Snap ditetapkan sebagai pendekatan checkout awal yang diprioritaskan.
- [x] Midtrans Sandbox menjadi lingkungan pengujian pembayaran pada tahap pengembangan.
- [x] Fondasi database invoice lokal dan batas pembayaran sudah tersedia.
- [x] Batas waktu pembayaran aplikasi ditetapkan tujuh kali 24 jam sejak invoice diterbitkan.
- [x] Verifikasi notifikasi pembayaran harus dilakukan di sisi server.
- [x] Perubahan status pembayaran dan refund harus dilakukan secara idempotent.
- [x] Refund otomatis merupakan kebutuhan bisnis ketika pembayaran berhasil setelah tanggal mulai promosi, dengan tetap mempertimbangkan kemampuan provider dan prosedur alternatif yang disepakati.

### 9.2 Hal yang masih perlu dikonfirmasi

- [ ] Kelayakan pendaftaran merchant dan dokumen bisnis yang diperlukan.
- [ ] Akses akun Sandbox serta ketersediaan Server Key, Client Key, dan Signature Secret Key.
- [ ] Metode pembayaran yang akan diaktifkan pada rilis pertama.
- [ ] Tarif aktual untuk kategori merchant Bite N Byte.
- [ ] Kelayakan refund, batas waktu refund, dan dukungan partial refund pada setiap metode pembayaran yang diaktifkan.
- [ ] URL callback HTTPS publik untuk pengujian Sandbox.
- [ ] Keputusan akhir antara alur RPC invoice yang sudah tersedia dan pengembangan arsitektur local-invoice-first.
- [ ] Pemetaan Snap token, redirect URL, transaction ID, dan provider invoice reference ke kolom database lokal.
- [ ] Konfigurasi batas waktu invoice lokal dan masa berlaku Snap.
- [ ] Kebijakan ketika pembayaran berhasil setelah tanggal mulai promosi.
- [ ] Alur Admin untuk refund manual atau metode pembayaran yang tidak mendukung refund provider.
- [ ] Strategi rekonsiliasi ketika transaksi provider berhasil dibuat tetapi penyimpanan invoice lokal gagal.
- [ ] Kesepakatan akhir antara P1, P2, dan P3 mengenai proses checkout frontend dan kontrak API.

## 10. Checklist Pengujian Sandbox (Sprint Implementasi Pembayaran Berikutnya)

- [ ] Membuat atau mendapatkan akses akun merchant Midtrans Sandbox.
- [ ] Menyimpan Sandbox Server Key, Client Key, dan Signature Secret Key hanya pada environment atau secret yang sesuai.
- [ ] Memastikan kredensial Sandbox tidak tercampur dengan kredensial Production.
- [ ] Membuat submission promosi yang telah disetujui dengan snapshot harga paket yang tepercaya.
- [ ] Menghasilkan merchant reference/order ID yang unik.
- [ ] Meminta pembuatan transaksi Snap melalui server-side route.
- [ ] Menyimpan respons provider menggunakan pemetaan database invoice yang telah disepakati.
- [ ] Memastikan nominal dan mata uang invoice lokal sesuai dengan snapshot paket promosi.
- [ ] Memastikan `due_at` ditetapkan sebesar `issued_at + 168 hours`.
- [ ] Membuka URL checkout atau integrasi Snap frontend yang telah dipilih.
- [ ] Menguji kondisi pembayaran berhasil, pending, ditolak/gagal, dibatalkan, dan kedaluwarsa sesuai skenario yang tersedia pada simulator.
- [ ] Mengonfigurasi URL notifikasi HTTPS yang dapat diakses secara publik.
- [ ] Menguji signature notifikasi yang valid menggunakan Signature Secret Key.
- [ ] Menolak notifikasi dengan signature tidak valid.
- [ ] Menguji rekonsiliasi melalui Get Status API.
- [ ] Menguji invoice expired yang kemudian dikonfirmasi paid sebelum `due_at`.
- [ ] Menguji kasus BI-SNAP/DANA ketika transaction ID belum tersimpan dan lookup by order ID menghasilkan 404.
- [ ] Menguji penanganan notifikasi duplikat.
- [ ] Memastikan notifikasi berulang tidak mengaktifkan promosi lebih dari satu kali.
- [ ] Menguji penanganan ketidaksesuaian nominal, mata uang, dan order reference.
- [ ] Menguji transisi status pembayaran dan notifikasi status lama yang tidak valid.
- [ ] Menguji masa berlaku Snap token dan instruksi pembayaran secara terpisah dari `due_at` invoice lokal.
- [ ] Menguji pembayaran yang diterima mendekati batas waktu invoice lokal.
- [ ] Menguji pembayaran berhasil setelah tanggal mulai promosi.
- [ ] Menguji pembatalan dan refund untuk setiap metode pembayaran yang diaktifkan dan didukung Sandbox.
- [ ] Menguji retry refund menggunakan `refund_key` yang sama.
- [ ] Menguji penyelesaian refund melalui notifikasi yang memuat `bank_confirmed_at`.
- [ ] Menguji penanganan refund manual untuk metode pembayaran yang tidak didukung.
- [ ] Menguji pemulihan ketika pembuatan transaksi provider berhasil tetapi penyimpanan invoice lokal gagal.
- [ ] Tidak menggunakan kredensial Production atau mengaktifkan pembayaran sungguhan pada Sprint 1.

---

**Status Akhir:**
Implementasi backend pembayaran Midtrans Snap pada P3 telah mencakup:

- Midtrans Snap Client dan Checkout Service.
- API penerbitan dan pembacaan invoice.
- Signature verification.
- Midtrans Get Status API client.
- Webhook handler dan endpoint notifikasi.
- Penyimpanan transaction ID dan metadata status provider melalui migration 013.
- RPC untuk pemrosesan notifikasi secara atomik dan idempotent.
- Payment reconciliation worker yang memeriksa status Midtrans sebelum invoice expired.
- RPC expiry yang mengubah invoice dan submission secara atomik.
- Recovery check untuk invoice expired yang provider status terakhirnya masih berpotensi menjadi paid.
- Internal reconciliation endpoint dan GitHub Actions workflow.
- Automated tests untuk komponen Checkpoint 4 yang terpisah dari hasil regression repository sebelumnya.

Pada 15 Desember 2026, sebelum penambahan Checkpoint 4, 441 automated test repository tercatat berhasil, ESLint berhasil, dan production build berhasil. Untuk Checkpoint 4, pengguna menjalankan 36 test terarah dengan seluruhnya lulus, serta ESLint dan production build berhasil. Untuk Checkpoint 5, pengguna menjalankan 55 test terarah dengan seluruhnya lulus, serta ESLint dan production build berhasil. Hasil tersebut merupakan unit/automated tests dan smoke test API lokal; bukan pengujian transaksi Midtrans Sandbox end-to-end.

Pada project Supabase target yang digunakan selama pengerjaan, migration 013–016 telah diterapkan dan riwayat Local/Remote telah diverifikasi sinkron pada 16 Desember 2026. Migration 017 untuk statistik operasional dan refund review disiapkan sebagai Checkpoint 6 dan masih perlu diterapkan setelah diverifikasi. Environment variable `INTERNAL_PAYMENT_RECONCILIATION_SECRET` pada hosting, repository variable `APP_BASE_URL`, dan repository secret `INTERNAL_PAYMENT_RECONCILIATION_SECRET` harus cocok sebelum scheduler berjalan. Karena itu, implementasi belum dapat dinyatakan siap digunakan untuk transaksi aktual.

Pekerjaan berikutnya meliputi penerapan dan verifikasi migration 017, konfigurasi webhook publik dan GitHub Actions, pengujian transaksi Sandbox, penanganan invoice yang tidak dapat diverifikasi tanpa transaction ID, tindak lanjut refund manual, integrasi checkout frontend, serta notifikasi lifecycle dan stale-price pada Checkpoint 7.
