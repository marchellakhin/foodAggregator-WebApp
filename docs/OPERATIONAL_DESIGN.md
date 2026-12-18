# P3 Operational Backend — Implementation Status

**Status:** Implementasi Sprint 1–3 sudah berjalan; Sprint 4 P3 sedang diselesaikan bertahap. Dokumen desain awal yang tersimpan sebelumnya telah dipindahkan ke `docs/archive/OPERATIONAL_DESIGN_DRAFT.md` dan tidak lagi menjadi acuan implementasi aktif.

Dokumen ini hanya merupakan indeks status dan batas scope. Kontrak endpoint dan aturan teknis yang lebih rinci berada pada dokumen khusus berikut.

## Dokumen acuan aktif

| Area | Dokumen acuan |
|---|---|
| Kebutuhan produk dan alur pengguna | `README.md` |
| Rencana sprint dan ownership | `SPRINT_PLAN.md` |
| Auth dan role P2 | `docs/API_CONTRACT.md`, `docs/INTEGRATION_GUIDE.md` |
| API katalog P2 | `docs/CATALOG_API_CONTRACT.md` |
| API operasional P3 | `docs/API_CONTRACT_REVISED.md` |
| Notification event, outbox, email worker, dan scheduler | `docs/NOTIFICATION_EVENT_INTEGRATION.md` |
| Import katalog | `docs/CATALOG_IMPORT_FORMAT.md` |
| Data demo | `docs/SEED_DATA.md` |
| Kelayakan payment gateway dan batas implementasi pembayaran | `docs/PAYMENT_GATEWAY_FEASIBILITY.md` |

## 1. Scope dan ownership

P3 memiliki domain submission UMKM (claim, correction, promotion), paket promosi, review, attachment pengajuan, notifikasi pengajuan, dan fondasi invoice/payment/refund. P3 menggunakan auth, role, dan katalog P2; P3 tidak mengambil alih kepemilikan tabel katalog.

## 2. Implementasi database

Migration repository saat ini tersedia berurutan dari `001_initial_schema.sql` sampai `021_admin_refund_retry.sql`. Migration 019 adalah schema sumber P2 yang telah dibuat melalui SQL Editor dan dicatat sebagai applied; migration 020 menambahkan kompatibilitas event/projection P2-P3.

Migration operasional P3 utama:

- `002_operational_schema.sql` — submission, detail, paket, review, attachment, invoice, promotion, policy, dan fungsi awal verifikasi claim.
- `003_create_umkm_submission_rpcs.sql` — RPC pembuatan claim, correction, dan promotion.
- `004_attachment_orphan_cleanup.sql` dan `010_attachment_policy_cleanup.sql` — pembersihan metadata/object attachment yang tidak konsisten dan pengetatan policy Storage.
- `007_submission_notification_triggers.sql` — notifikasi pengajuan baru kepada Admin dan perubahan status review kepada pemohon.
- `009_review_resubmission.sql` — review atomik, resubmit, cancellation, dan metadata revision.
- `011_notification_email_worker.sql` — outbox worker, lease, retry, dan provider tracking.
- `012_p3_sprint3_integration_completion.sql` — status verifikasi publik batch, validasi tanggal mulai promosi di masa depan, perluasan event CHECK constraint, notifikasi resubmit untuk Admin, dan dukungan email event resubmit.
- `013_midtrans_webhook.sql` — identitas transaksi Midtrans dan RPC pemrosesan webhook idempotent.
- `014_late_promotion_payment_actions.sql` — Cancel/Refund pembayaran setelah tanggal mulai, reference stabil, lease, dan recovery.
- `015_payment_invoice_expiry.sql` — rekonsiliasi invoice lewat deadline, expiry targeted, dan sinkronisasi status submission.
- `016_paid_promotion_schedule_and_feed.sql` — pembuatan jadwal dari snapshot setelah pembayaran terverifikasi dan RPC publik untuk Explore promotion feed.
- `017_operational_stats_refund_review.sql` — RPC statistik operasional P3 dan antrean baca-saja untuk refund yang gagal atau membutuhkan penanganan manual.
- `018_notification_lifecycle_and_catalog_price_alerts.sql` — dispatch notifikasi promosi active/completed dan projection awal alert katalog P3.
- `019_sprint4_p2_price_sync.sql` — tabel job sync, freshness per offer-platform, stale alert, serta manual override milik P2.
- `020_p2_catalog_price_alert_compatibility.sql` — projection alert P3 berdasarkan eventKey P2, notifikasi Admin idempotent, dan reconciliation dari closed_at.
- `021_admin_refund_retry.sql` — claim atomik untuk retry refund Midtrans gagal oleh Admin, pencatatan Admin terakhir, serta lease dan penggunaan refund key yang sudah tersimpan.

Migration harus diterapkan berurutan pada Supabase target. Menambahkan file migration ke repository tidak otomatis menerapkannya ke project Supabase.

## 3. Batas fitur yang belum selesai

Hal-hal berikut bukan klaim bahwa Sprint 1–3 sudah memiliki integrasi transaksi penuh:

- Fondasi checkout Midtrans Snap, webhook, verifikasi/reconciliation, invoice expiry, dan Cancel/Refund late payment tersedia pada implementasi Sprint 4. Pengujian transaksi Sandbox end-to-end tetap perlu dilakukan.
- Jadwal promosi dibuat dari pembayaran terverifikasi; status scheduled/active/completed dihitung dari record dan waktu, dan worker notifikasi lifecycle tersedia pada Checkpoint 7; aktivasi jadwal memerlukan workflow GitHub Actions pada default branch.
- Checkpoint 6 menyediakan endpoint statistik operasional P3 dan antrean refund review Admin. Migration 021 menambahkan retry otomatis untuk refund Midtrans berstatus failed; kasus manual_required tetap dibatasi dari retry otomatis.
- Pengiriman email otomatis membutuhkan konfigurasi GitHub Actions repository variable/secret, URL deployment HTTPS, serta kredensial dan sender Resend yang valid.
- Domain pengirim Resend harus diverifikasi untuk mengirim ke seluruh alamat Admin sesuai kebijakan Resend.
- In-app notification UI merupakan integrasi frontend dan bukan bagian dari worker email.

## 4. Aturan operasional penting

- Applicant ID dan role berasal dari session terverifikasi, tidak dipercaya dari request body.
- Dokumen submission berada di private Storage bucket; metadata file tidak berarti file publik.
- Status verifikasi publik hanya berupa boolean `isVerified`; identitas pemohon dan bukti claim tidak diekspos.
- Paket promosi dinonaktifkan secara soft-delete agar snapshot dan referensi submission lama tetap konsisten.
- Koreksi otomatis menggunakan service katalog P2; tidak ada direct table write oleh P3 untuk bypass ownership P2.
- Secret Supabase, Resend, dan internal dispatch tidak boleh masuk repository atau frontend.

## 5. Cara memverifikasi kondisi aktual

1. Pastikan migration `001`–`021` tercatat pada migration history Supabase. Migration 019 telah dijalankan manual melalui SQL Editor dan dicatat applied setelah struktur tabel, constraint, index, trigger, RLS, dan grant diverifikasi. Migration 020 juga telah dijalankan manual dan dicatat applied; projection, RPC, serta reconciliation telah diverifikasi melalui pengujian integrasi P2–P3.
2. Jalankan `npm ci` lalu `npm test`.
3. Jalankan `npm run lint` dan `npm run build`.
4. Konfigurasikan `APP_BASE_URL` (Repository Variable) dan `INTERNAL_NOTIFICATION_DISPATCH_SECRET` (Repository Secret) pada GitHub Actions untuk scheduler email dan promotion lifecycle.
5. Konfigurasikan `INTERNAL_CATALOG_ALERT_EVENT_SECRET` pada deployment dan GitHub Actions, serta `INTERNAL_CATALOG_ALERT_BASE_URL` (atau `APP_BASE_URL`) untuk HTTP event sink P2.
6. Verifikasi event, `notification_deliveries`, email provider, catalog-price alert projection, dan response endpoint pada Supabase/deployment yang benar-benar digunakan.

Status test dari suatu environment harus dicatat bersama tanggal dan konteks environment; jangan menyalin angka test lama sebagai hasil verifikasi terbaru.
