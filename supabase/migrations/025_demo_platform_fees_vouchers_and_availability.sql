-- =====================================================
-- 025. DEMO PLATFORM FEES, VOUCHERS, AND AVAILABILITY
-- Adds backend-owned dummy fee configuration to platforms,
-- seeds default demo vouchers, and aligns demo offer
-- availability for GoFood and GrabFood.
-- Safe to re-run. Apply manually in Supabase SQL Editor.
-- =====================================================

BEGIN;

ALTER TABLE public.platforms
    ADD COLUMN IF NOT EXISTS shipping_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS service_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS default_voucher_code TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'platforms_shipping_fee_check'
          AND conrelid = 'public.platforms'::regclass
    ) THEN
        ALTER TABLE public.platforms
            ADD CONSTRAINT platforms_shipping_fee_check
            CHECK (shipping_fee >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'platforms_service_fee_check'
          AND conrelid = 'public.platforms'::regclass
    ) THEN
        ALTER TABLE public.platforms
            ADD CONSTRAINT platforms_service_fee_check
            CHECK (service_fee >= 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'platforms_default_voucher_code_check'
          AND conrelid = 'public.platforms'::regclass
    ) THEN
        ALTER TABLE public.platforms
            ADD CONSTRAINT platforms_default_voucher_code_check
            CHECK (
                default_voucher_code IS NULL
                OR (
                    default_voucher_code = upper(btrim(default_voucher_code))
                    AND default_voucher_code ~ '^[A-Z0-9][A-Z0-9_-]{1,63}$'
                )
            );
    END IF;
END;
$$;

COMMENT ON COLUMN public.platforms.shipping_fee IS
    'Dummy platform shipping fee used by the demo price comparison.';
COMMENT ON COLUMN public.platforms.service_fee IS
    'Dummy platform service fee used by the demo price comparison.';
COMMENT ON COLUMN public.platforms.default_voucher_code IS
    'Optional backend-managed voucher code auto-applied when the request omits a platform voucher.';

UPDATE public.platforms
SET
    shipping_fee = 10000.00,
    service_fee = 2000.00,
    default_voucher_code = 'DEMO10'
WHERE code = 'gofood';

UPDATE public.platforms
SET
    shipping_fee = 12000.00,
    service_fee = 3000.00,
    default_voucher_code = 'GRAB15'
WHERE code = 'grabfood';

INSERT INTO public.platform_vouchers (
    id,
    platform_id,
    code,
    title,
    description,
    discount_type,
    discount_value,
    max_discount,
    min_transaction,
    currency,
    starts_at,
    ends_at,
    terms,
    verification_status,
    source_type,
    external_voucher_id,
    is_active
)
SELECT
    voucher_data.id,
    platform.id,
    voucher_data.code,
    voucher_data.title,
    voucher_data.description,
    voucher_data.discount_type,
    voucher_data.discount_value,
    voucher_data.max_discount,
    voucher_data.min_transaction,
    voucher_data.currency,
    voucher_data.starts_at,
    voucher_data.ends_at,
    voucher_data.terms,
    'unverified',
    'demo',
    NULL,
    TRUE
FROM (
    VALUES
        (
            '99999999-9999-4999-8999-999999999901'::UUID,
            'gofood'::TEXT,
            'DEMO10'::TEXT,
            'Diskon Demo GoFood 10%'::TEXT,
            'Voucher simulasi demo untuk perbandingan harga, bukan voucher resmi platform.'::TEXT,
            'percentage'::TEXT,
            10.00::NUMERIC(12, 2),
            15000.00::NUMERIC(12, 2),
            0.00::NUMERIC(12, 2),
            'IDR'::TEXT,
            '2026-01-01T00:00:00+07:00'::TIMESTAMPTZ,
            '2099-12-31T23:59:59+07:00'::TIMESTAMPTZ,
            'Voucher dummy tanpa minimum transaksi untuk data demo.'::TEXT
        ),
        (
            '99999999-9999-4999-8999-999999999902'::UUID,
            'grabfood'::TEXT,
            'GRAB15'::TEXT,
            'Diskon Demo GrabFood 15%'::TEXT,
            'Voucher simulasi demo untuk perbandingan harga, bukan voucher resmi platform.'::TEXT,
            'percentage'::TEXT,
            15.00::NUMERIC(12, 2),
            20000.00::NUMERIC(12, 2),
            0.00::NUMERIC(12, 2),
            'IDR'::TEXT,
            '2026-01-01T00:00:00+07:00'::TIMESTAMPTZ,
            '2099-12-31T23:59:59+07:00'::TIMESTAMPTZ,
            'Voucher dummy tanpa minimum transaksi untuk data demo.'::TEXT
        )
) AS voucher_data (
    id,
    platform_code,
    code,
    title,
    description,
    discount_type,
    discount_value,
    max_discount,
    min_transaction,
    currency,
    starts_at,
    ends_at,
    terms
)
JOIN public.platforms AS platform
    ON platform.code = voucher_data.platform_code
ON CONFLICT (platform_id, code) DO UPDATE
SET
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    discount_type = EXCLUDED.discount_type,
    discount_value = EXCLUDED.discount_value,
    max_discount = EXCLUDED.max_discount,
    min_transaction = EXCLUDED.min_transaction,
    currency = EXCLUDED.currency,
    starts_at = EXCLUDED.starts_at,
    ends_at = EXCLUDED.ends_at,
    terms = EXCLUDED.terms,
    verification_status = EXCLUDED.verification_status,
    source_type = EXCLUDED.source_type,
    external_voucher_id = EXCLUDED.external_voucher_id,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

UPDATE public.platform_offer_availability AS availability
SET status = 'available'
FROM public.platform_offers AS offer
WHERE availability.offer_id = offer.id
  AND offer.id::TEXT LIKE '66666666-6666-4666-8666-%'
  AND offer.external_product_id LIKE 'demo-%'
  AND availability.status <> 'available';

COMMIT;
