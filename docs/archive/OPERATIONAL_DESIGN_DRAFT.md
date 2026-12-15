> ARCHIVED: historical draft only. Do not use this file as the current implementation contract. See `../OPERATIONAL_DESIGN.md` for the current status index.

# Bite N Byte — P3 Sprint 1 Operational Backend Design

Status: **Draft untuk review P2/P1**, belum menjadi schema final atau migration aktif.

## 1. Fondasi P2 yang digunakan

Base project yang diperiksa sudah menyediakan:

- Next.js 16.5.1 App Router.
- Supabase JS dan `@supabase/ssr`.
- `lib/supabase/server.js` dan `lib/supabase/client.js`.
- `lib/auth/index.js`: `requireAuth`, `requireAdmin`, `getCurrentUser`, `getUserRole`, `AuthError`.
- `lib/api/response.js`: `jsonOk`, `jsonError`, `authErrorJson`, `readJsonBody`.
- `supabase/migrations/001_initial_schema.sql`.
- `docs/API_CONTRACT.md` dan `docs/INTEGRATION_GUIDE.md`.

P3 wajib memakai helper dan pola tersebut. Jangan membuat client Supabase kedua, sistem auth/role lain, atau format response baru.

## 2. Scope P3

- Submission UMKM: claim, correction, promotion.
- Promotion package dan promotion lifecycle.
- Payment/invoice/deadline/refund.
- Notification event dan payload.
- Attachment bukti klaim/koreksi.
- Statistik operasional pengajuan dan promosi.

P3 tidak memiliki ownership atas `restaurants`, `products`, `categories`, `variant_groups`, `variant_options`, `platform_offers`, auth, maupun role.

## 3. Rancangan model data untuk review

| Tabel yang diusulkan | Tanggung jawab | Relasi utama |
|---|---|---|
| `umkm_submissions` | Data bersama semua jenis pengajuan, pemohon, restoran, status, waktu submit | `auth.users`, `restaurants` |
| `claim_submission_details` | Identitas pemohon, hubungan dengan bisnis, kontak/media sosial | `umkm_submissions` |
| `correction_submission_items` | Satu atau lebih item koreksi dalam satu pengajuan | `umkm_submissions` |
| `promotion_packages` | Paket yang dikelola Admin: nama, harga, durasi, ketentuan | `auth.users` untuk audit |
| `promotion_submission_details` | Paket terpilih, materi, tanggal mulai, snapshot harga/durasi paket | `umkm_submissions`, `promotion_packages` |
| `submission_reviews` | Catatan persetujuan, penolakan, atau permintaan revisi | `umkm_submissions`, `auth.users` |
| `submission_attachments` | Metadata dokumen bukti dan path objek Storage | `umkm_submissions`, `auth.users` |
| `payment_invoices` | Invoice, gateway reference, nominal, deadline, status pembayaran/refund | `umkm_submissions` |
| `promotions` | Periode penayangan promosi dan waktu aktivasi/selesai | `umkm_submissions`, `restaurants` |
| `notifications` | Notifikasi in-app untuk penerima | `auth.users` |

### Catatan desain

- Satu baris `umkm_submissions` menjadi induk untuk satu jenis pengajuan.
- `submission_type` hanya boleh `claim`, `correction`, atau `promotion`.
- `restaurant_id` mengacu ke `public.restaurants` yang sudah dibuat P2. Pengajuan tidak membuat restoran baru.
- Item koreksi disimpan terpisah agar satu pengajuan dapat mengandung banyak koreksi untuk satu bisnis.
- Harga dan durasi paket perlu disalin sebagai snapshot pada detail pengajuan/invoice supaya perubahan paket di kemudian hari tidak mengubah nominal transaksi yang sudah berjalan.
- Catatan review dapat disimpan sebagai histori; layar detail Admin tetap menampilkan versi pengajuan terbaru sesuai README.
- Tabel operasional tidak boleh menduplikasi atau mengambil alih tabel katalog milik P2.

## 4. Status workflow

Nilai berikut memakai kode `snake_case`. Label antarmuka mengikuti istilah Indonesia pada README.

| Kode | Label UI |
|---|---|
| `pending_approval` | Menunggu Persetujuan |
| `revision_requested` | Ditunda |
| `approved` | Disetujui |
| `rejected` | Ditolak |
| `pending_payment` | Menunggu Pembayaran |
| `expired` | Kedaluwarsa |
| `cancelled` | Dibatalkan |

### Claim dan Correction

- `pending_approval` → `approved`, `rejected`, atau `revision_requested`.
- `revision_requested` → `pending_approval` setelah pemohon mengirim ulang.
- `rejected` → `pending_approval` setelah pemohon memperbaiki dan mengirim ulang.

### Promotion submission

- `pending_approval` → `approved`, `rejected`, `revision_requested`, atau `cancelled`.
- `revision_requested` → `pending_approval` setelah dikirim ulang.
- `rejected` → `pending_approval` setelah dikirim ulang.
- `approved` → `pending_payment` ketika instruksi/invoice diterbitkan.
- `pending_payment` → `expired` jika deadline terlewati.
- `pending_payment` → `cancelled` jika pembayaran berhasil setelah tanggal mulai promosi terlewati; proses refund harus dijalankan terpisah dan diverifikasi melalui gateway.

**Belum diputuskan oleh README:** apakah pengguna boleh membatalkan pengajuan promosi saat status `Ditunda`. Karena itu draft workflow belum mengizinkan transisi tersebut.

**Belum diputuskan oleh README:** nama status setelah pembayaran sukses tetapi tanggal mulai belum tiba. Draft ini tidak menambahkan status bisnis baru. Penayangan dapat diturunkan dari pembayaran sukses dan rentang tanggal, tetapi label yang ditampilkan ke pengguna perlu disepakati.

## 5. Aturan pembayaran yang sudah ditetapkan

- Deadline pembayaran = 7 × 24 jam sejak invoice diterbitkan.
- Invoice belum dibayar setelah deadline menjadi `expired`.
- Pembayaran yang berhasil setelah tanggal mulai promosi terlewati harus membatalkan pengajuan dan memicu refund otomatis ke metode pembayaran semula.
- Refund perlu memiliki status teknis sendiri (mis. pending, refunded, failed) agar kegagalan refund dapat ditangani; istilah dan detailnya perlu disepakati sebelum migration final.
- Jangan menganggap semua channel pembayaran mendukung refund otomatis. Validasi dilakukan per provider/channel.

## 6. Kontrak notifikasi awal

| Event | Penerima | Kanal |
|---|---|---|
| `submission.created` | Admin | Webapp dan email |
| `submission.status_changed` | Pemohon | In-app/webapp |
| `promotion.status_changed` | Pemohon | In-app/webapp, jika merupakan perubahan status dari Admin |
| `promotion.payment_expired` | Tidak ada pesan khusus | Status cukup diperbarui di riwayat |
| `catalog.price_update_stale` | Admin | Indikator dashboard dan notifikasi webapp |

Payload awal yang disarankan:

```json
{
  "event": "submission.status_changed",
  "recipientId": "uuid",
  "submissionId": "uuid",
  "submissionType": "claim",
  "status": "revision_requested",
  "title": "Pengajuan memerlukan revisi",
  "body": "Silakan periksa catatan dari Admin.",
  "data": {
    "submissionId": "uuid"
  },
  "createdAt": "2026-12-11T00:00:00.000Z"
}
```

Provider email, mekanisme realtime, retry, dan template final belum dikunci.

## 7. Attachment

Usulan bucket: `umkm-submission-attachments` dengan visibility **private**.

Path object:

```text
{user_id}/{submission_id}/{generated_file_id}.{extension}
```

Ketentuan:
- Metadata file dicatat pada `submission_attachments`.
- Pengguna hanya dapat mengunggah/membaca dokumen milik pengajuannya sendiri.
- Admin dapat membaca dokumen yang diperlukan untuk review.
- Download dilakukan melalui signed URL berumur terbatas atau endpoint server yang memeriksa otorisasi.
- Service role key tidak boleh dikirim ke browser.
- Tipe file dan batas ukuran masih perlu disepakati; jangan menambahkan batas final tanpa keputusan tim.

## 8. Batas implementasi dan ownership

- Endpoint admin memakai `requireAdmin()` dari `@/lib/auth`.
- Endpoint user memakai `requireAuth()` dan selalu mengambil applicant ID dari user terverifikasi, bukan dari body request.
- Response harus menggunakan `jsonOk()`/`jsonError()` dari `@/lib/api/response`.
- Role tidak boleh dipercaya dari client.
- Pengajuan koreksi yang disetujui tidak boleh mengubah tabel katalog langsung dari P3. P3 perlu memanggil service/API katalog milik P2 sesuai kontrak.
- P3 membuat migration operasional terpisah setelah schema direview P2; jangan mengubah `001_initial_schema.sql`.

## 9. File implementasi draft

- `lib/server/submission/constants.js`
- `lib/server/submission/workflow.js`
- `lib/server/promotion/lifecycle.js`
- `lib/server/payment/payment-policy.js`
- `lib/server/notification/events.js`
- `lib/server/storage/attachment-path.js`

File tersebut berupa logika/domain helper tanpa koneksi database, sehingga tidak membutuhkan konfigurasi Supabase baru.
