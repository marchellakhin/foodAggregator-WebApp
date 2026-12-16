# Notification Event Integration and Email Delivery

Status: Implemented with deployment configuration required
Last updated: 15 December 2026


## 1. Scope Event

| Event | Source | Recipient | Channel |
|---|---|---|---|
| `submission.created` | `AFTER INSERT` pada `public.umkm_submissions` | Semua user dengan role `admin` | In-app dan email |
| `submission.resubmitted` | `AFTER UPDATE` pada `public.umkm_submissions` untuk transisi resubmit yang valid | Semua user dengan role `admin` | In-app dan email |
| `submission.status_changed` | `AFTER INSERT` pada `public.submission_reviews` | `applicant_id` dari submission | In-app |
| `promotion.status_changed` | RPC lifecycle worker untuk waktu mulai/akhir promosi | `applicant_id` dari submission | In-app |
| `catalog.price_update_stale` | Internal event dari P2 setelah >24 jam | Semua Admin | In-app + active-alert projection |

Ketiga RPC pembuatan pengajuan (`claim`, `correction`, dan `promotion`) memasukkan row ke `umkm_submissions`. Satu trigger pada parent table tersebut menangani ketiganya.

Function `review_umkm_submission()` memperbarui status submission dan memasukkan row ke `submission_reviews` dalam transaksi yang sama. Trigger review membaca status terbaru dari `umkm_submissions` setelah perubahan tersebut.

Email eksternal untuk Admin diaktifkan pada event `submission.created` dan `submission.resubmitted`. Perubahan status pengajuan untuk applicant tetap menggunakan notifikasi in-app.

## 2. Trigger Status dan Batasan Event

Trigger perubahan status dipasang pada `submission_reviews`, bukan pada setiap `UPDATE` di `umkm_submissions`.

Tujuannya adalah memastikan notifikasi `submission.status_changed` hanya dibuat ketika Admin melakukan tindakan review.

Peristiwa berikut tidak menghasilkan notifikasi review:

- User mengirim ulang pengajuan melalui `resubmit_umkm_submission_with_details`; tindakan ini memiliki event khusus `submission.resubmitted`, bukan `submission.status_changed`.
- User membatalkan pengajuan promosi melalui `cancel_umkm_promotion_submission`.
- Perubahan status menjadi `expired` melalui proses operasional di luar Admin review.
- Perubahan status operasional lain yang tidak membuat row Admin review.

Status `expired` yang diperbarui melalui proses operasional tidak menghasilkan notifikasi review karena trigger hanya dipasang pada `submission_reviews`. Trigger resubmit terpisah hanya berjalan ketika status berubah dari `revision_requested`/`rejected` menjadi `pending_approval` dan revision number bertambah satu.

Invoice expiry dan payment reconciliation tersedia melalui worker Checkpoint 4 (`/api/internal/payments/reconcile`) dan workflow `.github/workflows/reconcile-promotion-payments.yml`; pengujian Midtrans Sandbox end-to-end tetap memerlukan transaksi sandbox.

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

### 3.2 Admin - `submission.resubmitted`

Notifikasi dibuat untuk setiap user dengan role `admin` ketika pemilik mengirim ulang pengajuan dari status `revision_requested` atau `rejected`.

Kolom notifikasi:

- `recipient_id`: `user_roles.user_id` untuk role `admin`.
- `event`: `submission.resubmitted`.
- `submission_id`: ID pengajuan yang sama; resubmit tidak membuat parent submission baru.
- `title`: `Pengajuan UMKM dikirim ulang`.
- `body`: Jenis pengajuan, nama restoran, status sebelumnya, dan informasi bahwa pengajuan menunggu review.
- `data`: `submissionType`, `restaurantId`, `restaurantName`, `status`, `previousStatus`, `revisionNumber`, dan `occurredAt`.

Delivery:

- `in_app`: `delivered` setelah row notifikasi berhasil dibuat.
- `email`: `pending`, kemudian diproses oleh email delivery worker.

Trigger hanya berjalan untuk perubahan status/revision yang sesuai; update metadata biasa tidak menghasilkan event.

### 3.3 User - `submission.status_changed`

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

Setiap notifikasi yang dihasilkan oleh ketiga trigger P3 menggunakan `event_key` yang mengidentifikasi sumber event dan penerimanya.

Format event key:

- `submission.created:<submission_id>:<admin_user_id>`
- `submission.resubmitted:<submission_id>:<revision_number>:<admin_user_id>`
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
| `supabase/migrations/011_notification_email_worker.sql` | Menambahkan lease, retry scheduling, provider tracking, dan RPC worker awal. |
| `supabase/migrations/012_integration_completion.sql` | Memperluas CHECK constraint `notifications.event`, menambahkan trigger/outbox event resubmit, dan memperluas event yang dapat di-claim worker. |
| `.github/workflows/dispatch-umkm-notifications.yml` | Menjalankan dispatch endpoint secara terjadwal setiap lima menit UTC. |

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

Worker memproses event `submission.created` dan `submission.resubmitted` setelah migration `012` diterapkan.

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

Worker dapat dijalankan manual saat development dan otomatis setelah deployment dengan GitHub Actions. Workflow scheduler berada pada `.github/workflows/dispatch-umkm-notifications.yml`.

Untuk scheduler GitHub Actions, konfigurasi berikut wajib di repository:

| Jenis | Nama | Nilai |
|---|---|---|
| Repository Variable | `APP_BASE_URL` | URL deployment aplikasi, tanpa path, wajib HTTPS; contoh `https://bite-n-byte.example.com` |
| Repository Secret | `INTERNAL_NOTIFICATION_DISPATCH_SECRET` | Secret yang sama dengan environment variable deployment |

Workflow menggunakan cron `*/5 * * * *` (setiap lima menit UTC) dan dapat dijalankan manual dari tab Actions. Scheduled workflow hanya dijalankan dari default branch, jadi file workflow harus sudah di-merge ke default branch. Pastikan GitHub Actions diaktifkan pada repository. GitHub Actions dapat menunda jadwal saat beban tinggi; interval lima menit bukan jaminan SLA atau waktu pengiriman email.

Kredensial Resend (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`) dan Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY`) tetap disimpan pada environment deployment aplikasi, bukan pada workflow scheduler.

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

Untuk deployment, gunakan workflow GitHub Actions yang sudah ditambahkan:

`.github/workflows/dispatch-umkm-notifications.yml`

Workflow melakukan POST ke `/api/internal/notifications/dispatch` setiap lima menit UTC menggunakan HTTPS dan Bearer secret. Pengaturan repository variable/secret dijelaskan pada Bagian 8. Jika default branch atau repository berbeda dari asumsi tim, sesuaikan aktivasi workflow sebelum mengandalkannya.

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
| `012_integration_completion.sql` | Status verifikasi katalog publik, validasi tanggal mulai promosi, event/trigger resubmit, dan dukungan worker email resubmit. |

Catatan penerapan sebelumnya pada Supabase Development mencakup migration `007`, `009`, `010`, dan `011`; status itu tidak otomatis membuktikan migration terbaru sudah terpasang. Migration `008` merupakan migration fitur P2 dan harus dipastikan telah diterapkan. Migration `012` baru ditambahkan pada repository dalam paket perbaikan ini dan belum diterapkan atau diuji secara fungsional terhadap Supabase target. Terapkan migration `012` setelah seluruh migration sebelumnya berhasil diterapkan.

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

### 11.3 Query Verifikasi RPC Status Verifikasi Publik

```sql
SELECT
    p.proname AS function_name,
    pg_get_function_identity_arguments(p.oid) AS arguments,
    pg_get_function_result(p.oid) AS return_type,
    p.prosecdef AS security_definer,
    has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can_execute,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname = 'get_restaurant_verification_statuses';
```

Expected result: satu fungsi ditemukan, `security_definer = TRUE`, dan `anon_can_execute` serta `authenticated_can_execute` bernilai `TRUE`. Fungsi hanya mengembalikan ID restoran dan boolean verifikasi; jangan menambahkan data applicant atau dokumen claim ke response publik.

### 11.4 Query Verifikasi Trigger

```sql
SELECT
    event_object_table,
    trigger_name,
    action_timing,
    event_manipulation
FROM information_schema.triggers
WHERE trigger_name IN (
    'trg_p3_umkm_submission_created_notification',
    'trg_p3_umkm_submission_reviewed_notification',
    'trg_p3_umkm_submission_resubmitted_notification',
    'trg_validate_future_promotion_starts_at'
)
ORDER BY event_object_table, trigger_name;
```

### 11.5 Query Verifikasi Delivery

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
    'submission.resubmitted',
    'submission.status_changed'
)
ORDER BY notification.created_at DESC
LIMIT 30;
```

Jangan menjalankan claim RPC secara manual ketika sedang memeriksa antrean. RPC claim dapat mengubah status dan mengambil delivery pending.

### 11.6 Query Verifikasi Event Constraint

```sql
SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.notifications'::regclass
  AND conname = 'notifications_event_check';
```

Pastikan definisi constraint mencakup `submission.resubmitted` bersama event lama.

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

Test menggunakan mock Resend client, tanpa mengirim email sungguhan. Skenario yang didefinisikan mencakup validasi input, recipient, sender, content, tags, idempotency key, provider error, dan response validation.

- Test suite berisi 18 test case.
- Test suite belum dapat dieksekusi pada audit ZIP 15 Desember 2026 karena package `resend` tidak terpasang setelah `npm ci` timeout. Jangan menganggap hasil PASS terbaru sebelum test dijalankan ulang pada environment dengan dependency lengkap.

### 12.4 Email Delivery Service

Test:

`tests/email-delivery.service.test.mjs`

Hasil pada audit ZIP 15 Desember 2026:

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

### 12.5 P3 Sprint 3 Integration Completion

Migration:

`supabase/migrations/012_integration_completion.sql`

Test struktural:

`tests/integration-completion.migration.test.mjs`

Migration ini menambahkan batch RPC status verifikasi publik, trigger validasi tanggal mulai promosi, event constraint `submission.resubmitted`, trigger notifikasi Admin/outbox pada resubmit, serta dukungan worker email untuk event tersebut. Test memeriksa kontrak SQL secara struktural; test ini tidak menggantikan penerapan dan pengujian fungsional pada PostgreSQL/Supabase aktual.

Hasil test pada audit ZIP 15 Desember 2026: 7/7 PASS untuk suite migration 012; tiga suite fokus katalog publik, submission, dan migration 012 menghasilkan 24/24 PASS.

### 12.6 Full Project Verification

Hasil verifikasi terbaru harus diperbarui setelah menjalankan perintah pada environment yang memiliki seluruh dependency. Jangan gunakan angka lama sebagai hasil terkini.

Perintah standar:

```bash
npm ci
npm test
npm run lint
npm run build
```

Catat tanggal, branch/commit, versi Node.js, serta ringkasan test/lint/build setelah semuanya dijalankan. Test struktural migration tidak membuktikan migration sudah diterapkan pada project Supabase; lakukan verifikasi database terpisah pada Bagian 11.

**Snapshot audit ZIP — 15 Desember 2026:**

| Pemeriksaan | Hasil pada environment audit |
|---|---|
| Node.js | `v22.16.0` |
| `npm ci` | Tidak selesai dalam batas waktu environment audit; dependency tidak terpasang |
| `npm test` | 263/266 PASS; 3 gagal karena dependency yang tidak tersedia, bukan assertion aplikasi |
| `npm run lint` | Belum dapat dijalankan karena dependency project belum terpasang |
| `npm run build` | Belum dapat dijalankan karena dependency project belum terpasang |
| 18 file test backend P3 (tanpa suite Resend yang membutuhkan package eksternal) | 188/188 PASS |
| Test fokus perubahan audit (katalog publik, submission, migration 012) | 24/24 PASS |

Dua test pada `tests/catalog.import.test.mjs` tidak dapat memuat `exceljs`; satu suite `tests/email.adapter.test.mjs` tidak dapat memuat `resend`. Jalankan ulang setelah `npm ci` berhasil pada mesin developer/CI. Angka ini merupakan snapshot environment audit, bukan hasil CI deployment.

## 13. Functional Test Results - Supabase Development

Catatan: hasil pada Bagian 13 merupakan catatan pengujian Supabase Development yang sudah dilakukan sebelumnya dan tidak direproduksi pada audit ZIP ini. Pengujian fungsional notification event dilakukan menggunakan dua akun dengan role berbeda:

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
| Claim submission notification | Ada catatan hasil Development PASS pada Bagian 13; belum direproduksi pada audit ZIP ini |
| Admin review notification | Ada catatan hasil Development PASS pada Bagian 13; belum direproduksi pada audit ZIP ini |
| Email delivery `submission.created` melalui Resend | Ada catatan pengujian end-to-end Development pada bagian 13; belum direproduksi pada audit ZIP ini |
| Email delivery status dan provider message ID | Ada catatan hasil Development PASS pada Bagian 13; belum direproduksi pada audit ZIP ini |
| Retryable provider error | Test unit tersedia; hasil ulang bergantung pada `npm test` dengan dependency lengkap |
| Permanent provider failure | Test unit tersedia; hasil ulang bergantung pada `npm test` dengan dependency lengkap |
| Lease expiration and lease loss | Structural/unit tested - PASS |
| Idempotency key reuse during retry | Unit tested - PASS |
| Correction submission notification | Not yet functionally tested |
| Promotion submission notification | Not yet functionally tested |
| Hidden review note (`visible_to_applicant = FALSE`) | Not yet functionally tested |
| Event idempotency under concurrent database requests | Not yet functionally tested against PostgreSQL |
| Resubmission trigger, cancellation, and expiry without review notification | Migration 012 menambahkan trigger resubmit; functional test PostgreSQL/Supabase untuk event ini masih perlu dilakukan |
| Automatic payment expiry scheduler | Implemented in Checkpoint 4; deployment scheduler and Midtrans Sandbox end-to-end must be verified |
| In-app notification UI | Depends on frontend integration |
| Promotion active/completed notification worker | Implemented in Checkpoint 7; workflow activation on default branch must be verified |
| P2 catalog stale event producer and closure state | P2 emits stale events and owns `closed_at`; P3 event consumer and reconciliation worker mirror the source state |
| Automated email scheduler | Workflow tersedia; perlu Repository Variable `APP_BASE_URL`, Repository Secret `INTERNAL_NOTIFICATION_DISPATCH_SECRET`, aktivasi pada default branch, dan konfigurasi deployment. Jadwal dapat tertunda dan bukan SLA. |
| Production sender domain | Not configured; using Resend testing sender |

## 15. Conclusion

Notification Event Integration pada Supabase Development telah berhasil diuji untuk pembuatan submission oleh User dan review oleh Admin.

Email Delivery Worker juga telah diimplementasikan menggunakan Resend dengan transactional outbox, atomic claim, lease management, retry scheduling, idempotency key, dan delivery tracking. Migration `012` memperluas event constraint, membuat notifikasi Admin saat resubmit, dan mengikutsertakan event tersebut pada worker email.

Pengujian end-to-end di Development berhasil memproses satu email `submission.created` sampai email diterima di inbox Gmail. Status delivery dan provider message ID juga berhasil disimpan di Supabase.

Email worker dapat dijalankan manual melalui internal dispatch endpoint dan otomatis melalui GitHub Actions setelah repository variable/secret dan deployment dikonfigurasi. Workflow scheduler di repository tidak berarti pengiriman sudah aktif sampai pengaturan tersebut dibuat.

Pekerjaan lanjutan yang belum diselesaikan adalah aktivasi workflow scheduler pada default branch, integrasi producer stale/recovered dari P2, verifikasi domain pengirim untuk seluruh Admin, serta pengujian skenario lifecycle/event dan konkurensi terhadap Supabase/PostgreSQL aktual.

## 16. Sprint 4 — Promotion Lifecycle and Catalog Price Alerts

### 16.1 Promotion lifecycle notifications

Migration `018_notification_lifecycle_and_catalog_price_alerts.sql` menambahkan RPC `dispatch_due_promotion_status_notifications(p_batch_size)`. Worker memeriksa promosi yang sudah mencapai `starts_at` atau `ends_at`, lalu membuat `promotion.status_changed` untuk applicant dengan status turunan `active` atau `completed`.

Eligibility mengikuti aturan feed: invoice harus berstatus `paid`, memiliki `paid_at` tidak melewati `due_at` maupun `starts_at`, `refund_status = not_requested`, `late_payment_action_status = not_required`, submission tidak dibatalkan/kedaluwarsa, dan restoran aktif. Event key memuat promotion ID, status lifecycle, dan applicant ID sehingga retry dan worker paralel tidak menggandakan notifikasi.

Endpoint internal: `POST /api/internal/notifications/promotion-lifecycle/dispatch`. Endpoint memakai `INTERNAL_NOTIFICATION_DISPATCH_SECRET`, service-role client, dan RPC migration 018. Workflow `.github/workflows/dispatch-promotion-lifecycle-notifications.yml` memanggil endpoint setiap lima menit UTC. Notification delivery untuk lifecycle promosi hanya `in_app`; email worker yang ada tetap dibatasi pada `submission.created` dan `submission.resubmitted`.

### 16.2 P2 -> P3 catalog price alert contract

P2 mendeteksi freshness harga/ketersediaan per offer-platform, mengelola lifecycle pada `public.catalog_stale_alerts`, dan mengirim event stale ke `POST /api/internal/notifications/catalog-price-alert`. Header autentikasi menggunakan `Authorization: Bearer <INTERNAL_CATALOG_ALERT_EVENT_SECRET>`.

Payload menggunakan kontrak resmi P2:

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

`eventKey` deterministik dan menjadi idempotency key utama. P2 memakai key yang sama saat alert terbuka dan membuat key baru untuk episode stale selanjutnya. Event dikirim saat alert baru dibuat atau severity meningkat. P3 memverifikasi payload dan mencari row sumber P2 berdasarkan `eventKey`; alert ID UUID, platform ID BIGINT, dan nama platform diambil dari database P2.

P3 mempertahankan ownership notifikasi dan projection. Setiap Admin menerima paling banyak satu notifikasi in-app per event key. Eskalasi severity memperbarui notifikasi yang sama. Dashboard membaca projection dari `public.catalog_price_alerts`; `dashboard` bukan channel delivery.

### 16.3 Recovery and reconciliation

P2 tidak mengirim event `catalog.price_update_recovered`. Saat data kembali fresh, P2 mengisi `closed_at` pada row `catalog_stale_alerts`. P3 membaca status tersebut melalui RPC reconciliation migration 020, memperbarui projection menjadi `resolved`, dan memperbarui metadata notifikasi yang sama tanpa mengubah `notifications.is_read`.

P2 mengirim stale event melalui HTTP event sink pada jalur sync manual dan scheduled. Jika pengiriman gagal, P2 tetap menyimpan event pada tabel sumber. Workflow `.github/workflows/reconcile-catalog-price-alerts.yml` memanggil `POST /api/internal/notifications/catalog-price-alert/reconcile` setiap 15 menit untuk memperbaiki event yang terlewat dan memproyeksikan perubahan `closed_at`.

Reconciliation menggunakan `source_updated_at` pada projection agar hanya membaca ulang alert P2 yang belum pernah diproyeksikan atau berubah sejak rekonsiliasi terakhir. P3 hanya membaca tabel P2; tidak ada mutasi ke tabel katalog milik P2.

### 16.4 Migration and deployment requirements

- Migration `019_sprint4_p2_price_sync.sql` adalah schema sumber P2. Pada Supabase Development, migration ini dijalankan manual melalui SQL Editor dan kemudian dicatat sebagai applied pada migration history.
- Migration `020_p2_catalog_price_alert_compatibility.sql` memperluas projection P3 dan menambahkan RPC event/reconciliation. Migration ini diterapkan setelah migration 019 tersedia.
- `INTERNAL_CATALOG_ALERT_EVENT_SECRET` harus sama pada runtime aplikasi dan GitHub Repository Secret.
- Production juga memerlukan `INTERNAL_CATALOG_ALERT_BASE_URL` (atau `APP_BASE_URL` / `NEXT_PUBLIC_SITE_URL`) berupa origin HTTPS.
- Repository Variable `APP_BASE_URL` harus menunjuk ke deployment HTTPS yang sama.
- Aktivasi workflow pada repository tidak membuktikan deployment telah berjalan; verifikasi response endpoint dan hasil reconciliation tetap diperlukan.
