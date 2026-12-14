# Bite N Byte — P3 API Contract

Status: **Implemented endpoints + planned endpoints for coordination**  
Owner: Programmer 3 — UMKM & Business Operations  
Last updated: 13 December 2026

Dokumen ini memisahkan endpoint yang sudah tersedia di backend P3 dari endpoint yang masih direncanakan untuk sprint berikutnya. P1 dapat mengintegrasikan endpoint berstatus **Implemented**. Endpoint berstatus **Planned** belum boleh dianggap tersedia sampai implementasi dan pengujian selesai.

---

## 1. Konvensi umum

### 1.1 Base URL dan session

- Base path: `/api`.
- Semua endpoint menggunakan cookie session Supabase melalui `@supabase/ssr`.
- Request browser same-origin akan mengirim cookie session secara otomatis.
- Client tidak mengirim `applicantId`, `recipientId`, atau role dari body untuk menentukan kepemilikan/otorisasi. Server mengambil identitas dari session yang sudah diverifikasi.
- Endpoint P3 memakai helper auth P2 dan Supabase server client P2. P3 tidak membuat sistem autentikasi/role terpisah.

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

Semua endpoint pada bagian ini memerlukan session dengan role `user`. `applicantId` selalu diambil dari user session, bukan request body.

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

Opsional: `socialMediaUrl`, `officialContact`, `additionalInformation` (string atau `null`).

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
    "submittedAt": "2026-12-12T08:00:00.000Z"
  }
}
```

Semua item koreksi dikirim ke satu RPC atomik. Jika salah satu item tidak valid, keseluruhan pembuatan submission gagal.

### 2.3 Membuat pengajuan promosi

`POST /api/umkm/submissions/promotion`

Request JSON:

```json
{
  "restaurantId": "11111111-1111-4111-8111-111111111111",
  "packageId": "22222222-2222-4222-8222-222222222222",
  "promotionTitle": "Promo Akhir Tahun",
  "promotionDescription": "Deskripsi singkat promosi",
  "startsAt": "2027-01-01T07:00:00+07:00"
}
```

Wajib: `restaurantId`, `packageId`, `promotionTitle`, dan `startsAt` yang dapat diparse sebagai tanggal.

Opsional: `promotionDescription`.

**Harga, nama paket, mata uang, dan durasi tidak boleh dikirim sebagai nilai tepercaya dari client.** Backend mengambil paket aktif dari database dan menyimpan snapshot paket ketika submission dibuat.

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

**Detail paket**

`GET /api/umkm/promotion-packages/[id]`

`id` harus berupa UUID paket. Response `200` menggunakan bentuk objek paket yang sama dengan satu item pada daftar. ID bukan UUID menghasilkan `400 VALIDATION_ERROR`; paket tidak ditemukan atau nonaktif menghasilkan `404 PROMOTION_PACKAGE_NOT_FOUND`.

Field harga dan durasi dibaca dari database. Client tidak mengirim harga atau durasi sebagai nilai tepercaya ketika membuat pengajuan promosi.

### 2.5 Membaca daftar pengajuan milik User

`GET /api/umkm/submissions?page=1&pageSize=20&type=claim&status=pending_approval`

Akses: hanya User yang sudah login. Daftar selalu dibatasi ke `applicant_id` dari session; client tidak dapat meminta daftar milik user lain.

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

Jika belum ada pengajuan, `items` berupa array kosong dan nilai pagination tetap dikirim. `restaurant` dapat bernilai `null` apabila data restoran tidak dapat dibaca melalui policy katalog; `restaurantId` tetap tersedia.

### 2.6 Membaca detail pengajuan

`GET /api/umkm/submissions/[id]`

Akses: pemilik pengajuan atau Admin. User hanya dapat membaca pengajuannya sendiri. Admin dapat membaca submission untuk kebutuhan operasional.

Response `200` berisi field umum submission, `restaurant`, `details`, dan `reviews`. Bentuk `details` mengikuti tipe pengajuan:

- `details.claim`: `applicantFullName`, `applicantPhone`, `businessRelationship`, `socialMediaUrl`, `officialContact`, dan `additionalInformation`.
- `details.correction`: `additionalInformation` dan array `items` berisi `id`, `fieldKey`, `fieldLabel`, `currentValue`, `proposedValue`, `reason`, serta `sortOrder`.
- `details.promotion`: `package` berisi snapshot `id`, `name`, `priceAmount`, `currency`, `durationDays`, dan `terms`, serta `promotionTitle`, `promotionDescription`, dan `startsAt`.

`reviews` berisi `id`, `action`, `note`, dan `reviewedAt`, diurutkan terbaru lebih dahulu. User hanya menerima review dengan `visible_to_applicant = true`; Admin dapat membaca seluruh review sesuai RLS. Detail paket promosi berasal dari snapshot ketika submission dibuat, bukan dari nilai paket terbaru.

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

Error khusus:
- `401 UNAUTHENTICATED`: belum login atau session tidak valid.
- `403 FORBIDDEN`: role bukan Admin.
- `400 INVALID_PAGINATION`: nilai page/pageSize tidak valid.
- `400 INVALID_SUBMISSION_TYPE` / `INVALID_SUBMISSION_STATUS`: filter tidak dikenal.
- `500 SUBMISSION_FETCH_FAILED`: query daftar gagal.

### 2.8 Error umum submission

| HTTP | Code | Kondisi |
|---|---|---|
| 400 | `INVALID_JSON` | Request body bukan JSON valid |
| 400 | `VALIDATION_ERROR` | Field wajib, UUID, tanggal, atau item koreksi tidak valid |
| 400 | `INVALID_PAGINATION` | Parameter pagination tidak valid |
| 400 | `INVALID_SUBMISSION_ID` | ID submission bukan UUID valid |
| 400 | `INVALID_SUBMISSION_TYPE` / `INVALID_SUBMISSION_STATUS` | Filter tipe atau status tidak valid |
| 400 | `INVALID_REFERENCE` | ID restoran/paket tidak ditemukan atau referensi tidak valid |
| 401 | `UNAUTHENTICATED` | User belum login |
| 403 | `FORBIDDEN` | Role tidak diizinkan atau tidak memiliki akses |
| 404 | `SUBMISSION_NOT_FOUND` | Submission tidak ditemukan atau bukan milik User yang meminta |
| 409 | `RESTAURANT_ALREADY_VERIFIED` | Restoran sudah memiliki klaim kepemilikan yang disetujui |
| 500 | `SUBMISSION_CREATE_FAILED` | Pembuatan submission gagal karena kesalahan database tak terpetakan |
| 500 | `SUBMISSION_FETCH_FAILED` | Pembacaan daftar/detail submission gagal |
| 500 | `INTERNAL_ERROR` | Kesalahan server yang tidak terduga |

---

## 3. Endpoint implemented — Notifications

Endpoint notifikasi hanya mengembalikan notifikasi milik user yang sedang login. Role yang diizinkan: `user` dan `admin`.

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
        "title": "Status pengajuan diperbarui",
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

### 3.2 Menandai notifikasi sebagai dibaca

`PATCH /api/notifications/[id]/read`

- `id`: UUID notifikasi pada path.
- Tidak memerlukan request body.
- Server membatasi update berdasarkan `id` dan `recipient_id` user yang login.
- Client hanya mengubah `is_read`; `read_at` diisi trigger database.

Response `200` menggunakan objek notifikasi yang sama seperti satu item pada endpoint daftar.

### 3.3 Event notifikasi yang disediakan

| Event | Penerima | Kanal yang direncanakan |
|---|---|---|
| `submission.created` | Admin | In-app dan email |
| `submission.status_changed` | Pemohon | In-app/webapp |
| `promotion.status_changed` | Pemohon | In-app/webapp |
| `catalog.price_update_stale` | Admin | Dashboard dan in-app/webapp |

Catatan implementasi:
- GET dan PATCH notifikasi sudah tersedia.
- Service `createNotification()` dan `createAdminNotifications()` tersedia sebagai fungsi server-side.
- Pembuatan record notifikasi harus memakai trusted server-side client yang disetujui P2; jangan menggunakan browser client atau memperlonggar RLS.
- Pengiriman email Admin, retry, dan integrasi event otomatis ke workflow belum dianggap selesai hanya karena fungsi penyimpanan notifikasi sudah tersedia.
- Peristiwa batas pembayaran promosi habis tidak memerlukan notifikasi khusus menurut README; status cukup diperbarui pada riwayat.

### 3.4 Error notifications

| HTTP | Code | Kondisi |
|---|---|---|
| 400 | `INVALID_PAGINATION` | Parameter pagination tidak valid |
| 400 | `INVALID_NOTIFICATION_ID` | ID notifikasi bukan UUID valid |
| 401 | `UNAUTHENTICATED` | Belum login |
| 403 | `FORBIDDEN` | Role tidak diizinkan |
| 404 | `NOTIFICATION_NOT_FOUND` | Notifikasi tidak ditemukan atau bukan milik user |
| 500 | `NOTIFICATION_FETCH_FAILED` | Gagal mengambil notifikasi |
| 500 | `NOTIFICATION_UPDATE_FAILED` | Gagal memperbarui notifikasi |
| 500 | `INTERNAL_ERROR` | Kesalahan server tak terduga |

---

## 4. Endpoint implemented — Attachment

Bucket Storage: `umkm-submission-attachments` (private). Seluruh operasi menggunakan session client dan RLS; signed URL hanya dibuat setelah metadata attachment dapat dibaca oleh user yang meminta.

### 4.1 Daftar metadata lampiran submission

`GET /api/umkm/submissions/[id]/attachments`

Akses: pemilik submission atau Admin yang diizinkan oleh RLS.

Response `200`:

```json
{
  "data": {
    "items": [
      {
        "id": "44444444-4444-4444-8444-444444444444",
        "submissionId": "33333333-3333-4333-8333-333333333333",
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

### 4.2 Upload lampiran

`POST /api/umkm/submissions/[id]/attachments`

- Content-Type: `multipart/form-data`.
- Nama field file: `file`.
- Hanya role `user` sebagai pemilik submission yang dapat upload.
- Jenis submission yang didukung: `claim` dan `correction`.
- Status yang mengizinkan upload: `pending_approval`, `revision_requested`, dan `rejected`.
- File kosong ditolak. Batas ukuran dan allow-list MIME type belum ditetapkan oleh keputusan produk/tim; jangan mengasumsikan batas tertentu dari kontrak ini.

Response `201`:

```json
{
  "data": {
    "id": "44444444-4444-4444-8444-444444444444",
    "submissionId": "33333333-3333-4333-8333-333333333333",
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
| 400 | `INVALID_ATTACHMENT_INPUT` / `INVALID_ATTACHMENT_FILE` | UUID atau file tidak valid/kosong |
| 400 | `INVALID_MULTIPART_FORM_DATA` | Upload bukan multipart form data |
| 401 | `UNAUTHENTICATED` | Belum login |
| 403 | `FORBIDDEN` / `ATTACHMENT_STORAGE_FORBIDDEN` | User tidak memiliki akses |
| 404 | `SUBMISSION_NOT_FOUND` / `ATTACHMENT_NOT_FOUND` / `ATTACHMENT_FILE_NOT_FOUND` | Submission, metadata, atau objek tidak ditemukan |
| 409 | `ATTACHMENT_TYPE_NOT_ALLOWED` | Submission bukan claim/correction |
| 409 | `ATTACHMENT_UPLOAD_NOT_ALLOWED` | Status submission tidak mengizinkan upload |
| 409 | `ATTACHMENT_FILE_CONFLICT` | Objek dengan path yang sama sudah ada |
| 500 | `ATTACHMENT_STORAGE_ERROR` / `ATTACHMENT_DATABASE_ERROR` / `INTERNAL_ERROR` | Kegagalan Storage/database/server |

---

## 5. Endpoint planned — Sprint berikutnya

Endpoint di bagian ini merupakan target implementasi berdasarkan Sprint Plan. Endpoint belum dianggap tersedia untuk dipanggil frontend sampai implementasi selesai dan kontrak detail disepakati.

### 5.1 Manajemen paket promosi oleh Admin

| Method | Endpoint usulan | Akses | Fungsi |
|---|---|---|---|
| POST | `/api/admin/promotion-packages` | Admin | Tambah paket |
| PATCH | `/api/admin/promotion-packages/[id]` | Admin | Edit paket |
| PATCH | `/api/admin/promotion-packages/[id]/deactivate` | Admin | Nonaktifkan paket |

GET daftar dan detail paket aktif untuk User sudah diimplementasikan pada bagian 2.4. Manajemen paket oleh Admin masih menjadi pekerjaan terpisah.

Field database paket yang tersedia: `id`, `name`, `description`, `price_amount`, `currency`, `duration_days`, `terms`, dan `is_active`.

Harga/durasi paket yang sudah dipakai submission harus tetap berupa snapshot agar perubahan paket tidak mengubah pengajuan/invoice yang sudah dibuat.

### 5.2 Resubmit, cancel, dan review — target Sprint 3

| Method | Endpoint usulan | Akses | Fungsi |
|---|---|---|---|
| POST | `/api/umkm/submissions/[id]/resubmit` | Pemilik | Mengirim ulang submission setelah revisi/perbaikan |
| POST | `/api/umkm/submissions/[id]/cancel` | Pemilik | Membatalkan submission jika transisi diizinkan |
| GET | `/api/admin/submissions/[id]` | Admin | Detail terbaru untuk review |
| PATCH | `/api/admin/submissions/[id]/review` | Admin | `approve`, `reject`, atau `request_revision` beserta catatan |

Contoh request review yang diusulkan:

```json
{
  "action": "request_revision",
  "note": "Mohon unggah bukti kepemilikan bisnis yang lebih jelas."
}
```

### 5.3 Invoice, payment, refund, dan statistik — target Sprint 4

| Method | Endpoint usulan | Akses | Fungsi |
|---|---|---|---|
| POST | `/api/admin/submissions/[id]/invoice` | Admin | Menerbitkan invoice setelah promosi disetujui |
| GET | `/api/umkm/submissions/[id]/invoice` | Pemilik | Membaca invoice milik submission |
| POST | `/api/payments/midtrans/webhook` | Provider Midtrans | Menerima dan memverifikasi notifikasi pembayaran |
| GET | `/api/admin/operational/stats` | Admin | Statistik operasional pengajuan dan promosi |

Midtrans telah dipilih sebagai provider gateway untuk implementasi berikutnya. Detail payload webhook, autentikasi callback, idempotency, expiry tujuh hari, refund, dan response final akan ditetapkan dalam kontrak payment Sprint 4. Endpoint payment belum diimplementasikan pada kontrak ini.

---

## 6. Keputusan terbuka yang harus dikonfirmasi

1. Bentuk final payload dan response untuk daftar/detail submission bersama P1.
2. Filter, sorting, dan pagination final untuk daftar submission User/Admin.
3. Apakah pemilik dapat membatalkan promosi saat status `revision_requested`/Ditunda.
4. Label/status UI untuk promosi yang sudah dibayar sebelum tanggal mulai. README belum menetapkan istilah final; jangan menambahkan status bisnis baru tanpa persetujuan.
5. Batas ukuran dan allow-list MIME type attachment.
6. Provider email dan mekanisme retry untuk notifikasi pengajuan baru ke Admin.
7. Trusted server-side Supabase client/mekanisme backend yang disediakan P2 untuk insert notifikasi, tanpa memperlonggar RLS atau mengekspos service-role key.
8. Detail callback/webhook, verifikasi, expiry invoice, serta kemampuan refund per channel Midtrans.

---

## 7. Catatan integrasi frontend

- Gunakan endpoint **Implemented** pada Bagian 2–4.
- Jangan mengasumsikan endpoint **Planned** pada Bagian 5 sudah tersedia.
- Untuk submission create, response sukses adalah `201` dan data submission berada di `response.data`.
- Untuk GET notifications, gunakan `items`, `pagination`, dan `unreadCount` untuk daftar, pagination, dan badge unread.
- Untuk attachment, kirim `FormData` dengan field `file`; jangan menetapkan header `Content-Type` secara manual karena browser perlu menambahkan multipart boundary.
- Tangani error berdasarkan `error.code`, bukan hanya teks `error.message`.
- Semua request harus memakai session cookie same-origin. Jangan mengirim `applicantId`, role, atau service-role key dari frontend.
