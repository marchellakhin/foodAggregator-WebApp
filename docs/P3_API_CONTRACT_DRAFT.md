# Rasora — P3 API Contract Draft

Status: **Draft untuk koordinasi P1/P2**. Endpoint Notifications pada bagian 3 sudah diimplementasikan; endpoint operasional lainnya tetap mengikuti status draft.

Semua endpoint menggunakan format response P2:

- Sukses: `{ "data": ... }`
- Error: `{ "error": { "code": "...", "message": "..." } }`

Semua endpoint menggunakan cookie session Supabase dari `lib/supabase/server.js`.

## 1. User / UMKM

| Method | Endpoint | Auth | Keterangan |
|---|---|---|---|
| POST | `/api/umkm/submissions/claim` | User | Membuat pengajuan klaim bisnis terdaftar |
| POST | `/api/umkm/submissions/correction` | User | Membuat pengajuan koreksi, dapat berisi beberapa item |
| POST | `/api/umkm/submissions/promotion` | User | Membuat pengajuan promosi |
| GET | `/api/umkm/submissions` | User | Daftar pengajuan milik user saat ini |
| GET | `/api/umkm/submissions/[id]` | Pemilik/Admin | Detail pengajuan dan status terbaru |
| POST | `/api/umkm/submissions/[id]/resubmit` | Pemilik | Mengirim ulang setelah revisi/penolakan |
| POST | `/api/umkm/submissions/[id]/cancel` | Pemilik | Pembatalan hanya pada kondisi yang disepakati |

`applicantId` tidak diterima dari body; selalu diambil dari `requireAuth()`.

## 2. Admin

| Method | Endpoint | Auth | Keterangan |
|---|---|---|---|
| GET | `/api/admin/submissions` | Admin | Daftar pengajuan dengan filter tipe/status |
| GET | `/api/admin/submissions/[id]` | Admin | Detail versi pengajuan terbaru |
| PATCH | `/api/admin/submissions/[id]/review` | Admin | Approve/reject/request revision dengan catatan |
| POST | `/api/admin/submissions/[id]/invoice` | Admin | Menerbitkan instruksi pembayaran setelah promosi disetujui |
| GET | `/api/admin/operational/stats` | Admin | Statistik promosi aktif dan jumlah pengajuan per status |

## 3. Notifications

| Method | Endpoint | Auth | Keterangan |
|---|---|---|---|
| GET | `/api/notifications` | User/Admin | Daftar notifikasi milik user saat ini |
| PATCH | `/api/notifications/[id]/read` | User/Admin (pemilik notifikasi) | Menandai notifikasi sebagai sudah dibaca |

Parameter GET: `page` (default 1) dan `pageSize` (default 20, maksimum 50). Response GET berisi `items`, `pagination` (`page`, `pageSize`, `total`), dan `unreadCount`. PATCH tidak memerlukan request body. Notifikasi hanya dapat dibaca atau ditandai sudah dibaca oleh pemiliknya; pengiriman notifikasi dilakukan melalui trusted server-side logic, bukan endpoint publik.

Tidak ada endpoint publik untuk mengirim notifikasi arbitrer dari browser.

## 4. Contoh request review Admin

```json
{
  "action": "request_revision",
  "note": "Mohon unggah bukti kepemilikan bisnis yang lebih jelas."
}
```

Pilihan `action`:
- `approve`
- `reject`
- `request_revision`

## 5. Contoh response daftar pengajuan

```json
{
  "data": {
    "items": [
      {
        "id": "uuid",
        "type": "claim",
        "restaurantId": "uuid",
        "restaurantName": "Nama Restoran",
        "status": "pending_approval",
        "statusLabel": "Menunggu Persetujuan",
        "submittedAt": "2026-12-11T00:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 1
    }
  }
}
```

## 6. Hal yang harus disepakati sebelum endpoint dibuat

1. Nama final setiap endpoint dan bentuk payload dari P1.
2. Field final pengajuan klaim dan koreksi.
3. Field materi promosi dan cara menentukan tanggal akhir dari durasi paket.
4. Apakah pembatalan boleh dilakukan saat status `Ditunda`.
5. Status/label untuk promosi yang sudah dibayar tetapi belum mencapai tanggal mulai.
6. Pagination dan filter daftar pengajuan.
7. Mekanisme upload: signed upload URL atau upload melalui server.
8. Provider payment gateway dan format webhook.
