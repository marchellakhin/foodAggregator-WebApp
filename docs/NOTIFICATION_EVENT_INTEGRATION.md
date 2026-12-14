# Notification Event Integration and Email Delivery

## 1. Scope Event

| Event | Source | Recipient | Channel |
|---|---|---|---|
| `submission.created` | `AFTER INSERT` pada `public.umkm_submissions` | Semua user dengan role `admin` | In-app dan email |
| `submission.status_changed` | `AFTER INSERT` pada `public.submission_reviews` | `applicant_id` dari submission | In-app |

Ketiga RPC pembuatan pengajuan (`claim`, `correction`, dan `promotion`) memasukkan row ke `umkm_submissions`. Satu trigger pada parent table tersebut menangani ketiganya.

Function `review_umkm_submission()` memperbarui status submission dan memasukkan row ke `submission_reviews` dalam transaksi yang sama. Trigger review membaca status terbaru dari `umkm_submissions` setelah perubahan tersebut.

Email eksternal saat ini hanya diaktifkan untuk event `submission.created`, dengan Admin sebagai penerima. Perubahan status pengajuan untuk applicant tetap menggunakan notifikasi in-app.

## 2. Trigger Status dan Batasan Event

Trigger perubahan status dipasang pada `submission_reviews`, bukan pada setiap `UPDATE` di `umkm_submissions`.

Tujuannya adalah memastikan notifikasi `submission.status_changed` hanya dibuat ketika Admin melakukan tindakan review.

Peristiwa berikut tidak menghasilkan notifikasi review:

- User mengirim ulang pengajuan melalui `resubmit_umkm_submission_with_details`.
- User membatalkan pengajuan promosi melalui `cancel_umkm_promotion_submission`.
- Perubahan status menjadi `expired` melalui proses operasional di luar Admin review.
- Perubahan status operasional lain yang tidak membuat row Admin review.

Status `expired` yang diperbarui melalui proses operasional tidak menghasilkan notifikasi review karena trigger hanya dipasang pada `submission_reviews`.

Automatic expiry scheduler untuk menandai invoice dan submission yang melewati batas pembayaran sebagai `expired` belum diimplementasikan dalam repository saat ini.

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
- `email`: `pending`, kemudian diproses oleh email delivery worker.

### 3.2 User - `submission.status_changed`

Notifikasi dikirim kepada pemilik pengajuan (`applicant_id`).

Kolom notifikasi:

- `recipient_id`: Pemilik pengajuan.
- `event`: `submission.status_changed`.
- `submission_id`: ID pengajuan.
- `title`: `Status pengajuan UMKM diperbarui`.
- `body`: Jenis pengajuan, restoran, dan status terbaru.
- `data`: `submissionType`, `restaurantId`, `restaurantName`, `status`, `reviewAction`, `reviewId`, `visibleToApplicant`, dan `occurredAt`.
- `reviewNote`: Disertakan di dalam `data` hanya ketika `submission_reviews.visible_to_applicant = TRUE` dan nilai `note` tidak NULL.

Implementasi menggunakan `jsonb_strip_nulls()` untuk menghapus key yang memiliki nilai NULL dari notification payload.

Delivery:

- `in_app`: `delivered` setelah row notifikasi berhasil dibuat.
- `email`: Tidak dibuat untuk event ini.

## 4. Idempotency dan Transaksi

Setiap notifikasi yang dihasilkan oleh kedua trigger P3 menggunakan `event_key` yang mengidentifikasi sumber event dan penerimanya.

Format event key:

- `submission.created:<submission_id>:<admin_user_id>`
- `submission.status_changed:<review_id>:<applicant_id>`

Unique partial index pada `event_key` mencegah notifikasi dari event yang sama dibuat lebih dari satu kali.

Tabel `notification_deliveries` juga memiliki unique constraint pada `(notification_id, channel)` untuk mencegah delivery ganda pada kanal yang sama.

Trigger berjalan dalam transaksi yang sama dengan insert submission atau insert review. Jika pencatatan notifikasi atau outbox gagal, operasi sumber ikut mengalami rollback.

Tidak ada pengiriman email eksternal yang dilakukan langsung oleh database trigger. Trigger hanya membuat notification dan delivery outbox row. Pengiriman eksternal dilakukan oleh backend worker.

Untuk email, worker menggunakan idempotency key deterministik:

`notification-delivery-<delivery_id>`

Key yang sama dipakai ketika delivery dicoba kembali. Resend menyimpan idempotency key selama 24 jam dan mengharuskan payload retry tetap sama. Karena itu, mekanisme ini mengurangi risiko email ganda, tetapi tidak menjamin deduplikasi tanpa batas waktu.

Referensi: [Resend - Idempotency Keys](https://resend.com/changelog/idempotency-keys).

## 5. Delivery Status

Tabel `public.notification_deliveries` digunakan untuk mencatat status delivery setiap kanal.

| Status | Keterangan |
|---|---|
| `pending` | Menunggu proses worker atau waktu retry berikutnya. |
| `delivered` | Provider menerima permintaan pengiriman email dan worker berhasil menyimpan hasil delivery. Untuk in-app, notifikasi sudah tersedia di inbox, bukan berarti sudah dibaca pengguna. |
| `failed` | Pengiriman gagal secara permanen, alamat email penerima tidak tersedia, atau batas percobaan telah tercapai. |
| `skipped` | Kanal email dilewati karena event tidak didukung oleh email worker. |

Kolom tambahan untuk pengelolaan email worker:

| Kolom | Fungsi |
|---|---|
| `lease_token` | Token unik untuk worker yang sedang memegang delivery. |
| `lease_until` | Batas waktu berlakunya lease. |
| `next_attempt_at` | Waktu paling awal delivery dapat dicoba kembali. |
| `provider_message_id` | ID pesan dari Resend. |
| `updated_at` | Waktu terakhir state delivery diperbarui. |

`attempt_count` bertambah ketika delivery berhasil di-claim oleh worker. `last_attempt_at` mencatat waktu delivery terakhir di-claim oleh worker, sedangkan `last_error` menyimpan informasi kegagalan terakhir.

Untuk status `delivered`, `delivered_at` diisi setelah provider menerima permintaan pengiriman dan worker berhasil memperbarui database.

Status `delivered` sendiri bukan bukti bahwa email pasti masuk ke inbox penerima. Status inbox perlu diperiksa melalui provider atau mailbox.

Status baca notifikasi in-app tetap dikelola melalui kolom `notifications.is_read` dan `notifications.read_at`.

## 6. Email Delivery Worker

### 6.1 Arsitektur

Email delivery menggunakan Resend sebagai provider dan tabel `notification_deliveries` sebagai transactional outbox.

Komponen implementasi:

| File | Tanggung jawab |
|---|---|
| `lib/supabase/service.js` | Membuat Supabase service-role client untuk proses server-side. |
| `lib/server/notification/email.adapter.js` | Adapter pengiriman email menggunakan Resend SDK. |
| `lib/server/notification/email-delivery.service.js` | Mengambil delivery pending, mengirim email, dan memperbarui status delivery. |
| `app/api/internal/notifications/dispatch/route.js` | Internal API untuk menjalankan worker. |
| `supabase/migrations/011_notification_email_worker.sql` | Menambahkan lease, retry scheduling, provider tracking, dan RPC worker. |

### 6.2 Proses Claim

RPC:

`claim_notification_email_deliveries(p_batch_size, p_lease_seconds, p_max_attempts)`

Fungsi ini mengambil email pending secara atomik menggunakan:

`FOR UPDATE SKIP LOCKED`

Setiap delivery yang berhasil di-claim memperoleh:

- Lease token baru.
- Lease expiration time.
- Tambahan `attempt_count`.
- `last_attempt_at` terbaru.

Worker hanya memproses event `submission.created`.

Delivery email dengan event yang tidak didukung akan diubah menjadi `skipped`. Delivery dengan alamat email penerima yang tidak tersedia akan diubah menjadi `failed`.

Claim hanya mengambil delivery yang:

- Memiliki status `pending`.
- Waktu `next_attempt_at` sudah tercapai.
- Lease sebelumnya sudah tidak aktif atau belum ada.
- Belum mencapai batas maksimum percobaan.
- Memiliki alamat email penerima yang valid.

`SKIP LOCKED` memungkinkan beberapa worker berjalan tanpa mengambil row yang sedang dikunci oleh worker lain.

### 6.3 Email Provider

Email dikirim menggunakan package `resend`.

Adapter mendukung data:

- Recipient.
- Subject.
- HTML content.
- Plain text.
- Optional reply-to.
- Idempotency key.
- Optional tags.

Delivery service saat ini mengirim recipient, subject, HTML, plain text, idempotency key, dan event tags. Reply-to didukung oleh adapter, tetapi tidak dikirim oleh delivery service saat ini.

Konten HTML dihasilkan oleh delivery service dengan melakukan escaping pada title dan body untuk menghindari penyisipan HTML yang tidak diinginkan.

Adapter mengembalikan:

- `provider`: `resend`.
- `messageId`: ID pesan yang diberikan Resend.

Provider error dikategorikan menjadi retryable atau non-retryable untuk menentukan tindakan selanjutnya.

### 6.4 Completion

RPC:

`complete_notification_email_delivery(p_delivery_id, p_lease_token, p_provider_message_id)`

Jika email berhasil diterima provider, worker memanggil RPC completion untuk:

- Mengubah status menjadi `delivered`.
- Mengisi `delivered_at`.
- Menyimpan `provider_message_id`.
- Menghapus `lease_token` dan `lease_until`.
- Menghapus `last_error`.
- Memperbarui `updated_at`.

RPC memeriksa delivery ID, status pending, lease token, dan masa berlaku lease. Lease yang sudah kedaluwarsa tidak boleh digunakan untuk menyelesaikan delivery.

RPC mengembalikan Boolean untuk menunjukkan apakah pembaruan delivery berhasil dilakukan.

### 6.5 Failure dan Retry

RPC:

`fail_notification_email_delivery(p_delivery_id, p_lease_token, p_error, p_retryable, p_max_attempts)`

Jika pengiriman gagal, database menentukan apakah delivery akan dicoba kembali atau berakhir dengan status `failed`.

Jadwal exponential backoff yang diterapkan dengan konfigurasi maksimum lima percobaan saat ini:

| Attempt | Jeda retry |
|---|---:|
| 1 | 30 detik |
| 2 | 60 detik |
| 3 | 120 detik |
| 4 | 240 detik |
| 5 | Tidak ada retry; status menjadi `failed` jika masih gagal |

Konfigurasi worker pada endpoint dispatch:

| Parameter | Nilai |
|---|---:|
| Batch size | 10 delivery |
| Lease duration | 120 detik |
| Maximum attempts | 5 |

RPC failure juga memeriksa lease token dan masa berlaku lease. Jika lease hilang atau sudah kedaluwarsa, RPC mengembalikan `lease_lost` dan tidak mengubah delivery.

Jika provider sudah menerima email tetapi RPC completion gagal, worker tidak langsung menandai delivery sebagai failed. Lease dibiarkan kedaluwarsa agar delivery dapat diambil kembali. Retry menggunakan idempotency key dan payload yang sama.

Idempotency Resend memiliki batas waktu 24 jam. Jika pemulihan terjadi setelah jangka waktu itu, deduplikasi dari provider tidak lagi dijamin.

## 7. Internal Dispatch API

Endpoint:

`POST /api/internal/notifications/dispatch`

Endpoint ini digunakan untuk menjalankan email delivery worker.

Autentikasi menggunakan header:

`Authorization: Bearer <INTERNAL_NOTIFICATION_DISPATCH_SECRET>`

Secret dibandingkan menggunakan `timingSafeEqual`, setelah panjang input dipastikan sama.

Endpoint melakukan pemeriksaan:

- Internal dispatch secret tersedia.
- Authorization header valid.
- Supabase URL tersedia.
- Supabase secret key tersedia.
- Resend API key tersedia.
- Resend sender address tersedia.

Jika semua konfigurasi benar, endpoint membuat service client dan Resend adapter, lalu menjalankan `processPendingEmailDeliveries()`.

Response berisi:

- `status`
- `processedAt`
- `claimed`
- `delivered`
- `retryScheduled`
- `permanentlyFailed`
- `leaseLost`
- `errors`

Response sukses menggunakan format standar API project dengan hasil worker berada di dalam properti `data`.

Endpoint tidak menerima recipient atau perubahan payload delivery dari request body. Recipient dan isi email diambil dari database.

Endpoint tidak ditujukan untuk akses publik atau dipanggil langsung oleh browser. Gunakan hanya dari lingkungan internal yang memegang dispatch secret.

## 8. Environment Configuration

Tambahan konfigurasi di `.env.example`:

```env
# Resend email delivery
RESEND_API_KEY=
RESEND_FROM_EMAIL=

# Internal notification worker authentication
INTERNAL_NOTIFICATION_DISPATCH_SECRET=
```

Variabel Supabase yang sudah digunakan project:

```env
NEXT_PUBLIC_SUPABASE_URL=
SUPABASE_SECRET_KEY=
```

Keterangan:

| Environment variable | Fungsi |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL project Supabase. |
| `SUPABASE_SECRET_KEY` | Secret key untuk service-role client server-side. |
| `RESEND_API_KEY` | API key untuk autentikasi Resend. |
| `RESEND_FROM_EMAIL` | Alamat pengirim email. |
| `INTERNAL_NOTIFICATION_DISPATCH_SECRET` | Secret untuk mengamankan internal dispatch endpoint. |

Nilai rahasia harus disimpan di `.env` lokal atau secret manager deployment. Jangan menyimpan API key atau dispatch secret di repository.

File `.env*` telah diatur dalam `.gitignore`, dengan pengecualian untuk `.env.example`.

### 8.1 Development tanpa Domain Sendiri

Pengujian lokal dapat menggunakan sender bawaan Resend:

```env
RESEND_FROM_EMAIL="Bite N Byte <onboarding@resend.dev>"
```

Sender bawaan tersebut memiliki batasan penerima untuk pengujian. Pengiriman dengan sender ini hanya boleh diarahkan ke alamat email yang terkait dengan akun Resend.

Untuk mengirim email ke Admin lain menggunakan domain aplikasi, tim perlu memiliki dan memverifikasi domain pengirim di Resend, serta mengatur DNS records yang diminta provider.

Saat konfigurasi `.env` berubah, restart development server agar environment terbaru terbaca.

## 9. Menjalankan Worker Secara Lokal

Project saat ini masih berjalan secara lokal. Scheduler otomatis belum dikonfigurasi.

Selama development, worker dijalankan secara manual melalui endpoint dispatch.

### 9.1 Menjalankan Next.js

```powershell
npm run dev
```

Pastikan aplikasi berjalan di:

`http://localhost:3000`

### 9.2 Memanggil Dispatch Endpoint

Buka terminal PowerShell kedua di root project:

```powershell
$secretLine = Get-Content .\.env |
  Where-Object { $_ -match '^INTERNAL_NOTIFICATION_DISPATCH_SECRET=' } |
  Select-Object -First 1

if (-not $secretLine) {
    throw "INTERNAL_NOTIFICATION_DISPATCH_SECRET tidak ditemukan"
}

$secret = $secretLine.Substring(
    "INTERNAL_NOTIFICATION_DISPATCH_SECRET=".Length
).Trim().Trim('"').Trim("'")

if (-not $secret) {
    throw "Internal dispatch secret kosong"
}

try {
    $response = Invoke-RestMethod `
      -Uri "http://localhost:3000/api/internal/notifications/dispatch" `
      -Method POST `
      -Headers @{
          Authorization = "Bearer $secret"
      }

    $response | ConvertTo-Json -Depth 10
}
finally {
    $secret = $null
    $secretLine = $null
}
```

Response berhasil memiliki struktur seperti:

```json
{
  "data": {
    "status": "completed",
    "claimed": 1,
    "delivered": 1,
    "retryScheduled": 0,
    "permanentlyFailed": 0,
    "leaseLost": 0,
    "errors": []
  }
}
```

Nilai metrik bergantung pada kondisi outbox ketika endpoint dipanggil. Response aktual juga menyertakan `processedAt`.

### 9.3 Scheduler

Scheduler otomatis belum dibuat karena aplikasi masih berjalan secara lokal dan platform deployment belum dikonfirmasi.

Ketika aplikasi sudah memiliki deployment publik, scheduler dapat ditambahkan untuk memanggil endpoint dispatch secara berkala. Scheduler harus menggunakan HTTPS dan mengirim dispatch secret melalui Authorization header.

Jangan mengandalkan browser atau aplikasi pengguna yang sedang terbuka untuk menjalankan pengiriman email otomatis.

## 10. Security

Implementasi menerapkan batasan keamanan berikut:

- Trigger functions menggunakan `SECURITY DEFINER` dan `SET search_path = ''`.
- Fungsi trigger notification dan ketiga RPC email worker menggunakan schema-qualified name.
- EXECUTE pada trigger functions dicabut dari `PUBLIC`, `anon`, dan `authenticated`.
- `notification_deliveries` mengaktifkan RLS dan tidak memberikan privilege kepada browser roles.
- Worker menggunakan Supabase service-role client hanya pada server.
- Ketiga RPC email worker menggunakan `SECURITY DEFINER` dan `SET search_path = ''`.
- EXECUTE ketiga RPC email worker diberikan kepada `service_role`, bukan `anon` atau `authenticated`.
- Dispatch endpoint memerlukan Bearer secret dan membandingkan secret menggunakan `timingSafeEqual`.
- Secret dan API key tidak boleh dikirim ke frontend, query parameter, response, atau Git repository.
- Lease token dan masa berlaku lease diperiksa pada operasi completion dan failure.
- Catatan review yang tidak visible bagi applicant tidak dimasukkan ke payload notifikasi.

## 11. Migration dan Database Verification

Migration terkait notification:

| Migration | Fungsi |
|---|---|
| `007_submission_notification_triggers.sql` | Membuat event key, delivery outbox, dan trigger notifikasi. |
| `009_review_resubmission.sql` | Workflow review dan resubmission. |
| `010_attachment_policy_cleanup.sql` | Pembersihan policy attachment. |
| `011_notification_email_worker.sql` | Lease, retry scheduling, provider tracking, dan RPC email worker. |

Migration `007`, `009`, `010`, dan `011` telah diterapkan atau diverifikasi pada Supabase Development. Migration `008` merupakan migration fitur P2 dan harus dipastikan telah diterapkan pada environment yang digunakan.

Migration email worker menambahkan kolom:

- `lease_token`
- `lease_until`
- `next_attempt_at`
- `provider_message_id`
- `updated_at`

Ketiga RPC yang dibuat:

| RPC | Return |
|---|---|
| `claim_notification_email_deliveries` | Daftar delivery yang berhasil di-claim. |
| `complete_notification_email_delivery` | Boolean. |
| `fail_notification_email_delivery` | Status `pending`, `failed`, atau `lease_lost`. |

### 11.1 Query Verifikasi Kolom

```sql
SELECT
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'notification_deliveries'
  AND column_name IN (
      'lease_token',
      'lease_until',
      'next_attempt_at',
      'provider_message_id',
      'updated_at'
  )
ORDER BY column_name;
```

### 11.2 Query Verifikasi RPC dan Permission

```sql
SELECT
    p.proname AS function_name,
    pg_get_function_identity_arguments(p.oid) AS arguments,
    pg_get_function_result(p.oid) AS return_type,
    p.prosecdef AS security_definer,
    has_function_privilege(
        'service_role', p.oid, 'EXECUTE'
    ) AS service_role_can_execute,
    has_function_privilege(
        'anon', p.oid, 'EXECUTE'
    ) AS anon_can_execute,
    has_function_privilege(
        'authenticated', p.oid, 'EXECUTE'
    ) AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n
    ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
      'claim_notification_email_deliveries',
      'complete_notification_email_delivery',
      'fail_notification_email_delivery'
  )
ORDER BY p.proname;
```

Expected result:

- Ketiga fungsi ditemukan.
- `security_definer = TRUE`.
- `service_role_can_execute = TRUE`.
- `anon_can_execute = FALSE`.
- `authenticated_can_execute = FALSE`.

### 11.3 Query Verifikasi Trigger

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

### 11.4 Query Verifikasi Delivery

```sql
SELECT
    notification.event,
    notification.submission_id,
    notification.recipient_id,
    notification.title,
    delivery.channel,
    delivery.status,
    delivery.attempt_count,
    delivery.last_attempt_at,
    delivery.delivered_at,
    delivery.provider_message_id,
    delivery.last_error,
    notification.created_at
FROM public.notifications AS notification
LEFT JOIN public.notification_deliveries AS delivery
    ON delivery.notification_id = notification.id
WHERE notification.event IN (
    'submission.created',
    'submission.status_changed'
)
ORDER BY notification.created_at DESC
LIMIT 30;
```

Jangan menjalankan claim RPC secara manual ketika sedang memeriksa antrean. RPC claim dapat mengubah status dan mengambil delivery pending.

## 12. Automated Verification

### 12.1 Notification Event Migration

Migration:

`supabase/migrations/007_submission_notification_triggers.sql`

Structural test:

`tests/notification-event-integration.migration.test.mjs`

Test memeriksa struktur event key, tabel outbox, trigger submission, trigger review, dan security function.

### 12.2 Email Worker Migration

Migration:

`supabase/migrations/011_notification_email_worker.sql`

Test:

`tests/notification-email-worker.migration.test.mjs`

Hasil:

- Email worker migration structural test: 12/12 PASS.

Test memeriksa:

- Kolom lease dan provider tracking.
- Atomic claim menggunakan `SKIP LOCKED`.
- Validasi parameter RPC.
- Event yang didukung.
- Return fields untuk delivery service.
- Lease token dan expiration check.
- Retry dan permanent failure.
- Pembatasan EXECUTE kepada `service_role`.

### 12.3 Email Adapter

Test:

`tests/email.adapter.test.mjs`

Hasil:

- Email adapter unit test: 18/18 PASS.

Test menggunakan mock Resend client, tanpa mengirim email sungguhan. Skenario yang diuji mencakup validasi input, recipient, sender, content, tags, idempotency key, provider error, dan response validation.

### 12.4 Email Delivery Service

Test:

`tests/email-delivery.service.test.mjs`

Hasil:

- Email delivery service unit test: 20/20 PASS.

Test menggunakan mock Supabase RPC dan mock email adapter, mencakup:

- Validasi konfigurasi worker.
- Claim pending delivery.
- Pengiriman dan completion.
- Retryable dan non-retryable error.
- Failure update error.
- Lost lease.
- HTML escaping.
- Idempotency key yang tetap sama setelah lease diperbarui.

### 12.5 Full Project Verification

Hasil validasi terakhir:

| Verification | Result |
|---|---|
| Full automated test suite | 274/274 PASS |
| Notification event migration test | 11/11 PASS |
| Email worker migration test | 12/12 PASS |
| Email adapter test | 18/18 PASS |
| Email delivery service test | 20/20 PASS |
| ESLint | PASS |
| Next.js production build | PASS |
| Static page generation | 63/63 |
| `git diff --check` | PASS |

Peringatan Node.js `MODULE_TYPELESS_PACKAGE_JSON` masih muncul ketika menjalankan sebagian test. Peringatan tersebut tidak menyebabkan test gagal. Build juga pernah menampilkan peringatan lokasi `package-lock.json` di luar repository, tetapi production build tetap berhasil.

## 13. Functional Test Results - Supabase Development

Pengujian fungsional notification event dilakukan pada Supabase Development menggunakan dua akun dengan role berbeda:

- Akun User untuk membuat submission.
- Akun Admin untuk melakukan review submission.

Pengujian dilakukan melalui Supabase Auth dan RPC, tanpa bergantung pada frontend.

### 13.1 Test - User Membuat Claim Submission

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

### 13.2 Test - Admin Meminta Revisi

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

### 13.3 Test - Email Delivery melalui Resend

**Scenario:** Email worker mengambil satu delivery pending untuk event `submission.created` dan mengirim email kepada Admin.

Konfigurasi development menggunakan Resend dengan sender testing bawaan:

`Bite N Byte <onboarding@resend.dev>`

Penerima pengujian merupakan alamat email yang terkait dengan akun Resend.

Proses yang diuji:

1. Development server Next.js dijalankan secara lokal.
2. Endpoint `POST /api/internal/notifications/dispatch` dipanggil dengan Bearer secret.
3. Worker melakukan claim terhadap satu email pending.
4. Resend menerima permintaan pengiriman dan mengembalikan message ID.
5. Worker memperbarui row outbox menjadi `delivered`.

Response aktual:

| Metric | Result |
|---|---:|
| `claimed` | 1 |
| `delivered` | 1 |
| `retryScheduled` | 0 |
| `permanentlyFailed` | 0 |
| `leaseLost` | 0 |
| `errors` | 0 |

Verifikasi database:

| Field | Result |
|---|---|
| Event | `submission.created` |
| Status | `delivered` |
| Attempt count | 1 |
| `last_attempt_at` | Terisi |
| `delivered_at` | Terisi |
| `provider_message_id` | Terisi |
| `last_error` | `NULL` |

Email pengujian juga telah dikonfirmasi masuk ke inbox Gmail penerima.

**Result: PASS**

Pengujian ini membuktikan alur end-to-end dari Supabase outbox hingga email diterima inbox pada environment Development. Pengiriman ke alamat Admin lain masih membutuhkan sender domain yang diverifikasi di Resend.

## 14. Remaining Tests and Limitations

| Item | Status |
|---|---|
| Claim submission notification | Tested - PASS |
| Admin review notification | Tested - PASS |
| Email delivery `submission.created` melalui Resend | Tested end-to-end - PASS |
| Email delivery status dan provider message ID | Tested - PASS |
| Retryable provider error | Unit tested - PASS |
| Permanent provider failure | Unit tested - PASS |
| Lease expiration and lease loss | Structural/unit tested - PASS |
| Idempotency key reuse during retry | Unit tested - PASS |
| Correction submission notification | Not yet functionally tested |
| Promotion submission notification | Not yet functionally tested |
| Hidden review note (`visible_to_applicant = FALSE`) | Not yet functionally tested |
| Event idempotency under concurrent database requests | Not yet functionally tested against PostgreSQL |
| Resubmission, cancellation, and expiry without review notification | Not yet functionally tested |
| Automatic payment expiry scheduler | Not implemented |
| In-app notification UI | Depends on frontend integration |
| Automated email scheduler | Not configured; application still runs locally |
| Production sender domain | Not configured; using Resend testing sender |

## 15. Conclusion

Notification Event Integration pada Supabase Development telah berhasil diuji untuk pembuatan submission oleh User dan review oleh Admin.

Email Delivery Worker juga telah diimplementasikan menggunakan Resend dengan transactional outbox, atomic claim, lease management, retry scheduling, idempotency key, dan delivery tracking.

Pengujian end-to-end di Development berhasil memproses satu email `submission.created` sampai email diterima di inbox Gmail. Status delivery dan provider message ID juga berhasil disimpan di Supabase.

Email worker saat ini dapat dijalankan secara manual melalui internal dispatch endpoint selama development lokal.

Pekerjaan lanjutan yang belum diselesaikan adalah konfigurasi scheduler setelah deployment, implementasi automatic payment expiry scheduler, verifikasi domain pengirim untuk pengiriman ke seluruh Admin, serta pengujian skenario event tambahan dan konkurensi database.