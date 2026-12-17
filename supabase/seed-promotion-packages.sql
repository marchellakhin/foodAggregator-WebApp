-- Demo promotion packages for Bite N Byte Sandbox testing.
-- Idempotent seed: safe to run repeatedly after migration 002.
-- This file only inserts demo rows into the existing promotion_packages table.

BEGIN;

INSERT INTO public.promotion_packages (
    id,
    name,
    description,
    price_amount,
    currency,
    duration_days,
    terms,
    is_active
)
VALUES
    (
        '33333333-3333-4333-8333-333333333301',
        'Starter',
        'Tampil di rekomendasi selama 7 hari.',
        99000,
        'IDR',
        7,
        'Durasi 7 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.',
        TRUE
    ),
    (
        '33333333-3333-4333-8333-333333333302',
        'Growth',
        'Sorotan kategori selama 30 hari.',
        299000,
        'IDR',
        30,
        'Durasi 30 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.',
        TRUE
    ),
    (
        '33333333-3333-4333-8333-333333333303',
        'Spotlight',
        'Banner pilihan selama 30 hari.',
        599000,
        'IDR',
        30,
        'Durasi 30 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.',
        TRUE
    )
ON CONFLICT (id) DO UPDATE
SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    price_amount = EXCLUDED.price_amount,
    currency = EXCLUDED.currency,
    duration_days = EXCLUDED.duration_days,
    terms = EXCLUDED.terms,
    is_active = TRUE,
    updated_at = NOW();

COMMIT;
