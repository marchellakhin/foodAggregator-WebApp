# Notification Event Integration - P3 Sprint 2

## 1. Scope Event

| Event | Source | Recipient | Channel |
|---|---|---|---|
| `submission.created` | `AFTER INSERT` pada `public.umkm_submissions` | Semua user dengan role `admin` | In-app delivered; email pending di outbox |
| `submission.status_changed` | `AFTER INSERT` pada `public.submission_reviews` | `applicant_id` dari submission | In-app delivered |

Ketiga RPC pembuatan pengajuan (`claim`, `correction`, dan `promotion`) memasukkan row ke `umkm_submissions`. Satu trigger pada parent table tersebut menangani ketiganya.

Function `review_umkm_submission()` memperbarui status submission dan memasukkan row ke `submission_reviews` dalam transaksi yang sama. Trigger review membaca status terbaru dari `umkm_submissions` setelah perubahan tersebut.

## 2. Trigger Status dan Batasan Event

Trigger perubahan status dipasang pada `submission_reviews`, bukan pada setiap `UPDATE` di `umkm_submissions`.

Tujuannya adalah memastikan notifikasi `submission.status_changed` hanya dibuat ketika Admin melakukan tindakan review.

Peristiwa berikut tidak menghasilkan notifikasi review:

- User mengirim ulang pengajuan melalui `resubmit_umkm_submission`.
- User membatalkan pengajuan promosi melalui `cancel_umkm_promotion_submission`.
- Status berubah menjadi `expired` karena batas pembayaran.
- Perubahan status operasional lain yang tidak membuat row Admin review.

Status `expired` tetap diperbarui dalam riwayat submission tanpa notifikasi khusus.

## 3. Notification Payload

### 3.1 Admin - `submission.created`

Notifikasi dibuat untuk setiap user dengan role `admin`.

Kolom notifikasi:

- `recipient_id`: `user_roles.user_id` untuk role `admin`.
- `event`: `submission.created`.
- `submission_id`: ID pengajuan.
- `title`: `Pengajuan UMKM baru`.
- `body`: Jenis pengajuan dan nama restoran.
- `data`: `submissionType`, `restaurantId`, `restaurantName`, `status`, dan `occurredAt`.

Delivery:

- `in_app`: `delivered` setelah row notifikasi berhasil dibuat.
- `email`: `pending`, menunggu worker atau email provider.

### 3.2 User - `submission.status_changed`

Notifikasi dikirim kepada pemilik pengajuan (`applicant_id`).

Kolom notifikasi:

- `recipient_id`: Pemilik pengajuan.
- `event`: `submission.status_changed`.
- `submission_id`: ID pengajuan.
- `title`: `Status pengajuan UMKM diperbarui`.
- `body`: Jenis pengajuan, restoran, dan status terbaru.
- `data`: `submissionType`, `restaurantId`, `restaurantName`, `status`, `reviewAction`, `reviewId`, `visibleToApplicant`, dan `occurredAt`.
- `reviewNote`: Hanya ditambahkan ketika `submission_reviews.visible_to_applicant = TRUE`.

Delivery:

- `in_app`: `delivered` setelah row notifikasi berhasil dibuat.

## 4. Idempotency dan Transaksi

Setiap notifikasi menggunakan `event_key` yang mengidentifikasi sumber event dan penerimanya.

Format event key:

- `submission.created:<submission_id>:<admin_user_id>`
- `submission.status_changed:<review_id>:<applicant_id>`

Unique partial index pada `event_key` mencegah notifikasi dari event yang sama dibuat lebih dari satu kali.

Tabel `notification_deliveries` juga memiliki unique constraint pada `(notification_id, channel)` untuk mencegah delivery ganda pada kanal yang sama.

Trigger berjalan dalam transaksi yang sama dengan insert submission atau insert review. Jika pencatatan notifikasi atau outbox gagal, operasi sumber ikut mengalami rollback.

Tidak ada pengiriman email eksternal yang dilakukan langsung oleh database trigger.

## 5. Delivery Status

Tabel `public.notification_deliveries` digunakan untuk mencatat status delivery setiap kanal.

Status yang digunakan:

| Status | Keterangan |
|---|---|
| `pending` | Menunggu proses worker atau provider. |
| `delivered` | Kanal berhasil dicatat. Untuk in-app, notifikasi sudah tersedia di inbox, bukan berarti sudah dibaca pengguna. |
| `failed` | Pengiriman oleh worker atau provider gagal. |
| `skipped` | Kanal dilewati sesuai keputusan adapter. |

Saat ini project belum memiliki email provider atau worker untuk mengirim email secara eksternal.

Karena itu, delivery email Admin masih berada pada status `pending` dan tidak boleh dianggap sudah terkirim.

Status baca notifikasi in-app tetap dikelola melalui kolom `notifications.is_read` dan `notifications.read_at`.

## 6. Security

Implementasi menerapkan batasan keamanan berikut:

- Trigger functions menggunakan `SECURITY DEFINER` dan `SET search_path = ''`.
- Seluruh tabel dan fungsi menggunakan schema-qualified name.
- EXECUTE pada trigger functions dicabut dari `PUBLIC`, `anon`, dan `authenticated`.
- Tidak ada INSERT policy baru pada `public.notifications`.
- `notification_deliveries` mengaktifkan RLS dan tidak memberikan privilege kepada browser roles.
- `service_role` memperoleh privilege untuk kebutuhan worker backend di masa mendatang.
- Catatan review yang tidak visible bagi applicant tidak dimasukkan ke payload notifikasi.

## 7. Migration dan Automated Verification

Migration:

`supabase/migrations/007_submission_notification_triggers.sql`

Migration telah diterapkan pada Supabase Development.

Verifikasi database menunjukkan:

- Tabel `notification_deliveries` tersedia.
- Kolom `notifications.event_key` tersedia.
- Trigger `trg_p3_umkm_submission_created_notification` terpasang pada `umkm_submissions`.
- Trigger `trg_p3_umkm_submission_reviewed_notification` terpasang pada `submission_reviews`.

Structural test:

`tests/notification-event-integration.migration.test.mjs`

Hasil pengujian:

- Notification migration structural test: 11/11 PASS.
- Full automated test suite: 159/159 PASS.
- Lint: PASS.
- Next.js production build: PASS.

Structural test memeriksa struktur migration dan bukan pengganti pengujian fungsional pada database.

### 7.1 Query Verifikasi Trigger

```sql
SELECT
    event_object_table,
    trigger_name,
    action_timing,
    event_manipulation
FROM information_schema.triggers
WHERE trigger_name IN (
    'trg_p3_umkm_submission_created_notification',
    'trg_p3_umkm_submission_reviewed_notification'
)
ORDER BY event_object_table, trigger_name;
```

### 7.2 Query Verifikasi Delivery Admin

```sql
SELECT
    notification.event,
    notification.submission_id,
    notification.recipient_id,
    notification.title,
    delivery.channel,
    delivery.status,
    notification.created_at
FROM public.notifications AS notification
LEFT JOIN public.notification_deliveries AS delivery
    ON delivery.notification_id = notification.id
WHERE notification.event = 'submission.created'
ORDER BY notification.created_at DESC
LIMIT 30;
```

### 7.3 Query Verifikasi Delivery User

```sql
SELECT
    notification.event,
    notification.submission_id,
    notification.recipient_id,
    notification.data,
    delivery.channel,
    delivery.status,
    notification.created_at
FROM public.notifications AS notification
LEFT JOIN public.notification_deliveries AS delivery
    ON delivery.notification_id = notification.id
WHERE notification.event = 'submission.status_changed'
ORDER BY notification.created_at DESC
LIMIT 30;
```

## 8. Functional Test Results - Supabase Development

Pengujian fungsional dilakukan pada Supabase Development menggunakan dua akun dengan role berbeda:

- Akun User untuk membuat submission.
- Akun Admin untuk melakukan review submission.

Pengujian dilakukan melalui Supabase Auth dan RPC, tanpa bergantung pada frontend.

### 8.1 Test 1 - User Membuat Claim Submission

**Scenario:** User membuat pengajuan klaim UMKM melalui RPC `create_umkm_claim_submission()`.

Data pengujian:

| Field | Value |
|---|---|
| Restaurant | DEMO Bakery Gunungpati |
| Submission ID | `fb77b53b-79f6-42b8-bebc-349a4944eb75` |
| Submission type | `claim` |
| Initial status | `pending_approval` |

Hasil aktual:

- Claim submission berhasil dibuat.
- Trigger `submission.created` berjalan.
- Row notifikasi berhasil dibuat pada `public.notifications`.
- Penerima notifikasi adalah akun Admin.
- Judul notifikasi: `Pengajuan UMKM baru`.

**Result: PASS**

### 8.2 Test 2 - Admin Meminta Revisi

**Scenario:** Admin melakukan review menggunakan RPC `review_umkm_submission()` dengan action `request_revision`.

Parameter pengujian:

- `p_submission_id`: `fb77b53b-79f6-42b8-bebc-349a4944eb75`
- `p_action`: `request_revision`
- `p_visible_to_applicant`: `TRUE`

Hasil aktual:

- Review berhasil disimpan.
- Status submission berubah menjadi `revision_requested`.
- Action review tercatat sebagai `request_revision`.
- `visible_to_applicant` bernilai `TRUE`.
- Trigger `submission.status_changed` berjalan.
- Row notifikasi berhasil dibuat pada `public.notifications`.
- Penerima notifikasi adalah akun User pemilik submission.
- Judul notifikasi: `Status pengajuan UMKM diperbarui`.

**Result: PASS**

### 8.3 Test Summary

| Test Scenario | Expected Result | Actual Result |
|---|---|---|
| User membuat claim submission | Admin menerima `submission.created` | PASS |
| Admin meminta revisi | Applicant menerima `submission.status_changed` | PASS |
| Status submission diperbarui | Status menjadi `revision_requested` | PASS |
| Review visibility | `visible_to_applicant = TRUE` | PASS |
| Review note | Catatan revisi tersedia untuk applicant | PASS |

## 9. Remaining Tests and Limitations

Beberapa aspek masih memerlukan pengujian atau implementasi lanjutan:

| Item | Status |
|---|---|
| Claim submission notification | Tested - PASS |
| Admin review notification | Tested - PASS |
| Correction submission notification | Not yet functionally tested |
| Promotion submission notification | Not yet functionally tested |
| Hidden review note (`visible_to_applicant = FALSE`) | Not yet functionally tested |
| Event idempotency and duplicate prevention | Not yet functionally tested |
| Resubmission, cancellation, and expiry without review notification | Not yet functionally tested |
| In-app notification UI | Depends on frontend integration |
| External Admin email delivery | Pending email worker/provider |

**Conclusion**

Notification Event Integration pada Supabase Development telah berhasil diuji untuk dua skenario utama, yaitu pembuatan submission oleh User dan review permintaan revisi oleh Admin.

Kedua event berhasil menghasilkan row notifikasi dengan penerima yang sesuai. Implementasi email delivery, integrasi tampilan frontend, dan pengujian skenario tambahan masih menjadi pekerjaan lanjutan.
