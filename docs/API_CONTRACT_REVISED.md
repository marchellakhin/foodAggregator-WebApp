# Bite N Byte — P3 API Contract

**Status:** Implemented endpoints + planned endpoints for coordination
**Owner:** Programmer 3 — UMKM & Business Operations
**Last updated:** 16 December 2026

Dokumen ini memisahkan endpoint yang sudah tersedia di backend P3 dari endpoint yang masih direncanakan untuk sprint berikutnya. P1 dapat mengintegrasikan endpoint berstatus **Implemented**. Endpoint berstatus **Planned** belum boleh dianggap tersedia sampai implementasi dan pengujian selesai.

---

## 1. Konvensi umum

### 1.1 Base URL dan session

- Base path: `/api`.
- Endpoint User dan Admin menggunakan cookie session Supabase melalui `@supabase/ssr`.
- Request browser same-origin akan mengirim cookie session secara otomatis.
- Endpoint internal `/api/internal/notifications/dispatch` merupakan pengecualian karena menggunakan Bearer secret untuk autentikasi worker, bukan cookie session.
- Client tidak mengirim `applicantId`, `recipientId`, atau role dari body untuk menentukan kepemilikan/otorisasi. Server mengambil identitas dari session yang sudah diverifikasi.
- Endpoint P3 menggunakan helper auth P2 dan Supabase server client P2.
- Internal email worker menggunakan Supabase service-role client hanya pada lingkungan server-side.
- P3 tidak membuat sistem autentikasi/role terpisah.

### 1.2 Format response

Sukses:

```json
{
  "data": {}
}
```

Error:

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Pesan yang aman ditampilkan"
  }
}
```

`details` dapat muncul pada error hanya jika diperlukan dan tidak berisi informasi sensitif.

### 1.3 Format ID dan waktu

- Semua ID entitas menggunakan UUID.
- Waktu dikirim sebagai ISO 8601 dengan zona waktu/offset dan dinormalisasi backend ke UTC ISO string bila disimpan melalui service terkait.
- Status backend menggunakan `snake_case`; label antarmuka Indonesia dipetakan oleh frontend.
- Nilai uang menggunakan nominal numerik dan kode mata uang ISO, misalnya `IDR`.

### 1.4 Status submission

| Kode API/database | Label UI |
|---|---|
| `pending_approval` | Menunggu Persetujuan |
| `revision_requested` | Ditunda |
| `approved` | Disetujui |
| `rejected` | Ditolak |
| `pending_payment` | Menunggu Pembayaran |
| `expired` | Kedaluwarsa |
| `cancelled` | Dibatalkan |

`pending_payment`, `expired`, dan `cancelled` hanya berlaku untuk submission bertipe `promotion` sesuai constraint database.

---

## 2. Endpoint implemented — Submission

### Hak akses

| Endpoint | Role |
|---|---|
| Membuat Claim | User |
| Membuat Correction | User |
| Membuat Promotion | User |
| Membaca paket promosi aktif | User |
| Daftar submission milik User | User |
| Detail submission | Pemilik submission atau Admin |
| Daftar submission Admin | Admin |

`applicantId` selalu diambil dari session yang sudah diverifikasi, bukan request body atau query parameter.

### 2.1 Membuat pengajuan klaim bisnis

`POST /api/umkm/submissions/claim`

Request JSON:

```json
{
  "restaurantId": "11111111-1111-4111-8111-111111111111",
  "applicantFullName": "Nama Pemohon",
  "applicantPhone": "081234567890",
  "businessRelationship": "Pemilik",
  "socialMediaUrl": "https://instagram.com/namausaha",
  "officialContact": "081234567890",
  "additionalInformation": "Informasi tambahan"
}
```

Wajib:
- `restaurantId`: UUID restoran yang sudah terdaftar di katalog P2.
- `applicantFullName`: string tidak kosong.
- `applicantPhone`: string tidak kosong.
- `businessRelationship`: string tidak kosong.

Opsional:
- `socialMediaUrl`: string atau `null`.
- `officialContact`: string atau `null`.
- `additionalInformation`: string atau `null`.

Backend melakukan trimming pada string dan meneruskan data ke RPC `create_umkm_claim_submission()`.

Response `201`:

```json
{
  "data": {
    "id": "33333333-3333-4333-8333-333333333333",
    "type": "claim",
    "restaurantId": "11111111-1111-4111-8111-111111111111",
    "status": "pending_approval",
    "submittedAt": "2026-12-12T08:00:00.000Z"
  }
}
```

### 2.2 Membuat pengajuan koreksi data

`POST /api/umkm/submissions/correction`

Satu submission dapat berisi satu atau lebih item koreksi, semuanya untuk satu restoran.

Request JSON:

```json
{
  "restaurantId": "11111111-1111-4111-8111-111111111111",
  "items": [
    {
      "fieldKey": "address",
      "fieldLabel": "Alamat",
      "currentValue": "Alamat lama",
      "proposedValue": "Alamat baru",
      "reason": "Alamat bisnis sudah berubah",
      "sortOrder": 0
    }
  ],
  "additionalInformation": "Informasi tambahan"
}
```

Wajib:
- `restaurantId`: UUID.
- `items`: array minimal satu object.
- Setiap item wajib memiliki `fieldKey`, `fieldLabel`, `proposedValue`, dan `reason` sebagai string tidak kosong.

Opsional:
- `currentValue`: string atau `null`.
- `sortOrder`: integer non-negatif; jika tidak dikirim backend menggunakan urutan array.
- `additionalInformation`: string atau `null`.

Response `201`:

```json
{
  "data": {
    "id": "33333333-3333-4333-8333-333333333333",
    "type": "correction",
    "restaurantId": "11111111-1111-4111-8111-111111111111",
    "status": "pending_approval",
    "submittedAt": "2026-12-12T08:00:00.000Z",
    "correctionItemCount": 1
  }
}
```

`correctionItemCount` menunjukkan jumlah item koreksi yang berhasil disimpan.

Semua item koreksi dikirim ke satu RPC `create_umkm_correction_submission()` secara atomik. Jika salah satu item tidak valid, keseluruhan pembuatan submission gagal dan tidak ada submission parsial yang disimpan.

### 2.3 Membuat pengajuan promosi

`POST /api/umkm/submissions/promotion`

Request JSON:

```json
{
  "restaurantId": "11111111-1111-4111-8111-111111111111",
  "packageId": "22222222-2222-4222-8222-222222222222",
  "promotionTitle": "Promo Akhir Tahun",
  "promotionDescription": "Deskripsi singkat promosi",
  "startsAt": "2099-01-01T07:00:00+07:00"
}
```

Wajib:
- `restaurantId`: UUID.
- `packageId`: UUID paket promosi.
- `promotionTitle`: string tidak kosong.
- `startsAt`: string tanggal/waktu ISO 8601 yang valid dan harus berada di masa depan (lebih besar dari waktu database saat request diproses).

Opsional: `promotionDescription` berupa string atau `null`.

**Harga, nama paket, mata uang, dan durasi tidak boleh dikirim sebagai nilai tepercaya dari client.** Backend mengambil paket aktif dari database dan menyimpan snapshot paket ketika submission dibuat melalui RPC `create_umkm_promotion_submission()`.

Response `201`:

```json
{
  "data": {
    "id": "33333333-3333-4333-8333-333333333333",
    "type": "promotion",
    "restaurantId": "11111111-1111-4111-8111-111111111111",
    "status": "pending_approval",
    "submittedAt": "2026-12-12T08:00:00.000Z",
    "promotionPackage": {
      "id": "22222222-2222-4222-8222-222222222222",
      "name": "Paket Promosi",
      "price": 150000,
      "currency": "IDR",
      "durationDays": 7
    }
  }
}
```

### 2.4 Daftar dan detail paket promosi aktif

Endpoint paket promosi hanya dapat diakses User yang sudah login. Paket nonaktif tidak ditampilkan dan diperlakukan sebagai tidak ditemukan pada endpoint detail.

**Daftar paket**

`GET /api/umkm/promotion-packages`

Response `200`:

```json
{
  "data": [
    {
      "id": "22222222-2222-4222-8222-222222222222",
      "name": "Paket Basic",
      "description": "Promosi selama tujuh hari",
      "priceAmount": 50000,
      "currency": "IDR",
      "durationDays": 7,
      "terms": "Berlaku untuk satu restoran."
    }
  ]
}
```

Jika belum ada paket aktif, `data` berupa array kosong.

Daftar diurutkan berdasarkan `created_at` terbaru lebih dahulu.

**Detail paket**

`GET /api/umkm/promotion-packages/[id]`

`id` harus berupa UUID paket. Response `200` menggunakan bentuk objek paket yang sama dengan satu item pada daftar.

ID bukan UUID menghasilkan `400 VALIDATION_ERROR`; paket tidak ditemukan atau nonaktif menghasilkan `404 PROMOTION_PACKAGE_NOT_FOUND`.

Field harga dan durasi dibaca dari database. Client tidak mengirim harga atau durasi sebagai nilai tepercaya ketika membuat pengajuan promosi.

### 2.5 Membaca daftar pengajuan milik User

`GET /api/umkm/submissions?page=1&pageSize=20&type=claim&status=pending_approval`

Akses: hanya User yang sudah login. Daftar selalu dibatasi ke `applicant_id` dari session; client tidak dapat meminta daftar milik User lain.

Query opsional:
- `page`: integer mulai dari 1, default `1`.
- `pageSize`: integer 1–50, default `20`.
- `type`: `claim`, `correction`, atau `promotion`.
- `status`: `pending_approval`, `revision_requested`, `approved`, `rejected`, `pending_payment`, `expired`, atau `cancelled`.

Urutan default: `submitted_at` terbaru lebih dahulu.

Response `200`:

```json
{
  "data": {
    "items": [
      {
        "id": "33333333-3333-4333-8333-333333333333",
        "type": "claim",
        "status": "pending_approval",
        "restaurantId": "11111111-1111-4111-8111-111111111111",
        "restaurant": {
          "id": "11111111-1111-4111-8111-111111111111",
          "name": "Warung Soto Bening",
          "address": "Tembalang, Semarang",
          "imageUrl": null
        },
        "submittedAt": "2026-12-12T08:00:00.000Z",
        "resubmittedAt": null,
        "createdAt": "2026-12-12T08:00:00.000Z",
        "updatedAt": "2026-12-12T08:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 1,
      "totalPages": 1
    }
  }
}
```

Jika belum ada pengajuan, `items` berupa array kosong dan nilai pagination tetap dikirim.

`restaurant` dapat bernilai `null` apabila data restoran tidak dapat dibaca melalui policy katalog; `restaurantId` tetap tersedia.

### 2.6 Membaca detail pengajuan

`GET /api/umkm/submissions/[id]`

Akses:
- Pemilik submission dengan role `user`.
- Admin dengan role `admin`.

User hanya dapat membaca pengajuannya sendiri. Admin dapat membaca submission untuk kebutuhan operasional.

Response `200` berisi field umum submission, `restaurant`, `details`, `correctionApplication`, dan `reviews`.

Bentuk `details` mengikuti tipe pengajuan:

- `details.claim`: `applicantFullName`, `applicantPhone`, `businessRelationship`, `socialMediaUrl`, `officialContact`, dan `additionalInformation`.
- `details.correction`: `additionalInformation` dan array `items` berisi `id`, `fieldKey`, `fieldLabel`, `currentValue`, `proposedValue`, `reason`, serta `sortOrder`.
- `details.promotion`: `package` berisi snapshot `id`, `name`, `priceAmount`, `currency`, `durationDays`, dan `terms`, serta `promotionTitle`, `promotionDescription`, dan `startsAt`.
- `details.promotion.lifecycle`: status lifecycle turunan, ID jadwal promosi, tanggal mulai/akhir, status pembayaran, waktu pembayaran, deadline invoice, dan status refund.

`reviews` berisi `id`, `action`, `note`, dan `reviewedAt`, diurutkan terbaru lebih dahulu.

Aturan pembacaan review:
- User hanya menerima review dengan `visible_to_applicant = true`.
- Admin menerima satu review terbaru pada endpoint detail Admin.
- Catatan review yang tidak visible bagi applicant tidak dikirim melalui endpoint User.

`correctionApplication` hanya berisi informasi penerapan koreksi apabila submission bertipe `correction` dan sudah memiliki `correction_resolution`.

Strukturnya:

```json
{
  "mode": "automatic",
  "status": "applied",
  "appliedAt": "2026-12-13T08:00:00.000Z"
}
```

Kemungkinan status:
- `pending`: koreksi otomatis sudah disetujui, tetapi penerapannya belum tercatat selesai.
- `applied`: koreksi otomatis berhasil diterapkan.
- `manual_update_required`: Admin menetapkan pembaruan katalog dilakukan secara manual.

Jika belum ada resolution, `correctionApplication` bernilai `null`.

Detail paket promosi berasal dari snapshot ketika submission dibuat, bukan dari nilai paket terbaru.

`details.promotion.lifecycle` dihitung dari invoice terverifikasi dan record `promotions`; nilainya tidak disimpan sebagai status baru pada `umkm_submissions.status`. Field yang dikirim:

- `status`: `pending_payment`, `expired`, `payment_failed`, `payment_review_required`, `schedule_missing`, `scheduled`, `active`, `completed`, `cancelled`, `refund_pending`, `refunded`, atau `refund_review_required`.
- `promotionId`: UUID jadwal promosi, atau `null` jika jadwal belum dibuat.
- `startsAt` dan `endsAt`: periode jadwal; `endsAt` bernilai `null` jika jadwal belum tersedia.
- `paymentStatus`, `paidAt`, `dueAt`, dan `refundStatus`: ringkasan status pembayaran tanpa transaction ID maupun payload provider.

`scheduled`, `active`, dan `completed` merupakan status turunan berdasarkan waktu dan record jadwal. Status tersebut tidak mengubah constraint atau nilai `umkm_submissions.status` yang sudah ada. `payment_review_required` digunakan ketika provider terverifikasi menyatakan pembayaran selesai setelah `dueAt`; kondisi ini tidak membuat jadwal promosi otomatis karena aturan refund untuk pembayaran setelah deadline tetapi sebelum tanggal mulai belum ditetapkan.

Contoh response detail Claim:

```json
{
  "data": {
    "id": "33333333-3333-4333-8333-333333333333",
    "type": "claim",
    "status": "revision_requested",
    "restaurantId": "11111111-1111-4111-8111-111111111111",
    "restaurant": {
      "id": "11111111-1111-4111-8111-111111111111",
      "name": "Warung Soto Bening",
      "address": "Tembalang, Semarang",
      "imageUrl": null
    },
    "submittedAt": "2026-12-12T08:00:00.000Z",
    "resubmittedAt": null,
    "createdAt": "2026-12-12T08:00:00.000Z",
    "updatedAt": "2026-12-12T08:00:00.000Z",
    "cancelledAt": null,
    "cancelReason": null,
    "correctionApplication": null,
    "details": {
      "claim": {
        "applicantFullName": "Nama Pemohon",
        "applicantPhone": "081234567890",
        "businessRelationship": "Pemilik",
        "socialMediaUrl": null,
        "officialContact": "081234567890",
        "additionalInformation": null
      }
    },
    "reviews": [
      {
        "id": "44444444-4444-4444-8444-444444444444",
        "action": "request_revision",
        "note": "Mohon unggah bukti kepemilikan.",
        "reviewedAt": "2026-12-13T08:00:00.000Z"
      }
    ]
  }
}
```

Metadata lampiran tetap diambil melalui endpoint Attachment pada bagian 4. Pembacaan detail submission tidak mengembalikan signed URL atau isi file.

### 2.7 Daftar pengajuan untuk Admin

`GET /api/admin/submissions?page=1&pageSize=20&type=claim&status=pending_approval`

Akses: hanya Admin dengan session yang sudah diverifikasi. Request menggunakan Supabase session client dan tetap tunduk pada RLS; `applicantId` tidak dapat ditentukan atau diganti melalui query parameter.

Query opsional:
- `page`: integer mulai dari 1, default `1`.
- `pageSize`: integer 1–50, default `20`.
- `type`: `claim`, `correction`, atau `promotion`. Jika tidak dikirim, daftar mencakup ketiga jenis pengajuan.
- `status`: `pending_approval`, `revision_requested`, `approved`, `rejected`, `pending_payment`, `expired`, atau `cancelled`. Jika tidak dikirim, semua status ditampilkan.

Urutan default: `submitted_at` terbaru lebih dahulu. Filter tanggal dan pencarian teks belum termasuk dalam endpoint Sprint 2 ini.

Response `200`:

```json
{
  "data": {
    "items": [
      {
        "id": "33333333-3333-4333-8333-333333333333",
        "type": "claim",
        "status": "pending_approval",
        "applicantId": "11111111-1111-4111-8111-111111111111",
        "restaurantId": "22222222-2222-4222-8222-222222222222",
        "restaurant": {
          "id": "22222222-2222-4222-8222-222222222222",
          "name": "Warung Soto Bening",
          "address": "Tembalang, Semarang",
          "imageUrl": null
        },
        "submittedAt": "2026-12-12T08:00:00.000Z",
        "resubmittedAt": null,
        "createdAt": "2026-12-12T08:00:00.000Z",
        "updatedAt": "2026-12-12T08:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 1,
      "totalPages": 1
    }
  }
}
```

`applicantId` disertakan sebagai referensi pemohon. Data pribadi pemohon dan detail tiap jenis pengajuan diambil melalui endpoint detail sesuai kebutuhan review; endpoint daftar tidak mengembalikan seluruh data formulir.

### 2.8 Error umum submission

| HTTP | Code | Kondisi |
|---|---|---|
| 400 | `INVALID_JSON` | Request body bukan JSON valid |
| 400 | `VALIDATION_ERROR` | Field wajib, UUID, tanggal, atau item koreksi tidak valid |
| 400 | `INVALID_PAGINATION` | Parameter pagination tidak valid |
| 400 | `INVALID_SUBMISSION_ID` | ID submission bukan UUID valid |
| 400 | `INVALID_SUBMISSION_TYPE` / `INVALID_SUBMISSION_STATUS` | Filter tipe atau status tidak valid |
| 400 | `INVALID_REFERENCE` | Referensi restoran atau paket tidak ditemukan/tidak valid |
| 401 | `UNAUTHENTICATED` | User belum login atau session tidak valid |
| 403 | `FORBIDDEN` | Role tidak diizinkan atau tidak memiliki akses |
| 404 | `SUBMISSION_NOT_FOUND` | Submission tidak ditemukan atau bukan milik User yang meminta |
| 404 | `PROMOTION_PACKAGE_NOT_FOUND` | Paket promosi tidak ditemukan atau nonaktif |
| 409 | `RESTAURANT_ALREADY_VERIFIED` | Restoran sudah memiliki klaim kepemilikan yang disetujui |
| 500 | `SUBMISSION_CREATE_FAILED` | Pembuatan submission gagal karena kesalahan database tak terpetakan |
| 500 | `SUBMISSION_FETCH_FAILED` | Pembacaan daftar/detail submission gagal |
| 500 | `PROMOTION_PACKAGE_QUERY_FAILED` | Query paket promosi gagal |
| 500 | `INTERNAL_ERROR` | Kesalahan server yang tidak terduga |

---

## 3. Endpoint implemented — Notifications

Endpoint notifikasi hanya mengembalikan notifikasi milik user yang sedang login.

Role yang diizinkan: `user` dan `admin`.

### 3.1 Daftar notifikasi

`GET /api/notifications?page=1&pageSize=20`

Query:
- `page`: integer mulai dari 1, default `1`.
- `pageSize`: integer 1–50, default `20`.

Response `200`:

```json
{
  "data": {
    "items": [
      {
        "id": "22222222-2222-4222-8222-222222222222",
        "recipientId": "11111111-1111-4111-8111-111111111111",
        "event": "submission.status_changed",
        "submissionId": "33333333-3333-4333-8333-333333333333",
        "promotionId": null,
        "title": "Status pengajuan UMKM diperbarui",
        "body": "Pengajuan kamu telah disetujui.",
        "data": {
          "status": "approved"
        },
        "isRead": false,
        "readAt": null,
        "createdAt": "2026-12-12T08:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 1
    },
    "unreadCount": 1
  }
}
```

`total` adalah jumlah seluruh notifikasi milik user untuk daftar tersebut. `unreadCount` adalah jumlah seluruh notifikasi milik user yang belum dibaca, tidak hanya item pada halaman aktif.

Daftar diurutkan berdasarkan `created_at` terbaru lebih dahulu.

### 3.2 Menandai notifikasi sebagai dibaca

`PATCH /api/notifications/[id]/read`

- `id`: UUID notifikasi pada path.
- Tidak memerlukan request body.
- Server membatasi update berdasarkan `id` dan `recipient_id` user yang login.
- Client hanya mengubah `is_read`; `read_at` diisi trigger database.

Response `200` menggunakan objek notifikasi yang sama seperti satu item pada endpoint daftar.

### 3.3 Event notifikasi

Konfigurasi event yang didefinisikan pada backend:

| Event | Penerima | Kanal yang didefinisikan | Status producer |
|---|---|---|---|
| `submission.created` | Admin | In-app dan email | Implemented - database trigger |
| `submission.resubmitted` | Admin | In-app dan email | Implemented - database trigger setelah migration `012` |
| `submission.status_changed` | Pemohon | In-app | Implemented - database trigger |
| `promotion.status_changed` | Pemohon | In-app | Producer lifecycle terjadwal melalui migration `018` |
| `catalog.price_update_stale` | Admin | In-app dan indikator dashboard | Consumer P3 tersedia; producer event tetap milik P2 |

Catatan implementasi:

- GET dan PATCH notifikasi sudah tersedia.
- Service `createNotification()` dan `createAdminNotifications()` tersedia sebagai fungsi server-side untuk membuat record notifikasi.
- Kedua service tersebut membutuhkan trusted server-side Supabase service client. Jangan menggunakan browser client atau memperlonggar RLS.
- Event `submission.created` dibuat oleh trigger `AFTER INSERT` pada `public.umkm_submissions`.
- Ketiga RPC pembuatan pengajuan (`claim`, `correction`, dan `promotion`) menghasilkan row baru pada parent table tersebut, sehingga ketiganya menghasilkan notifikasi Admin.
- Trigger membuat notifikasi in-app dan email outbox untuk setiap Admin.
- Email delivery worker memproses event `submission.created` dan `submission.resubmitted` setelah migration `012`.
- Event `submission.status_changed` dibuat oleh trigger `AFTER INSERT` pada `public.submission_reviews`, sehingga hanya terjadi ketika Admin melakukan review.
- Event `submission.status_changed` hanya menghasilkan notifikasi in-app kepada applicant.
- Resubmit memperbarui row submission yang sudah ada, bukan membuat row baru pada `umkm_submissions`. Trigger `submission.resubmitted` yang baru dipasang pada update status/revision yang valid (dari `revision_requested` atau `rejected` menjadi `pending_approval` dengan revision number bertambah satu), lalu membuat notifikasi in-app dan email outbox untuk Admin.
- Pembatalan pengajuan dan perubahan status operasional di luar Admin review juga tidak menghasilkan event `submission.status_changed`.
- Event `promotion.status_changed` diproduksi oleh RPC scheduler P3 untuk status `active` dan `completed`, dengan `event_key` deterministik agar polling tidak membuat notifikasi ganda.
- Event `catalog.price_update_stale` diterima dari P2 berdasarkan `eventKey` dan dicatat sebagai projection alert serta notifikasi in-app Admin. Status pemulihan disinkronkan dari `catalog_stale_alerts.closed_at`; P2 tidak mengirim recovery event.
- Tabel `notification_deliveries` hanya menggunakan kanal `in_app` untuk stale-price. Dashboard membaca daftar alert aktif dari endpoint Admin; tidak ada channel delivery database bernama `dashboard`.

### 3.4 Error notifications

| HTTP | Code | Kondisi |
|---|---|---|
| 400 | `INVALID_PAGINATION` | Parameter pagination tidak valid |
| 400 | `INVALID_NOTIFICATION_ID` | ID notifikasi bukan UUID valid |
| 401 | `UNAUTHENTICATED` | Belum login |
| 403 | `FORBIDDEN` | Role tidak diizinkan |
| 404 | `NOTIFICATION_NOT_FOUND` | Notifikasi tidak ditemukan atau bukan milik user |
| 500 | `NOTIFICATION_FETCH_FAILED` | Gagal mengambil notifikasi |
| 500 | `NOTIFICATION_UNREAD_COUNT_FAILED` | Gagal menghitung notifikasi yang belum dibaca |
| 500 | `NOTIFICATION_UPDATE_FAILED` | Gagal memperbarui notifikasi |
| 500 | `INTERNAL_ERROR` | Kesalahan server tak terduga |

---

## 4. Endpoint implemented — Attachment

Bucket Storage: `umkm-submission-attachments` (private).

Seluruh operasi menggunakan session client dan RLS. Signed URL hanya dibuat setelah metadata attachment dapat dibaca oleh user yang meminta.

### 4.1 Daftar metadata lampiran submission

`GET /api/umkm/submissions/[id]/attachments`

Akses:
- Pemilik submission.
- Admin yang diizinkan oleh RLS.

Response `200`:

```json
{
  "data": {
    "items": [
      {
        "id": "44444444-4444-4444-8444-444444444444",
        "submissionId": "33333333-3333-4333-8333-333333333333",
        "submissionVersion": 1,
        "uploadedBy": "11111111-1111-4111-8111-111111111111",
        "bucketId": "umkm-submission-attachments",
        "originalFileName": "bukti-kepemilikan.pdf",
        "mimeType": "application/pdf",
        "sizeBytes": 102400,
        "createdAt": "2026-12-12T08:00:00.000Z"
      }
    ]
  }
}
```

Aturan pembacaan versi:

- User dapat membaca versi submission saat ini.
- Ketika status `revision_requested` atau `rejected`, User dapat membaca versi draft berikutnya (`revision_number + 1`).
- Admin hanya dapat membaca lampiran dari versi submission yang sedang diajukan (`revision_number`).
- RLS diterapkan pada metadata database dan objek Storage.

### 4.2 Upload lampiran

`POST /api/umkm/submissions/[id]/attachments`

- Content-Type: `multipart/form-data`.
- Nama field file: `file`.
- Hanya role `user` sebagai pemilik submission yang dapat upload.
- Jenis submission yang didukung: `claim` dan `correction`.
- Status yang mengizinkan upload: `pending_approval`, `revision_requested`, dan `rejected`.
- File kosong ditolak.
- Batas ukuran: maksimal 5 MiB (5.242.880 bytes).
- Allow-list: PDF (`application/pdf`), JPEG (`image/jpeg`), dan PNG (`image/png`).
- Ekstensi file, signature awal file, dan MIME type browser (jika tersedia) harus konsisten.
- Batas ukuran dan allow-list diterapkan di handler API; konfigurasi Storage bucket juga membatasi jenis dan ukuran file.

Versi lampiran:
- Setiap lampiran menyimpan `submissionVersion`.
- Saat status `pending_approval`, upload masuk ke versi `revision_number` saat ini.
- Saat status `revision_requested` atau `rejected`, upload pemohon masuk ke versi draft berikutnya (`revision_number + 1`).
- Setelah resubmit berhasil, `revision_number` naik secara atomik dan lampiran draft menjadi lampiran versi aktif.
- Admin tetap hanya dapat membaca lampiran dari versi yang sedang diajukan.
- RLS membatasi metadata dan objek Storage ke versi yang relevan; pemohon tidak dapat mendaftarkan metadata untuk versi lain secara langsung.

Response `201`:

```json
{
  "data": {
    "id": "44444444-4444-4444-8444-444444444444",
    "submissionId": "33333333-3333-4333-8333-333333333333",
    "submissionVersion": 1,
    "uploadedBy": "11111111-1111-4111-8111-111111111111",
    "bucketId": "umkm-submission-attachments",
    "originalFileName": "bukti-kepemilikan.pdf",
    "mimeType": "application/pdf",
    "sizeBytes": 102400,
    "createdAt": "2026-12-12T08:00:00.000Z"
  }
}
```

### 4.3 Membuat tautan download

`GET /api/umkm/attachments/[id]/download`

Akses: pemilik attachment atau Admin yang dapat membaca metadata dan objek berdasarkan RLS.

Response `200`:

```json
{
  "data": {
    "attachment": {
      "id": "44444444-4444-4444-8444-444444444444",
      "submissionId": "33333333-3333-4333-8333-333333333333",
      "submissionVersion": 1,
      "uploadedBy": "11111111-1111-4111-8111-111111111111",
      "bucketId": "umkm-submission-attachments",
      "originalFileName": "bukti-kepemilikan.pdf",
      "mimeType": "application/pdf",
      "sizeBytes": 102400,
      "createdAt": "2026-12-12T08:00:00.000Z"
    },
    "downloadUrl": "https://example.supabase.co/storage/v1/object/sign/...",
    "expiresInSeconds": 300
  }
}
```

Signed URL berlaku selama 300 detik (5 menit). Frontend tidak boleh menyimpan atau memperlakukan URL tersebut sebagai URL permanen.

### 4.4 Error attachment

| HTTP | Code | Kondisi |
|---|---|---|
| 400 | `INVALID_ATTACHMENT_INPUT` | UUID atau metadata attachment tidak valid |
| 400 | `INVALID_ATTACHMENT_FILE` | Field file tidak valid, file kosong, atau nama file tidak tersedia |
| 400 | `INVALID_MULTIPART_FORM_DATA` | Upload bukan multipart form data |
| 401 | `UNAUTHENTICATED` | Belum login |
| 403 | `FORBIDDEN` / `ATTACHMENT_STORAGE_FORBIDDEN` | User tidak memiliki akses |
| 404 | `SUBMISSION_NOT_FOUND` / `ATTACHMENT_NOT_FOUND` / `ATTACHMENT_FILE_NOT_FOUND` | Submission, metadata, atau objek tidak ditemukan |
| 409 | `ATTACHMENT_TYPE_NOT_ALLOWED` | Submission bukan claim/correction |
| 409 | `ATTACHMENT_UPLOAD_NOT_ALLOWED` | Status submission tidak mengizinkan upload |
| 409 | `ATTACHMENT_ALREADY_EXISTS` | Metadata lampiran dengan data yang sama sudah tercatat |
| 409 | `ATTACHMENT_FILE_CONFLICT` | Objek dengan path yang sama sudah ada |
| 413 | `ATTACHMENT_TOO_LARGE` | File melebihi 5 MiB |
| 415 | `ATTACHMENT_TYPE_NOT_ALLOWED` | Ekstensi file tidak didukung |
| 415 | `ATTACHMENT_CONTENT_TYPE_INVALID` | Signature/isi file tidak sesuai tipe yang diizinkan |
| 415 | `ATTACHMENT_MIME_MISMATCH` | Ekstensi, MIME type browser, dan signature file tidak konsisten |
| 500 | `ATTACHMENT_STORAGE_ERROR` | Kegagalan Supabase Storage |
| 500 | `ATTACHMENT_DATABASE_ERROR` | Kegagalan pencatatan metadata database |
| 500 | `INTERNAL_ERROR` | Kesalahan server tak terduga |

---

## 5. Endpoint implemented — Admin package management dan Sprint 3 workflow

### 5.1 Manajemen paket promosi oleh Admin

Semua endpoint pada bagian ini memerlukan role `admin` yang diverifikasi dari session Supabase.

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/api/admin/promotion-packages` | Daftar seluruh paket aktif dan nonaktif |
| POST | `/api/admin/promotion-packages` | Membuat paket aktif |
| PATCH | `/api/admin/promotion-packages/[id]` | Mengedit field paket aktif |
| PATCH | `/api/admin/promotion-packages/[id]/deactivate` | Menonaktifkan paket (soft delete) |

Body create:

```json
{
  "name": "Paket Basic",
  "description": "Promosi untuk satu restoran",
  "priceAmount": 50000,
  "currency": "IDR",
  "durationDays": 7,
  "terms": "Berlaku untuk satu restoran."
}
```

Ketentuan:

- `name`: wajib, string tidak kosong, maksimal 200 karakter.
- `description`: opsional, string atau `null`, maksimal 2.000 karakter.
- `priceAmount`: wajib, angka positif dengan maksimal dua angka desimal.
- `currency`: kode mata uang tiga huruf; default `IDR`.
- `durationDays`: wajib, integer positif.
- `terms`: opsional, string atau `null`, maksimal 5.000 karakter. Default string kosong.

PATCH menerima subset field yang sama dan wajib memiliki minimal satu field.

Paket nonaktif tidak dapat diedit atau diaktifkan kembali melalui endpoint ini.

Deactivate tidak menghapus row: `is_active` menjadi `false`, sehingga snapshot pada pengajuan sebelumnya tetap dapat diaudit.

GET Admin mengembalikan semua paket, termasuk yang nonaktif. Response GET berbentuk:

```json
{
  "data": {
    "items": []
  }
}
```

Item memuat:
- `id`
- `name`
- `description`
- `priceAmount`
- `currency`
- `durationDays`
- `terms`
- `isActive`
- `createdBy`
- `updatedBy`
- `createdAt`
- `updatedAt`

Create mengembalikan `201`; edit/deactivate mengembalikan `200`.

Error umum:
- `400 VALIDATION_ERROR`: data paket tidak valid atau field PATCH tidak tersedia.
- `401 UNAUTHENTICATED`: session tidak valid.
- `403 FORBIDDEN`: bukan Admin.
- `404 PROMOTION_PACKAGE_NOT_FOUND`: paket tidak ditemukan atau sudah nonaktif.
- `409 DUPLICATE_PROMOTION_PACKAGE`: paket dengan data serupa sudah tersedia.
- `500 PROMOTION_PACKAGE_QUERY_FAILED`: query paket gagal.
- `500 PROMOTION_PACKAGE_WRITE_FAILED`: operasi tulis gagal.

### 5.2 Resubmit submission oleh pemilik

`POST /api/umkm/submissions/[id]/resubmit`

Akses: pemilik submission dengan role `user`.

Hanya status `revision_requested` atau `rejected` yang dapat dikirim ulang. Identitas pemilik tidak boleh dikirim di body.

Request JSON memiliki satu properti `details`, dengan bentuk sesuai jenis submission.

**Claim:**

```json
{
  "details": {
    "applicantFullName": "Nama Pemohon",
    "applicantPhone": "081234567890",
    "businessRelationship": "Pemilik",
    "socialMediaUrl": "https://instagram.com/namausaha",
    "officialContact": "081234567890",
    "additionalInformation": "Dokumen sudah diperbarui"
  }
}
```

Field wajib:
- `applicantFullName`
- `applicantPhone`
- `businessRelationship`

Field opsional:
- `socialMediaUrl`
- `officialContact`
- `additionalInformation`

**Correction:**

`details.items` berupa array minimal satu item dengan:
- `fieldKey`
- `fieldLabel`
- `proposedValue`
- `reason`

Field opsional:
- `currentValue`
- `sortOrder`
- `additionalInformation`

`sortOrder` harus berupa integer non-negatif. Jika tidak dikirim, backend menggunakan urutan array.

Contoh:

```json
{
  "details": {
    "additionalInformation": "Alamat bisnis sudah diperbarui",
    "items": [
      {
        "fieldKey": "address",
        "fieldLabel": "Alamat",
        "currentValue": "Alamat lama",
        "proposedValue": "Alamat baru",
        "reason": "Alamat bisnis sudah berubah",
        "sortOrder": 0
      }
    ]
  }
}
```

**Promotion:**

Field wajib:
- `promotionTitle`
- `startsAt`

Field opsional:
- `promotionDescription`

`startsAt` wajib berupa timestamp valid di masa depan. Validasi dilakukan pada service dan database trigger, sehingga request langsung maupun resubmit tidak dapat menyimpan tanggal mulai yang sudah lewat atau sama dengan waktu saat diproses.

Contoh:

```json
{
  "details": {
    "promotionTitle": "Promo Akhir Tahun",
    "promotionDescription": "Deskripsi promosi yang diperbarui",
    "startsAt": "2099-01-01T07:00:00+07:00"
  }
}
```

Paket dan snapshot harga/durasi tidak dapat diganti saat resubmit.

**Alur implementasi:**

Pembaruan detail dan perubahan status menjadi `pending_approval` berlangsung atomik melalui database RPC `resubmit_umkm_submission_with_details()`. Setelah update tersebut, trigger `submission.resubmitted` membuat notifikasi baru untuk setiap Admin pada revision terbaru. Delivery email resubmit ikut masuk ke outbox dan diproses oleh worker.

RPC:
- Memeriksa bahwa submission dimiliki oleh User yang login.
- Memeriksa bahwa status awal adalah `revision_requested` atau `rejected`.
- Memperbarui detail sesuai tipe submission.
- Menambahkan `revision_number`.
- Memperbarui `submitted_at` dan `resubmitted_at`.
- Mengubah status menjadi `pending_approval`.

Response `200`:

```json
{
  "data": {
    "id": "33333333-3333-4333-8333-333333333333",
    "type": "claim",
    "status": "pending_approval",
    "revisionNumber": 2,
    "submittedAt": "2026-12-14T08:00:00.000Z",
    "resubmittedAt": "2026-12-14T08:00:00.000Z"
  }
}
```

**Notifikasi resubmit:**

Resubmit tidak menjalankan ulang `submission.created`. Sebagai gantinya, migration `012` memasang event terpisah `submission.resubmitted` yang menyertakan `revisionNumber` dan `previousStatus`, mencegah duplikasi per Admin/revisi, serta membuat delivery in-app dan email.

### 5.3 Pembatalan pengajuan promosi oleh pemilik

`POST /api/umkm/submissions/[id]/cancel`

Akses: pemilik submission dengan role `user`.

Request JSON:

```json
{
  "reason": "Jadwal promosi berubah"
}
```

Ketentuan:
- `reason` wajib berupa string tidak kosong.
- Panjang maksimal 1.000 karakter.
- Hanya submission bertipe `promotion` yang dapat dibatalkan.
- Status yang dapat dibatalkan: `pending_approval`, `revision_requested`, dan `rejected`.
- Submission yang sudah `approved` tidak dapat dibatalkan melalui endpoint ini.
- User hanya dapat membatalkan pengajuan miliknya sendiri.

Operasi menggunakan RPC `cancel_umkm_promotion_submission()`.

Status menjadi `cancelled`, sedangkan alasan dan waktu pembatalan disimpan untuk riwayat.

Response `200`:

```json
{
  "data": {
    "id": "33333333-3333-4333-8333-333333333333",
    "status": "cancelled",
    "cancelledAt": "2026-12-14T08:00:00.000Z",
    "cancelReason": "Jadwal promosi berubah"
  }
}
```

Error:
- `400 INVALID_SUBMISSION_ID`: ID tidak valid.
- `400 CANCEL_REASON_REQUIRED`: alasan pembatalan tidak diisi.
- `400 VALIDATION_ERROR`: format atau panjang alasan tidak valid.
- `401 UNAUTHENTICATED`: User belum login.
- `403 FORBIDDEN`: bukan pemilik pengajuan.
- `404 SUBMISSION_NOT_FOUND`: submission tidak ditemukan atau tidak dapat dibatalkan.
- `409 INVALID_SUBMISSION_TRANSITION`: status submission tidak memungkinkan pembatalan.

Pembatalan tidak menghasilkan event `submission.status_changed` karena tidak membuat row baru pada `submission_reviews`.

### 5.4 Detail dan review Admin

| Method | Endpoint | Akses | Fungsi |
|---|---|---|---|
| GET | `/api/admin/submissions/[id]` | Admin saja | Detail pengajuan dan review terbaru |
| PATCH | `/api/admin/submissions/[id]/review` | Admin saja | `approve`, `reject`, atau `request_revision` |
| POST | `/api/admin/submissions/[id]/apply-correction` | Admin saja | Retry penerapan koreksi otomatis yang sudah disetujui |

**Request review**

`PATCH /api/admin/submissions/[id]/review`

Request JSON:

```json
{
  "action": "request_revision",
  "note": "Mohon unggah bukti kepemilikan bisnis yang lebih jelas."
}
```

Ketentuan:
- `action` wajib salah satu `approve`, `reject`, atau `request_revision`.
- `note` wajib untuk `reject` dan `request_revision`.
- Pada `approve`, `note` boleh kosong.
- Review hanya dapat dilakukan untuk submission dengan status `pending_approval`.
- Admin identity diambil dari session, bukan request body.

Untuk `approve` pada submission `correction`, `correctionResolution` wajib bernilai `automatic` atau `manual`.

Contoh:

```json
{
  "action": "approve",
  "note": "Alamat bisnis sudah diverifikasi.",
  "correctionResolution": "automatic"
}
```

Pilihan penerapan koreksi:

**1. Manual**

Jika `correctionResolution = manual`:
- Status submission menjadi `approved`.
- Backend mengembalikan `correctionApplication.mode = manual`.
- `correctionApplication.status = manual_update_required`.
- Admin memperbarui katalog secara manual melalui alur Admin yang berlaku.

**2. Automatic**

Jika `correctionResolution = automatic`:
- P3 memvalidasi field koreksi.
- P3 meneruskan perubahan melalui service katalog resmi P2, yaitu `updateRestaurant`.
- P3 tidak melakukan SQL UPDATE langsung ke tabel katalog.
- Setelah perubahan katalog berhasil, RPC `mark_umkm_correction_submission_applied()` mencatat waktu penerapan koreksi.

Field otomatis yang didukung pada implementasi sekarang:

| `fieldKey` | Field katalog |
|---|---|
| `name` | Nama restoran |
| `description` | Deskripsi restoran |
| `address` | Alamat restoran |
| `image_url` | URL gambar restoran |
| `imageUrl` | URL gambar restoran |

Koreksi field menu, produk, varian, atau field lain belum didukung untuk penerapan otomatis. Field tersebut harus menggunakan mode `manual`.

Jika status approval berhasil tetapi penerapan katalog gagal, approval tetap tersimpan. Backend mengembalikan:

```json
{
  "data": {
    "submissionId": "33333333-3333-4333-8333-333333333333",
    "status": "approved",
    "reviewId": "44444444-4444-4444-8444-444444444444",
    "reviewedAt": "2026-12-14T08:00:00.000Z",
    "correctionResolution": "automatic",
    "correctionApplication": {
      "mode": "automatic",
      "status": "pending",
      "retryable": true,
      "errorCode": "CATALOG_CORRECTION_FAILED"
    }
  }
}
```

Admin dapat mencoba ulang melalui:

`POST /api/admin/submissions/[id]/apply-correction`

Endpoint tidak memerlukan request body.

Jika penerapan berhasil, response `200`:

```json
{
  "data": {
    "submissionId": "33333333-3333-4333-8333-333333333333",
    "status": "applied",
    "appliedAt": "2026-12-14T08:00:00.000Z",
    "alreadyApplied": false
  }
}
```

Endpoint retry aman dipanggil ulang. Jika koreksi sudah diterapkan, service mengembalikan `alreadyApplied = true` tanpa menerapkan perubahan yang sama kembali.

**Response review**

Review berhasil mengembalikan:
- `submissionId`
- `status`
- `reviewId`
- `reviewedAt`
- `correctionResolution`

Jika merupakan approval correction, response juga memuat `correctionApplication`.

Catatan review dan visibility:
- Endpoint review saat ini selalu mengirim `p_visible_to_applicant = true` ke RPC database.
- Artinya, catatan review pada endpoint ini ditujukan untuk dilihat oleh applicant.
- Endpoint belum menyediakan request parameter untuk membuat review note tersembunyi.
- Admin detail hanya menampilkan satu review terbaru.
- User detail menampilkan seluruh review yang `visible_to_applicant = true`.

Error review dan correction:

| HTTP | Code | Kondisi |
|---|---|---|
| 400 | `INVALID_SUBMISSION_ID` | ID submission tidak valid |
| 400 | `INVALID_REVIEW_ACTION` | Action tidak dikenal |
| 400 | `REVIEW_NOTE_REQUIRED` | Note wajib tidak diisi |
| 400 | `CORRECTION_RESOLUTION_REQUIRED` | Approval correction membutuhkan mode penerapan |
| 400 | `INVALID_CORRECTION_RESOLUTION` | Mode penerapan tidak valid atau tidak sesuai action |
| 401 | `UNAUTHENTICATED` | Admin belum login |
| 403 | `FORBIDDEN` | Role bukan Admin |
| 404 | `SUBMISSION_NOT_FOUND` | Submission tidak ditemukan |
| 409 | `INVALID_SUBMISSION_TRANSITION` | Status submission tidak memungkinkan review |
| 409 | `CORRECTION_NOT_APPROVED` | Koreksi belum disetujui |
| 409 | `CORRECTION_MANUAL_ONLY` | Pengajuan ditetapkan untuk pembaruan manual |
| 409 | `CORRECTION_ITEMS_NOT_FOUND` | Tidak ada item koreksi |
| 422 | `CORRECTION_FIELD_NOT_SUPPORTED` | Field tidak didukung penerapan otomatis |
| 422 | `DUPLICATE_CORRECTION_FIELD` | Field yang sama diajukan lebih dari sekali |
| 422 | `CORRECTION_FIELD_INVALID` | Nilai koreksi tidak valid |
| 500 | `INTERNAL_ERROR` | Kesalahan server tak terduga |

### 5.5 Worker email notifikasi Admin (internal)

`POST /api/internal/notifications/dispatch`

Endpoint ini bukan endpoint browser dan tidak menggunakan session User/Admin.

Akses hanya dengan header:

`Authorization: Bearer <INTERNAL_NOTIFICATION_DISPATCH_SECRET>`

Worker mengambil delivery email pending dari `notification_deliveries` menggunakan Supabase service-role client.

Alamat email penerima diambil melalui RPC database dengan join ke `auth.users`, berdasarkan `recipient_id` pada notifikasi.

Email dikirim melalui Resend.

**Komponen implementasi:**

| File | Fungsi |
|---|---|
| `lib/supabase/service.js` | Membuat service-role Supabase client |
| `lib/server/notification/email.adapter.js` | Adapter Resend |
| `lib/server/notification/email-delivery.service.js` | Proses claim, send, completion, failure, dan retry |
| `app/api/internal/notifications/dispatch/route.js` | Internal dispatch endpoint |
| `supabase/migrations/011_notification_email_worker.sql` | Lease, retry scheduling, dan RPC worker awal |
| `supabase/migrations/012_p3_sprint3_integration_completion.sql` | Menambahkan event resubmit, validasi tanggal promosi, dan status verifikasi restoran publik |

Setelah migration `012` diterapkan, worker memproses event `submission.created` dan `submission.resubmitted`. Event email lain yang belum didukung akan diubah menjadi `skipped`, sedangkan delivery yang tidak memiliki alamat email penerima akan diubah menjadi `failed`.

**Konfigurasi server wajib:**

```env
NEXT_PUBLIC_SUPABASE_URL=
SUPABASE_SECRET_KEY=
RESEND_API_KEY=
RESEND_FROM_EMAIL=
INTERNAL_NOTIFICATION_DISPATCH_SECRET=
```

`NEXT_PUBLIC_SITE_URL` tersedia pada konfigurasi aplikasi, tetapi tidak digunakan untuk membangun isi email oleh worker saat ini.

**Parameter worker:**

| Parameter | Nilai |
|---|---:|
| Batch size | 10 delivery |
| Lease duration | 120 detik |
| Maximum attempts | 5 |
| Maximum endpoint duration | 60 detik |

**Alur worker:**

1. Request masuk dan diverifikasi menggunakan Bearer secret.
2. Endpoint memeriksa konfigurasi Supabase dan Resend.
3. Worker memanggil `claim_notification_email_deliveries()`.
4. Database mengambil delivery pending secara atomik menggunakan `FOR UPDATE SKIP LOCKED`.
5. Delivery mendapat lease token, lease expiration, peningkatan `attempt_count`, dan `last_attempt_at`.
6. Worker mengambil email penerima, subject, dan body dari hasil claim.
7. Email dikirim melalui Resend.
8. Jika berhasil, worker memanggil `complete_notification_email_delivery()`.
9. Jika gagal, worker memanggil `fail_notification_email_delivery()` untuk menentukan retry atau permanent failure.

**Retry dan idempotency:**

- Retry menggunakan exponential backoff 30, 60, 120, dan 240 detik.
- Setelah percobaan kelima gagal, delivery menjadi `failed`.
- Provider error yang bersifat non-retryable langsung diproses sebagai kegagalan permanen.
- Worker memakai idempotency key deterministik berdasarkan delivery ID:

`notification-delivery-<delivery_id>`

- Key yang sama digunakan ketika delivery dicoba kembali.
- Resend mendukung idempotency key dengan masa penyimpanan 24 jam dan payload retry yang sama.
- Tidak ada mekanisme cutoff retry 23 jam yang diterapkan pada kode worker saat ini.

Jika provider sudah menerima email tetapi RPC completion gagal, worker mencatat kondisi tersebut sebagai `leaseLost`. Lease yang kedaluwarsa memungkinkan delivery diambil kembali oleh worker. Key idempotency yang sama digunakan pada pengiriman ulang.

**Response `200`:**

```json
{
  "data": {
    "status": "completed",
    "processedAt": "2026-12-14T08:00:00.000Z",
    "claimed": 1,
    "delivered": 1,
    "retryScheduled": 0,
    "permanentlyFailed": 0,
    "leaseLost": 0,
    "errors": []
  }
}
```

**Error response:**

| HTTP | Code | Kondisi |
|---|---|---|
| 401 | `UNAUTHORIZED` | Bearer secret tidak valid |
| 503 | `DISPATCH_NOT_CONFIGURED` | Internal dispatch secret belum dikonfigurasi |
| 503 | `EMAIL_WORKER_NOT_CONFIGURED` | Konfigurasi Supabase atau Resend belum lengkap |
| 500 | `EMAIL_DISPATCH_FAILED` | Kesalahan tidak terduga pada worker |

Error dari email adapter dan delivery service juga dapat dikembalikan dengan status dan code sesuai error yang terjadi.

Repository menyediakan scheduler GitHub Actions pada `.github/workflows/dispatch-umkm-notifications.yml`. Workflow berjalan setiap lima menit (UTC) dan juga dapat dijalankan manual melalui `workflow_dispatch`. Untuk mengaktifkannya, atur Repository Variable `APP_BASE_URL` ke URL deployment HTTPS, lalu atur Repository Secret `INTERNAL_NOTIFICATION_DISPATCH_SECRET` dengan nilai yang sama seperti environment variable deployment. Workflow terjadwal berjalan dari default branch repository; pastikan GitHub Actions diizinkan pada repository dan workflow sudah masuk ke default branch. GitHub Actions dapat menunda jadwal saat beban tinggi, sehingga interval lima menit bukan jaminan SLA atau waktu pengiriman. Selama development lokal, endpoint tetap dapat dipanggil manual menggunakan PowerShell seperti dijelaskan pada `docs/NOTIFICATION_EVENT_INTEGRATION.md`.

Tanpa konfigurasi provider dan secret yang valid, endpoint mengembalikan error dan tidak mengklaim email telah terkirim.


### 5.6 Invoice, payment, refund, dan statistik — Sprint 4

Implementasi backend pembayaran promosi menggunakan Midtrans Snap mencakup penerbitan invoice, webhook, verifikasi signature, pemeriksaan status transaksi melalui Get Status API, rekonsiliasi dan expiry terjadwal, penanganan late payment, serta pembuatan jadwal promosi setelah pembayaran terverifikasi. P3 juga menyediakan statistik operasional, antrean refund review, dan aksi retry otomatis oleh Admin untuk refund Midtrans yang gagal. Integrasi checkout frontend dan pengujian transaksi Midtrans Sandbox end-to-end tetap harus diverifikasi.

| Method | Endpoint | Akses | Status | Fungsi |
|---|---|---|---|---|
| POST | `/api/admin/submissions/[id]/invoice` | Admin | Implemented | Membuat transaksi Snap dan menerbitkan invoice |
| GET | `/api/umkm/submissions/[id]/invoice` | Pemilik | Implemented | Membaca invoice milik submission sendiri |
| POST | `/api/payments/midtrans/webhook` | Provider Midtrans | Implemented | Menerima, memverifikasi, dan memproses notifikasi pembayaran |
| GET | `/api/admin/operational/stats` | Admin | Implemented | Statistik jumlah promosi aktif dan jumlah pengajuan menurut status |
| GET | `/api/admin/payments/refund-reviews` | Admin | Implemented | Antrean refund late payment yang gagal atau membutuhkan penanganan manual |
| POST | `/api/admin/payments/refund-reviews/[invoiceId]/retry` | Admin | Implemented | Memverifikasi status Midtrans lalu retry refund gagal dengan refund key yang sama dan claim idempotent |

**Provider:** Midtrans dengan pendekatan Snap.

#### 5.6.1 Statistik operasional P3

`GET /api/admin/operational/stats` hanya dapat diakses Admin dengan session terverifikasi. Endpoint memakai service-role RPC di server untuk menghitung agregat tanpa mengirim seluruh baris submission ke aplikasi. Statistik P3 hanya mencakup domain operasional; jumlah pengguna, restoran, dan menu tetap disediakan P2.

Contoh response sukses:

```json
{
  "data": {
    "activePromotions": 2,
    "totalSubmissions": 5,
    "submissionsByStatus": [
      { "status": "pending_approval", "count": 1 },
      { "status": "revision_requested", "count": 0 },
      { "status": "approved", "count": 2 },
      { "status": "rejected", "count": 0 },
      { "status": "pending_payment", "count": 1 },
      { "status": "expired", "count": 1 },
      { "status": "cancelled", "count": 0 }
    ],
    "generatedAt": "2026-12-16T07:00:00.000Z"
  }
}
```

`activePromotions` menggunakan kriteria kelayakan yang sama dengan Explore feed: periode sedang berjalan, restoran aktif, invoice paid tepat waktu, tidak direfund, dan tidak memiliki late-payment action. `submissionsByStatus` mengembalikan seluruh status database termasuk nilai nol agar dashboard dapat menampilkan kategori secara konsisten.

#### 5.6.2 Antrean refund review dan retry oleh Admin

`GET /api/admin/payments/refund-reviews?page=1&pageSize=20` hanya dapat diakses Admin. Endpoint ini menampilkan late-payment refund action dengan status `failed` atau `manual_required`, termasuk action `manual_refund` yang tidak dapat dijalankan otomatis. Setiap item memiliki `canRetry`; nilainya hanya `true` untuk action `refund` dengan `late_payment_action_status = failed` dan `refund_status = failed`.

Response berisi ringkasan invoice, submission, restoran, nominal, metode pembayaran, status refund/action, alasan kegagalan yang telah disanitasi, waktu permintaan, jumlah percobaan, dan `canRetry`. Data rahasia provider seperti raw payload, transaction ID, refund key, dan credential tidak dikembalikan. Pagination dibatasi pada `pageSize` 1–50. Response memakai `data.items` dan `data.pagination` (`page`, `pageSize`, `total`, `totalPages`).

`POST /api/admin/payments/refund-reviews/[invoiceId]/retry` hanya dapat diakses Admin dan tidak menerima nominal, transaction ID, atau refund key dari browser. Backend mengambil invoice berdasarkan `invoiceId`, mengambil status terbaru melalui Midtrans Get Status API, lalu memverifikasi merchant, order ID, transaction ID, gross amount, currency, dan payment type terhadap invoice. Hanya action refund Midtrans berstatus `failed` yang dapat dicoba ulang. Status `manual_required`, `manual_refund`, `processing`, `submitted`, dan `unknown` tidak dapat dipaksa retry melalui endpoint ini.

Sebelum meminta refund, backend menjalankan RPC `claim_admin_late_promotion_refund_retry(UUID, UUID)`. RPC memeriksa role Admin lagi pada database, mengunci invoice, memeriksa konsistensi referensi, mencatat Admin dan waktu retry terakhir, menaikkan attempt count, serta memberikan lease 60 detik. Jika request bersamaan datang, hanya satu request yang mendapat lease. Retry selalu memakai `refund_reference` yang sama sebagai Midtrans `refund_key`; backend tidak membuat key baru. Retry baru untuk transaksi yang masih `settlement` tetap dibatasi oleh jendela tujuh hari sejak percobaan refund pertama.

Respons `submitted` hanya berarti permintaan refund diterima untuk diproses oleh provider, bukan bukti dana sudah dikembalikan. Status `refunded` hanya disimpan setelah Get Status API mengembalikan refund dengan refund key dan nominal penuh yang cocok serta `bank_confirmed_at` valid. Jika status provider sudah menunjukkan refund yang sama, endpoint hanya merekonsiliasi hasil tersebut tanpa mengirim refund baru. Jika status belum dapat diverifikasi, backend tidak mengirim permintaan refund. Kasus `manual_required` tetap membutuhkan pemeriksaan operasional di luar retry otomatis.

#### 5.6.3 Penerbitan invoice oleh Admin

`POST /api/admin/submissions/[id]/invoice`

Akses:
- Hanya Admin yang sudah login.
- Role diperiksa menggunakan `getAdminContext()`.
- Submission harus bertipe `promotion` dan berstatus `approved`.
- Harga dan mata uang berasal dari snapshot paket promosi database.
- Mata uang yang didukung implementasi checkout saat ini adalah `IDR`.

Request menggunakan submission UUID pada path dan tidak memerlukan nominal pembayaran dari client.

Backend menjalankan proses berikut:

1. Memverifikasi session dan role Admin.
2. Mengambil detail submission dan snapshot paket promosi.
3. Memeriksa apakah invoice sebelumnya sudah tersedia.
4. Membuat order reference yang deterministik berdasarkan submission ID.
5. Meminta transaksi Midtrans Snap menggunakan Server Key.
6. Mengirim Snap token, URL checkout, dan external reference ke RPC database.
7. RPC menerbitkan invoice dan mengubah status submission menjadi `pending_payment`.
8. Mengembalikan informasi invoice kepada Admin.

Format external reference:

`BNB-PROMO-{submissionUUID}`

Nilai yang sama digunakan sebagai Midtrans order ID dan Idempotency-Key.

Response `200`:

```json
{
  "data": {
    "invoiceId": "33333333-3333-4333-8333-333333333333",
    "submissionId": "22222222-2222-4222-8222-222222222222",
    "provider": "midtrans",
    "amount": 125000,
    "currency": "IDR",
    "paymentUrl": "https://app.sandbox.midtrans.com/snap/v2/vtweb/example",
    "paymentStatus": "pending",
    "issuedAt": "2026-12-15T10:00:00.000Z",
    "dueAt": "2026-12-22T10:00:00.000Z"
  }
}
```

#### 5.6.4 Membaca invoice oleh pemilik

`GET /api/umkm/submissions/[id]/invoice`

Akses:
- User harus sudah login.
- Submission harus merupakan milik User yang sedang login.
- Submission harus bertipe `promotion`.

Endpoint menggunakan session User dan membatasi pembacaan melalui applicant ID serta RLS database.

Informasi yang diberikan:

- `invoiceId`
- `submissionId`
- `provider`
- `amount`
- `currency`
- `paymentUrl`
- `paymentStatus`
- `issuedAt`
- `dueAt`
- `paidAt`
- `expiredAt`
- `refundStatus`
- `refundedAt`

Payment URL hanya diberikan ketika status pembayaran `pending` dan deadline lokal belum terlewati.

Endpoint tidak mengirim Snap token, external reference, transaction ID, atau provider payload kepada browser.

Response sukses menggunakan format umum `{"data": {...}}`.

#### 5.6.5 Implementasi Midtrans Client

File utama:

`lib/server/payment/midtrans-client.js`

Fungsi utama:

`createSnapTransaction()`

Implementasi mencakup:

- Pemilihan Sandbox atau Production berdasarkan environment.
- Basic Authentication menggunakan Server Key.
- Validasi order ID.
- Validasi Idempotency-Key.
- Validasi gross amount dan item details.
- Normalisasi customer details.
- Pengaturan expiry transaksi tujuh hari.
- Pengaturan page expiry tujuh hari.
- Timeout request.
- Validasi Snap token.
- Validasi redirect URL berdasarkan host environment.
- Penanganan network error, provider error, dan hasil transaksi yang belum dapat dipastikan.

#### 5.6.6 Implementasi Checkout Service

File utama:

`lib/server/payment/checkout.service.js`

Fungsi utama:

`createPromotionCheckout()`

Tanggung jawab service:

- Memastikan submission siap diterbitkan invoice.
- Menggunakan harga snapshot, bukan nominal dari client.
- Mencegah penerbitan checkout berulang untuk invoice yang sudah lengkap.
- Menggunakan external reference yang konsisten.
- Menggunakan session client untuk RPC yang membutuhkan identitas Admin.
- Menggunakan service-role client hanya pada operasi database internal setelah pemeriksaan akses submission.
- Memeriksa invoice yang sudah tersedia.
- Menangani hasil RPC yang ambigu.
- Menandai kondisi yang membutuhkan rekonsiliasi tanpa membuat transaksi baru secara sembarangan.

#### 5.6.7 Pemetaan field invoice dan Midtrans

Migration `002_operational_schema.sql` belum memiliki kolom khusus `snap_token` dan `transaction_id`.

Pemetaan yang digunakan oleh implementasi awal:

| Field database | Nilai |
|---|---|
| `provider` | `midtrans` |
| `provider_invoice_id` | Snap token |
| `external_reference` | Midtrans order ID |
| `payment_url` | Snap redirect URL |
| `amount` | Harga snapshot paket |
| `currency` | `IDR` |
| `payment_status` | `pending` setelah invoice diterbitkan |

`transaction_id` belum disimpan karena pembuatan transaksi Snap belum menghasilkan informasi transaction ID untuk dipersistenkan melalui implementasi client saat ini.

Pemetaan Snap token pada `provider_invoice_id` merupakan pemanfaatan kolom yang sudah ada. Kebutuhan penyimpanan transaction ID dan metadata rekonsiliasi perlu dilengkapi pada tahap webhook dan integrasi status transaksi.

#### 5.6.8 Fondasi database invoice

Tabel `public.payment_invoices` sudah tersedia melalui migration `002_operational_schema.sql`.

Status pembayaran:

- `pending`
- `paid`
- `expired`
- `failed`
- `cancelled`

Status refund:

- `not_requested`
- `pending`
- `refunded`
- `failed`

RPC penerbitan invoice:

`issue_umkm_promotion_invoice(p_submission_id, p_provider, p_provider_invoice_id, p_external_reference, p_payment_url)`

RPC:
- Memastikan pemanggil memiliki role Admin.
- Memastikan submission bertipe `promotion`.
- Memastikan status submission `approved`.
- Mengambil nominal dan mata uang dari snapshot paket.
- Menyimpan invoice.
- Mengubah status submission menjadi `pending_payment`.
- Mengembalikan data invoice.

Urutan provider-first pada RPC tetap digunakan oleh implementasi saat ini.

#### 5.6.9 Batas waktu pembayaran dan rekonsiliasi otomatis

Trigger `set_p3_payment_due_at()` menetapkan:

`due_at = issued_at + 168 hours`

Implementasi Midtrans Client juga mengirim expiry transaksi dan page expiry selama tujuh hari. Batas waktu invoice lokal tetap menjadi acuan aplikasi.

Migration `015_payment_invoice_expiry.sql` menambahkan:

- Trigger `sync_p3_promotion_submission_payment_status()` untuk menyinkronkan status invoice dan submission promosi.
- Kolom `provider_last_checked_at` untuk mencatat pemeriksaan status provider terakhir dan mengatur rotasi pemeriksaan ulang (maksimal satu lookup setiap 15 menit per invoice).
- RPC `expire_due_promotion_invoices(UUID[])` yang hanya dapat dipanggil service role dan hanya meng-expire invoice pending yang sudah melewati `due_at`.

Sebelum invoice di-expire, worker wajib memeriksa status transaksi terbaru menggunakan Midtrans Get Status API. Hanya transaksi yang terverifikasi masih pending atau yang tidak ditemukan ketika lookup menggunakan transaction ID tersimpan yang dapat diteruskan ke RPC expiry. Kegagalan jaringan/provider tidak dianggap sebagai bukti bahwa transaksi belum dibayar.

Invoice lokal yang sudah `expired`, tetapi status provider terakhir masih `pending`, `authorize`, atau `capture`, tetap diperiksa ulang. Hal ini memungkinkan pembayaran yang sebenarnya terjadi sebelum `due_at` dipulihkan menjadi `paid` ketika webhook terlambat atau tidak diterima. Jika `paid_at <= due_at`, trigger mengembalikan submission promosi ke `pending_payment`; jika pembayaran terjadi setelah deadline, submission tetap `expired`.

**Batasan lookup Midtrans:** ketika `transaction_id` belum tersimpan, worker mencoba lookup berdasarkan `external_reference`/order ID. Namun, Midtrans menyatakan lookup order ID tidak berlaku untuk BI-SNAP dan DANA. Karena itu, respons 404 pada kondisi tanpa transaction ID tidak cukup untuk menandai invoice expired. Kasus tersebut dilaporkan sebagai `unresolvedWithoutTransactionId` dan memerlukan pemeriksaan lanjutan; status transaksi tidak boleh ditebak.

Endpoint internal:

`POST /api/internal/payments/reconcile` (GET tetap didukung untuk kompatibilitas)

Endpoint memerlukan header `Authorization: Bearer INTERNAL_PAYMENT_RECONCILIATION_SECRET`. Handler menjalankan rekonsiliasi invoice overdue dalam batch empat invoice dan late-payment recovery dalam batch dua invoice agar pemrosesan tetap berada dalam batas durasi route. Workflow `.github/workflows/reconcile-promotion-payments.yml` memanggil endpoint setiap lima menit (UTC) dan dapat dijalankan manual melalui GitHub Actions.

Scheduler tidak membuat notifikasi khusus kepada User saat invoice kedaluwarsa, sesuai ketentuan Sprint Plan. Kode dan migration sudah disiapkan; deployment migration, environment variable `INTERNAL_PAYMENT_RECONCILIATION_SECRET` pada hosting aplikasi, repository variable `APP_BASE_URL`, dan repository secret bernama sama tetap perlu disiapkan sebelum scheduler aktif di lingkungan aplikasi.

#### 5.6.10 Implementasi Webhook Midtrans

Endpoint:

`POST /api/payments/midtrans/webhook`

Komponen implementasi:

- `app/api/payments/midtrans/webhook/route.js`
- `lib/server/payment/midtrans-webhook-route-handler.js`
- `lib/server/payment/midtrans-webhook.service.js`
- `lib/server/payment/midtrans-signature.js`
- `lib/server/payment/midtrans-status-client.js`
- `supabase/migrations/013_midtrans_webhook.sql`

Alur pemrosesan:

1. Menerima notifikasi HTTP POST dari Midtrans.
2. Memvalidasi struktur payload dan signature menggunakan Signature Secret Key.
3. Memeriksa Merchant ID sesuai environment.
4. Meminta status transaksi terbaru melalui Midtrans Get Status API.
5. Mencocokkan order ID, transaction ID, nominal, currency, dan Merchant ID.
6. Memproses status transaksi berdasarkan hasil verifikasi provider.
7. Memanggil RPC `process_midtrans_payment_notification()` menggunakan Service Role.
8. Memperbarui status invoice secara atomik dengan penguncian baris dan perlindungan idempotensi.

Migration `013_midtrans_webhook.sql` menambahkan metadata transaction ID dan status provider serta RPC untuk pemrosesan notifikasi. Pada project Supabase target yang digunakan selama pengerjaan Sprint 4, migration 013–016 telah diterapkan dan riwayat migration Local/Remote telah diverifikasi sinkron sampai versi 016 pada 16 Desember 2026. Migration 017 menambahkan agregat statistik operasional dan antrean refund review, dan masih perlu diterapkan pada Supabase.

Environment variable yang digunakan:

- `MIDTRANS_MERCHANT_ID`
- `MIDTRANS_SIGNATURE_SECRET_KEY`
- `MIDTRANS_PREVIOUS_SIGNATURE_SECRET_KEY` (opsional untuk rotasi key)
- `MIDTRANS_SERVER_KEY`
- `MIDTRANS_ENVIRONMENT`

Respons endpoint:

| Kondisi | HTTP |
|---|---:|
| Berhasil diproses, duplikat, atau stale | 200 |
| Payload tidak valid | 400 |
| Kesalahan konfigurasi server | 500 |
| Gangguan provider atau database yang dapat dicoba ulang | 503 |

Setelah status transaksi terverifikasi dan invoice diperbarui, webhook juga memanggil `processLatePromotionPaymentAction()` untuk menyiapkan tindakan Cancel/Refund jika pembayaran terkonfirmasi setelah tanggal mulai promosi. Migration 016 membuat satu record jadwal promosi dari snapshot submission saat invoice memenuhi syarat; Explore membaca promosi aktif melalui RPC `get_active_promotion_feed()`. Status scheduled/active/completed diturunkan dari jadwal dan waktu, bukan ditambahkan sebagai nilai baru pada `umkm_submissions.status`.

#### 5.6.11 Batas pekerjaan Sprint 4 yang tersisa

Pekerjaan integrasi dan operasional yang masih perlu diverifikasi:

- Integrasi checkout pada frontend.
- Pengujian transaksi Midtrans Sandbox end-to-end, termasuk callback, retry, Cancel, Refund, dan konfirmasi `bank_confirmed_at`.
- Konfigurasi URL webhook publik untuk Midtrans Sandbox.
- Aktivasi workflow rekonsiliasi terjadwal melalui repository variable `APP_BASE_URL` dan secret `INTERNAL_PAYMENT_RECONCILIATION_SECRET`.
- Penanganan operasional untuk invoice BI-SNAP/DANA yang tidak dapat diverifikasi karena transaction ID belum tersedia.
- Tindak lanjut operasional untuk kasus `manual_required`/`manual_refund` yang memang tidak memenuhi syarat retry otomatis.
- Penerapan dan verifikasi migration 017 untuk statistik operasional dan refund review pada Supabase target.
- Penerapan dan verifikasi migration 021 untuk Admin refund retry pada Supabase target.
- Integrasi event stale-price P2 serta producer notifikasi lifecycle pada Checkpoint 7.

#### 5.6.12 Pengujian otomatis yang sudah tersedia

File pengujian pembayaran:

- `tests/midtrans-client.test.mjs`
- `tests/payment-checkout.service.test.mjs`
- `tests/payment-invoice-routes.test.mjs`
- `tests/midtrans-signature.test.mjs`
- `tests/midtrans-status-client.test.mjs`
- `tests/midtrans-webhook.service.test.mjs`
- `tests/midtrans-webhook-route.test.mjs`
- `tests/midtrans-webhook.migration.test.mjs`
- `tests/payment-expiry.migration.test.mjs`
- `tests/payment-reconciliation-worker.test.mjs`
- `tests/payment-reconciliation-route-handler.test.mjs`

Hasil pemeriksaan terakhir pada 15 Desember 2026 (sebelum Checkpoint 4) tidak mencakup test baru pada daftar di atas:

| Komponen | Hasil |
|---|---:|
| Total automated test repository | 441 passed |
| Failed test | 0 |
| ESLint | Passed |
| Production build | Passed |
| Git diff check | Passed |
| Midtrans Sandbox end-to-end | Belum diuji |
| Migration 013–016 pada Supabase | Applied dan Local/Remote tersinkron pada project target per 16 Desember 2026; migration 017 merupakan Checkpoint 6 dan belum diterapkan |

---

## 6. Batasan dan keputusan yang masih terbuka

1. Bentuk final payload/response dan kebutuhan filter tanggal/pencarian daftar submission tetap perlu disepakati dengan P1. Endpoint daftar submission saat ini hanya mendukung pagination, filter tipe, dan filter status.
2. Pembatalan promotion submission saat `revision_requested` atau `rejected` sudah diizinkan, selama belum pernah disetujui.
3. Label/status UI untuk promosi yang sudah dibayar sebelum tanggal mulai perlu disepakati sebelum Sprint 4; jangan menambahkan status bisnis baru tanpa persetujuan.
4. Batas attachment 5 MiB dan PDF/JPEG/PNG merupakan default keamanan implementasi Sprint 3; tim dapat mengubahnya jika ada keputusan produk baru, dengan memperbarui API dan bucket bersama-sama.
5. Email Admin sudah masuk ke `notification_deliveries` dengan status `pending` melalui trigger database. Worker Resend dan mekanisme retry telah diimplementasikan. Repository juga menyediakan GitHub Actions workflow `.github/workflows/dispatch-umkm-notifications.yml` yang memanggil endpoint dispatch setiap lima menit (UTC) setelah workflow aktif di default branch. Pengiriman nyata tetap memerlukan repository variable `APP_BASE_URL`, repository secret `INTERNAL_NOTIFICATION_DISPATCH_SECRET`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, dan pengujian live. Jadwal GitHub Actions dapat tertunda dan tidak menjamin SLA pengiriman.
6. Resubmit dari status `revision_requested` atau `rejected` ke `pending_approval` dengan `revision_number` bertambah satu menghasilkan event `submission.resubmitted` melalui trigger migration `012_p3_sprint3_integration_completion.sql`. Event ini membuat notifikasi in-app dan email outbox untuk Admin. Email aktual tetap bergantung pada konfigurasi provider dan aktivasi workflow scheduler.
7. Event `promotion.status_changed` dan `catalog.price_update_stale` sudah didefinisikan pada event constants, tetapi producer otomatis belum tersedia.
8. Trigger notifikasi memakai trusted database trigger dengan akses terbatas. Jangan mengekspos service-role key atau memperlonggar RLS untuk frontend.
9. Koreksi otomatis saat ini hanya mendukung field profil restoran `name`, `description`, `address`, dan `image_url`/`imageUrl`. Field lain harus diproses secara manual.
10. Kode invoice reconciliation, expiry worker, internal endpoint, dan GitHub Actions scheduler telah disiapkan melalui Checkpoint 4. Migration 015 serta konfigurasi scheduler harus diterapkan sebelum aktif di Supabase/production.
11. Midtrans merupakan provider yang sudah dipilih. Merchant onboarding, transaksi Sandbox end-to-end, dan verifikasi penerapan migration tetap menjadi pekerjaan lanjutan.
12. Kemampuan refund harus dikonfirmasi kembali berdasarkan payment channel yang diaktifkan pada merchant account Midtrans.
13. Detail callback/webhook, verifikasi, expiry invoice, serta kemampuan refund per channel Midtrans tetap menjadi scope Sprint 4. Pembayaran setelah `due_at` tetapi sebelum tanggal mulai promosi masih memerlukan keputusan kebijakan refund/manual review yang eksplisit.

---

## 7. Catatan integrasi frontend

- Gunakan endpoint berstatus **Implemented** pada bagian terkait. Pada Bagian 5.6, penerbitan/pembacaan invoice, webhook, statistik operasional, dan antrean refund review sudah memiliki endpoint backend.
- Statistik operasional dan refund review memerlukan session Admin yang valid. Antrean refund review (`GET`) bersifat baca-saja; Admin dapat menjalankan retry untuk refund Midtrans berstatus `failed` melalui endpoint `POST` pada Bagian 5.6.2. Status `manual_required` tetap tidak dapat dipaksa retry dan memerlukan penanganan khusus.
- Untuk submission create, response sukses adalah `201` dan data submission berada di `response.data`.
- Untuk Correction create, response juga mengembalikan `correctionItemCount`.
- Untuk resubmit, gunakan field `details` sesuai tipe submission dan baca `revisionNumber` dari response.
- Resubmit menghasilkan event `submission.resubmitted` untuk Admin setelah migration `012` diterapkan; pengiriman email otomatis tetap memerlukan konfigurasi GitHub Actions dan Resend.
- Untuk GET notifications, gunakan `items`, `pagination`, dan `unreadCount` untuk daftar, pagination, dan badge unread.
- Untuk attachment, kirim `FormData` dengan field `file`; jangan menetapkan header `Content-Type` secara manual karena browser perlu menambahkan multipart boundary.
- Signed URL attachment hanya berlaku 300 detik dan tidak boleh diperlakukan sebagai URL permanen.
- Untuk koreksi, gunakan `correctionResolution = automatic` hanya jika seluruh field yang diajukan didukung penerapan otomatis. Field yang belum didukung harus menggunakan `manual`.
- Pada endpoint review, `note` wajib untuk `reject` dan `request_revision`.
- Endpoint review saat ini selalu membuat review note visible kepada applicant.
- Tangani error berdasarkan `error.code`, bukan hanya teks `error.message`.
- Semua request User/Admin harus memakai session cookie same-origin.
- Endpoint internal notification dispatch menggunakan Bearer secret, bukan session cookie.
- Jangan mengirim `applicantId`, `recipientId`, role, service-role key, Resend API key, atau internal dispatch secret dari frontend.

---

**Referensi implementasi utama:**

| Area | File utama |
|---|---|
| Submission creation | `lib/server/submission/submission.service.js` |
| Submission read | `lib/server/submission/read.service.js` |
| Submission resubmit/cancel | `lib/server/submission/applicant-action.service.js` |
| Admin review | `lib/server/submission/review.service.js` |
| Automatic correction | `lib/server/submission/correction-application.service.js` |
| Promotion package | `lib/server/promotion/package.service.js` |
| Notification | `lib/server/notification/notification.service.js` |
| Email delivery | `lib/server/notification/email-delivery.service.js` |
| Resend adapter | `lib/server/notification/email.adapter.js` |
| Attachment | `lib/server/storage/attachment.service.js` |
| Payment policy | `lib/server/payment/payment-policy.js` |
| Operational stats | `lib/server/operational/operational-stats.service.js` dan `lib/server/operational/admin-operational-route-handler.js` |
| Admin refund review dan retry | `lib/server/payment/admin-refund-review.service.js`, `lib/server/payment/late-promotion-payment.service.js`, dan `lib/server/operational/admin-operational-route-handler.js` |
| Submission RPC | `supabase/migrations/003_create_umkm_submission_rpcs.sql` |
| Notification trigger | `supabase/migrations/007_submission_notification_triggers.sql` |
| Review and resubmission | `supabase/migrations/009_review_resubmission.sql` |
| Attachment policy | `supabase/migrations/010_attachment_policy_cleanup.sql` |
| Email worker | `supabase/migrations/011_notification_email_worker.sql` |
| Payment invoice schema/RPC | `supabase/migrations/002_operational_schema.sql` |

### 5.7 Jadwal promosi berbayar dan Explore feed — Sprint 4

Jadwal promosi dibuat di database setelah invoice berubah menjadi `paid` melalui proses pembayaran server-side yang sudah diverifikasi. Trigger `create_p3_paid_promotion_schedule()` membuat paling banyak satu record pada `public.promotions` untuk setiap submission, berdasarkan `starts_at` dan `package_duration_days_snapshot` dari detail pengajuan. Perubahan harga atau durasi paket setelah submission dibuat tidak mengubah jadwal yang sudah dibayar.

Jadwal hanya dibuat jika `paid_at` tidak melewati `due_at` invoice maupun `starts_at` promosi, dan belum ada permintaan refund. Pembayaran setelah `starts_at` tetap mengikuti alur Cancel/Refund yang sudah tersedia. Pembayaran setelah `due_at` tetapi sebelum `starts_at` tidak menghasilkan jadwal dan lifecycle API menandainya `payment_review_required`; keputusan refund otomatis untuk kasus ini belum ditetapkan dalam kebutuhan produk.

**GET `/api/promotions?limit=20`**

Akses: publik (Guest, User, dan Admin). Endpoint ini digunakan P1 untuk bagian khusus Promosi, banner, dan label promosi di Explore. Parameter `limit` opsional, integer 1–50, default 20.

Endpoint hanya mengembalikan promosi yang saat ini berada dalam periode aktif, memiliki invoice dengan pembayaran terverifikasi tepat waktu, belum direfund, tidak dibatalkan, serta terhubung ke restoran aktif. Data yang dikembalikan dibatasi pada field publik promosi dan restoran.

Response `200`:

```json
{
  "data": {
    "items": [
      {
        "id": "77777777-7777-4777-8777-777777777777",
        "title": "Promo Akhir Tahun",
        "description": "Diskon menu pilihan.",
        "startsAt": "2026-12-15T00:00:00.000Z",
        "endsAt": "2026-12-22T00:00:00.000Z",
        "restaurant": {
          "id": "33333333-3333-4333-8333-333333333333",
          "slug": "warung-soto-bening",
          "name": "Warung Soto Bening",
          "description": "Soto ayam rumahan.",
          "address": "Tembalang, Semarang",
          "imageUrl": "https://example.test/restaurant.jpg"
        }
      }
    ],
    "count": 1,
    "limit": 20
  }
}
```

Jika tidak ada promosi aktif, `items` berupa array kosong dan `count` bernilai `0`. Endpoint tidak mengirim data pemohon, invoice, transaction ID, refund reference, maupun payload Midtrans.

Error response:

| HTTP | Code | Kondisi |
|---|---|---|
| 400 | `INVALID_PROMOTION_FEED_LIMIT` | Parameter `limit` bukan integer 1–50 |
| 503 | `PROMOTION_FEED_QUERY_FAILED` | Database gagal mengambil feed |
| 500 | `INTERNAL_ERROR` | Kesalahan server yang tidak terduga |


### 5.6 Promotion lifecycle notification worker

`POST /api/internal/notifications/promotion-lifecycle/dispatch`

Endpoint internal menggunakan header `Authorization: Bearer <INTERNAL_NOTIFICATION_DISPATCH_SECRET>`. Worker memanggil RPC `dispatch_due_promotion_status_notifications(p_batch_size)` untuk menghasilkan notifikasi in-app kepada applicant ketika promosi mencapai waktu mulai (`active`) atau waktu akhir (`completed`). RPC hanya memproses promosi dengan invoice paid tepat waktu, tanpa refund/late-payment action, dan restoran aktif. `notifications.event_key` membuat proses polling idempotent.

Workflow `.github/workflows/dispatch-promotion-lifecycle-notifications.yml` memanggil endpoint setiap lima menit UTC dan mendukung `workflow_dispatch`. Workflow memakai Repository Variable `APP_BASE_URL` dan Repository Secret `INTERNAL_NOTIFICATION_DISPATCH_SECRET` yang sama dengan email dispatch. Jadwal dapat tertunda dan bukan SLA.

### 5.7 P2 catalog price alert event contract

P2 mengirim event stale ke `POST /api/internal/notifications/catalog-price-alert` dengan header `Authorization: Bearer <INTERNAL_CATALOG_ALERT_EVENT_SECRET>`. Event yang diterbitkan P2 adalah `catalog.price_update_stale`; P2 tidak mengirim event recovery terpisah.

Payload mengikuti kontrak producer P2:

```json
{
  "event": "catalog.price_update_stale",
  "eventKey": "catalog.price_update_stale:66666666-6666-4666-8666-666666666601:gofood:2026-12-13T06:00:00.000Z",
  "offerId": "66666666-6666-4666-8666-666666666601",
  "platformCode": "gofood",
  "staleBasis": "price",
  "hoursStale": 30,
  "severity": "warning",
  "lastPriceUpdatedAt": "2026-12-13T06:00:00.000Z",
  "lastAvailabilityUpdatedAt": "2026-12-14T10:00:00.000Z",
  "occurredAt": "2026-12-14T12:00:00.000Z"
}
```

`eventKey` deterministik untuk satu episode stale. P2 menggunakan kembali key yang sama selama alert tetap terbuka dan membuat key baru untuk episode berikutnya. P3 memvalidasi payload, lalu membaca row P2 berdasarkan `eventKey`; UUID alert, identitas platform numerik, nama platform, dan timestamp sumber diambil dari database P2, bukan ditebak dari payload.

P3 menyimpan projection pada `public.catalog_price_alerts` dan membuat satu notifikasi in-app per Admin dengan idempotency key turunan dari `eventKey`. Eskalasi severity memperbarui metadata notifikasi yang sama, bukan membuat notifikasi duplikat.

Pemulihan dibaca dari `catalog_stale_alerts.closed_at` milik P2. P3 tidak menerima `catalog.price_update_recovered`; reconciliation berkala memperbarui status projection menjadi `resolved` dan metadata notifikasi, tanpa mengubah `notifications.is_read`.

Endpoint Admin: `GET /api/admin/operational/catalog-price-alerts?limit=50`. Endpoint internal reconciliation: `POST /api/internal/notifications/catalog-price-alert/reconcile`. Kedua endpoint internal memakai `INTERNAL_CATALOG_ALERT_EVENT_SECRET`; akses daftar alert memerlukan session role Admin.

P2 mengirim event melalui HTTP event sink pada jalur sync manual dan scheduled. Jika pengiriman gagal, event tetap ada pada sumber P2 dan dapat dipulihkan oleh reconciliation worker. Workflow `.github/workflows/reconcile-catalog-price-alerts.yml` menjalankan reconciliation setiap 15 menit setelah `APP_BASE_URL` dan repository secret `INTERNAL_CATALOG_ALERT_EVENT_SECRET` dikonfigurasi.

Migration `019_sprint4_p2_price_sync.sql` menyediakan tabel sumber P2. Migration `020_p2_catalog_price_alert_compatibility.sql` menyelaraskan projection serta RPC P3. Migration 020 harus diterapkan setelah schema 019 tersedia.
