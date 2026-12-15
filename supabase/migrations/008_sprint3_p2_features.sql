-- =====================================================
-- RASORA WEB APP
-- SPRINT 3 - P2 PERSONAL, COMPARISON, VOUCHER, MAPPING
-- =====================================================
-- IMPORTANT
-- - Do not run automatically. Apply manually in Supabase SQL Editor.
-- - Safe to re-run where possible.
-- - Depends on migrations 001-007.
-- - P3 must coordinate migration numbering before adding another 008.
-- - Does not modify existing P1/P3 tables or seed user data.

BEGIN;

-- =====================================================
-- 1. PERSONAL ADDRESSES
-- Exactly one primary address per user is enforced by a
-- partial unique index. Address CRUD is owner-scoped.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.user_addresses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    label TEXT NOT NULL
        CHECK (length(btrim(label)) BETWEEN 1 AND 60),
    recipient_name TEXT,
    phone TEXT,
    address_line TEXT NOT NULL
        CHECK (length(btrim(address_line)) BETWEEN 1 AND 500),
    city TEXT NOT NULL
        CHECK (length(btrim(city)) BETWEEN 1 AND 120),
    district TEXT,
    postal_code TEXT,
    latitude NUMERIC(9,6)
        CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
    longitude NUMERIC(9,6)
        CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
    notes TEXT,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_addresses_user_created
    ON public.user_addresses (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_addresses_one_primary
    ON public.user_addresses (user_id)
    WHERE is_primary;

-- =====================================================
-- 2. FAVORITES
-- Snapshot names keep favorites readable when the target is
-- soft-deactivated; current data is preferred when available.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.user_favorites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    restaurant_id UUID REFERENCES public.restaurants(id) ON DELETE CASCADE,
    product_id UUID REFERENCES public.products(id) ON DELETE CASCADE,
    restaurant_name TEXT NOT NULL
        CHECK (length(btrim(restaurant_name)) > 0),
    product_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_favorites_single_target CHECK (
        (
            restaurant_id IS NOT NULL
            AND product_id IS NULL
            AND product_name IS NULL
        )
        OR (
            restaurant_id IS NULL
            AND product_id IS NOT NULL
            AND product_name IS NOT NULL
            AND length(btrim(product_name)) > 0
        )
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_favorites_user_restaurant
    ON public.user_favorites (user_id, restaurant_id)
    WHERE restaurant_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_favorites_user_product
    ON public.user_favorites (user_id, product_id)
    WHERE product_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_favorites_user_created
    ON public.user_favorites (user_id, created_at DESC);

-- =====================================================
-- 3. USER ACTIVITY HISTORY
-- Append-only. Price/discount values are intentionally not
-- stored here; only navigation/search context and snapshots.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.user_activity_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    activity_type TEXT NOT NULL CHECK (
        activity_type IN (
            'search',
            'restaurant_view',
            'product_view',
            'comparison'
        )
    ),
    query_text TEXT,
    restaurant_id UUID REFERENCES public.restaurants(id) ON DELETE SET NULL,
    product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
    restaurant_name TEXT,
    product_name TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_activity_history_user_created
    ON public.user_activity_history (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_activity_history_user_type_created
    ON public.user_activity_history (user_id, activity_type, created_at DESC);

-- =====================================================
-- 4. PLATFORM VOUCHERS
-- Admin-managed, platform-neutral metadata. No voucher code
-- is claimed to be verified by an official platform integration.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.platform_vouchers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    platform_id BIGINT NOT NULL REFERENCES public.platforms(id),
    code TEXT NOT NULL
        CHECK (
            code = upper(btrim(code))
            AND code ~ '^[A-Z0-9][A-Z0-9_-]{1,63}$'
        ),
    title TEXT NOT NULL
        CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    description TEXT,
    discount_type TEXT NOT NULL
        CHECK (discount_type IN ('nominal', 'percentage')),
    discount_value NUMERIC(12,2) NOT NULL
        CHECK (discount_value > 0),
    max_discount NUMERIC(12,2)
        CHECK (max_discount IS NULL OR max_discount > 0),
    min_transaction NUMERIC(12,2) NOT NULL DEFAULT 0
        CHECK (min_transaction >= 0),
    currency TEXT NOT NULL DEFAULT 'IDR'
        CHECK (
            currency = upper(btrim(currency))
            AND length(currency) = 3
        ),
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    terms TEXT,
    verification_status TEXT NOT NULL DEFAULT 'unverified'
        CHECK (
            verification_status IN ('unverified', 'verified', 'incomplete')
        ),
    source_type TEXT NOT NULL DEFAULT 'manual'
        CHECK (length(btrim(source_type)) > 0),
    external_voucher_id TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (platform_id, code),
    CONSTRAINT platform_vouchers_discount_semantics CHECK (
        discount_type <> 'percentage'
        OR discount_value <= 100
    ),
    CONSTRAINT platform_vouchers_nominal_no_cap CHECK (
        discount_type <> 'nominal'
        OR max_discount IS NULL
    ),
    CONSTRAINT platform_vouchers_period CHECK (
        starts_at IS NULL
        OR ends_at IS NULL
        OR ends_at > starts_at
    )
);

CREATE INDEX IF NOT EXISTS idx_platform_vouchers_platform_created
    ON public.platform_vouchers (platform_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_platform_vouchers_active_period
    ON public.platform_vouchers (platform_id, is_active, starts_at, ends_at);

-- =====================================================
-- 5. PER-PLATFORM VARIANT PRICE + AVAILABILITY HISTORY
-- Append-only. One latest row per offer + variant option wins.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.platform_variant_prices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id UUID NOT NULL
        REFERENCES public.platform_offers(id) ON DELETE CASCADE,
    variant_option_id UUID NOT NULL
        REFERENCES public.variant_options(id) ON DELETE CASCADE,
    additional_price NUMERIC(12,2) NOT NULL
        CHECK (additional_price >= 0),
    currency TEXT NOT NULL DEFAULT 'IDR'
        CHECK (
            currency = upper(btrim(currency))
            AND length(currency) = 3
        ),
    source_type TEXT NOT NULL DEFAULT 'manual'
        CHECK (length(btrim(source_type)) > 0),
    source_reference TEXT,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_variant_prices_offer_recorded
    ON public.platform_variant_prices (offer_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_variant_prices_option_recorded
    ON public.platform_variant_prices (variant_option_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.platform_variant_availability (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    offer_id UUID NOT NULL
        REFERENCES public.platform_offers(id) ON DELETE CASCADE,
    variant_option_id UUID NOT NULL
        REFERENCES public.variant_options(id) ON DELETE CASCADE,
    status TEXT NOT NULL
        CHECK (status IN ('available', 'unavailable', 'unknown')),
    source_type TEXT NOT NULL DEFAULT 'manual'
        CHECK (length(btrim(source_type)) > 0),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_variant_availability_offer_recorded
    ON public.platform_variant_availability (offer_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_variant_availability_option_recorded
    ON public.platform_variant_availability (variant_option_id, recorded_at DESC);

-- =====================================================
-- 6. HELPERS
-- =====================================================

CREATE OR REPLACE FUNCTION public.set_sprint3_p2_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_user_addresses_updated_at ON public.user_addresses;
CREATE TRIGGER trg_user_addresses_updated_at
BEFORE UPDATE ON public.user_addresses
FOR EACH ROW EXECUTE FUNCTION public.set_sprint3_p2_updated_at();

DROP TRIGGER IF EXISTS trg_platform_vouchers_updated_at ON public.platform_vouchers;
CREATE TRIGGER trg_platform_vouchers_updated_at
BEFORE UPDATE ON public.platform_vouchers
FOR EACH ROW EXECUTE FUNCTION public.set_sprint3_p2_updated_at();

-- Reject a variant history row when the variant option belongs to
-- a different product than the platform offer.
CREATE OR REPLACE FUNCTION public.validate_platform_variant_match()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.platform_offers AS po
        JOIN public.variant_options AS vo
            ON vo.id = NEW.variant_option_id
        JOIN public.variant_groups AS vg
            ON vg.id = vo.variant_group_id
        WHERE po.id = NEW.offer_id
          AND vg.product_id = po.product_id
    ) THEN
        RAISE EXCEPTION
            'Variant option tidak termasuk produk untuk offer ini'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_variant_prices_match ON public.platform_variant_prices;
CREATE TRIGGER trg_variant_prices_match
BEFORE INSERT OR UPDATE OF offer_id, variant_option_id
ON public.platform_variant_prices
FOR EACH ROW EXECUTE FUNCTION public.validate_platform_variant_match();

DROP TRIGGER IF EXISTS trg_variant_availability_match
ON public.platform_variant_availability;
CREATE TRIGGER trg_variant_availability_match
BEFORE INSERT OR UPDATE OF offer_id, variant_option_id
ON public.platform_variant_availability
FOR EACH ROW EXECUTE FUNCTION public.validate_platform_variant_match();

-- =====================================================
-- 7. OWNER-SCOPED ADDRESS RPCS
-- Keeps primary-address selection race-safe and consistent.
-- =====================================================

CREATE OR REPLACE FUNCTION public.create_user_address(
    p_label TEXT,
    p_address_line TEXT,
    p_city TEXT,
    p_recipient_name TEXT DEFAULT NULL,
    p_phone TEXT DEFAULT NULL,
    p_district TEXT DEFAULT NULL,
    p_postal_code TEXT DEFAULT NULL,
    p_latitude NUMERIC DEFAULT NULL,
    p_longitude NUMERIC DEFAULT NULL,
    p_notes TEXT DEFAULT NULL,
    p_is_primary BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := (SELECT auth.uid());
    v_has_addresses BOOLEAN := FALSE;
    v_make_primary BOOLEAN := FALSE;
    v_row public.user_addresses;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autentikasi diperlukan'
            USING ERRCODE = '42501';
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.user_addresses
        WHERE user_id = v_user_id
    ) INTO v_has_addresses;

    v_make_primary := (NOT v_has_addresses) OR COALESCE(p_is_primary, FALSE);

    IF v_make_primary THEN
        UPDATE public.user_addresses
        SET is_primary = FALSE,
            updated_at = NOW()
        WHERE user_id = v_user_id
          AND is_primary;
    END IF;

    INSERT INTO public.user_addresses (
        user_id,
        label,
        recipient_name,
        phone,
        address_line,
        city,
        district,
        postal_code,
        latitude,
        longitude,
        notes,
        is_primary
    ) VALUES (
        v_user_id,
        p_label,
        NULLIF(btrim(p_recipient_name), ''),
        NULLIF(btrim(p_phone), ''),
        p_address_line,
        p_city,
        NULLIF(btrim(p_district), ''),
        NULLIF(btrim(p_postal_code), ''),
        p_latitude,
        p_longitude,
        NULLIF(btrim(p_notes), ''),
        v_make_primary
    )
    RETURNING * INTO v_row;

    RETURN to_jsonb(v_row);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_primary_user_address(
    p_address_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := (SELECT auth.uid());
    v_row public.user_addresses;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autentikasi diperlukan'
            USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_row
    FROM public.user_addresses
    WHERE id = p_address_id
      AND user_id = v_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Alamat tidak ditemukan'
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.user_addresses
    SET is_primary = FALSE,
        updated_at = NOW()
    WHERE user_id = v_user_id
      AND is_primary
      AND id <> p_address_id;

    UPDATE public.user_addresses
    SET is_primary = TRUE,
        updated_at = NOW()
    WHERE id = p_address_id
    RETURNING * INTO v_row;

    RETURN to_jsonb(v_row);
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_user_address(
    p_address_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := (SELECT auth.uid());
    v_was_primary BOOLEAN := FALSE;
    v_new_primary_id UUID := NULL;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autentikasi diperlukan'
            USING ERRCODE = '42501';
    END IF;

    SELECT is_primary
    INTO v_was_primary
    FROM public.user_addresses
    WHERE id = p_address_id
      AND user_id = v_user_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Alamat tidak ditemukan'
            USING ERRCODE = 'P0002';
    END IF;

    DELETE FROM public.user_addresses
    WHERE id = p_address_id
      AND user_id = v_user_id;

    IF v_was_primary THEN
        SELECT id
        INTO v_new_primary_id
        FROM public.user_addresses
        WHERE user_id = v_user_id
        ORDER BY created_at DESC, id DESC
        LIMIT 1;

        IF v_new_primary_id IS NOT NULL THEN
            UPDATE public.user_addresses
            SET is_primary = TRUE,
                updated_at = NOW()
            WHERE id = v_new_primary_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'deletedId', p_address_id,
        'newPrimaryId', v_new_primary_id
    );
END;
$function$;

-- =====================================================
-- 8. GUEST-SAFE VOUCHER RESOLUTION
-- Definer function exposes only voucher fields needed for
-- estimation. Guest estimation does not require voucher table
-- SELECT access.
-- =====================================================

CREATE OR REPLACE FUNCTION public.resolve_platform_voucher(
    p_platform_code TEXT,
    p_code TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_row RECORD;
BEGIN
    SELECT
        v.id,
        p.id AS platform_id,
        p.code AS platform_code,
        p.name AS platform_name,
        v.code,
        v.title,
        v.description,
        v.discount_type,
        v.discount_value,
        v.max_discount,
        v.min_transaction,
        v.currency,
        v.starts_at,
        v.ends_at,
        v.terms,
        v.verification_status,
        v.source_type,
        v.external_voucher_id,
        v.is_active
    INTO v_row
    FROM public.platform_vouchers AS v
    JOIN public.platforms AS p
        ON p.id = v.platform_id
    WHERE p.code = lower(btrim(p_platform_code))
      AND v.code = upper(btrim(p_code))
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    RETURN jsonb_build_object(
        'id', v_row.id,
        'platformId', v_row.platform_id,
        'platformCode', v_row.platform_code,
        'platformName', v_row.platform_name,
        'code', v_row.code,
        'title', v_row.title,
        'description', v_row.description,
        'discountType', v_row.discount_type,
        'discountValue', v_row.discount_value,
        'maxDiscount', v_row.max_discount,
        'minTransaction', v_row.min_transaction,
        'currency', v_row.currency,
        'startsAt', v_row.starts_at,
        'endsAt', v_row.ends_at,
        'terms', v_row.terms,
        'verificationStatus', v_row.verification_status,
        'sourceType', v_row.source_type,
        'externalVoucherId', v_row.external_voucher_id,
        'isActive', v_row.is_active
    );
END;
$function$;

-- =====================================================
-- 9. ROW LEVEL SECURITY
-- =====================================================

ALTER TABLE public.user_addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_activity_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_variant_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_variant_availability ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "P2 users read own addresses" ON public.user_addresses;
CREATE POLICY "P2 users read own addresses"
ON public.user_addresses FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "P2 users create own addresses" ON public.user_addresses;
CREATE POLICY "P2 users create own addresses"
ON public.user_addresses FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "P2 users update own addresses" ON public.user_addresses;
CREATE POLICY "P2 users update own addresses"
ON public.user_addresses FOR UPDATE TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "P2 users delete own addresses" ON public.user_addresses;
CREATE POLICY "P2 users delete own addresses"
ON public.user_addresses FOR DELETE TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "P2 users read own favorites" ON public.user_favorites;
CREATE POLICY "P2 users read own favorites"
ON public.user_favorites FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "P2 users create own favorites" ON public.user_favorites;
CREATE POLICY "P2 users create own favorites"
ON public.user_favorites FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "P2 users delete own favorites" ON public.user_favorites;
CREATE POLICY "P2 users delete own favorites"
ON public.user_favorites FOR DELETE TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "P2 users read own history" ON public.user_activity_history;
CREATE POLICY "P2 users read own history"
ON public.user_activity_history FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "P2 users create own history" ON public.user_activity_history;
CREATE POLICY "P2 users create own history"
ON public.user_activity_history FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "P2 admins manage vouchers" ON public.platform_vouchers;
CREATE POLICY "P2 admins manage vouchers"
ON public.platform_vouchers FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "P2 public read variant prices"
ON public.platform_variant_prices;
CREATE POLICY "P2 public read variant prices"
ON public.platform_variant_prices FOR SELECT TO anon, authenticated
USING (TRUE);

DROP POLICY IF EXISTS "P2 admins manage variant prices"
ON public.platform_variant_prices;
CREATE POLICY "P2 admins manage variant prices"
ON public.platform_variant_prices FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "P2 public read variant availability"
ON public.platform_variant_availability;
CREATE POLICY "P2 public read variant availability"
ON public.platform_variant_availability FOR SELECT TO anon, authenticated
USING (TRUE);

DROP POLICY IF EXISTS "P2 admins manage variant availability"
ON public.platform_variant_availability;
CREATE POLICY "P2 admins manage variant availability"
ON public.platform_variant_availability FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- =====================================================
-- 10. GRANTS
-- =====================================================

REVOKE ALL ON FUNCTION public.set_sprint3_p2_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.validate_platform_variant_match() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_user_address(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT, BOOLEAN
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_primary_user_address(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_user_address(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_platform_voucher(TEXT, TEXT) FROM PUBLIC;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_addresses TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.user_favorites TO authenticated;
GRANT SELECT, INSERT ON public.user_activity_history TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_vouchers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_variant_prices
    TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_variant_availability
    TO authenticated;
GRANT SELECT ON public.platform_variant_prices TO anon;
GRANT SELECT ON public.platform_variant_availability TO anon;

GRANT EXECUTE ON FUNCTION public.set_sprint3_p2_updated_at()
    TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_platform_variant_match()
    TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_user_address(
    TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, TEXT, BOOLEAN
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_primary_user_address(UUID)
    TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_address(UUID)
    TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_platform_voucher(TEXT, TEXT)
    TO anon, authenticated;

COMMENT ON TABLE public.user_addresses IS
'Owner-scoped user delivery addresses with exactly one primary address per user.';
COMMENT ON TABLE public.user_favorites IS
'Owner-scoped restaurant/product favorites with display-name snapshots.';
COMMENT ON TABLE public.user_activity_history IS
'Append-only user navigation/search history. No price or discount values are stored.';
COMMENT ON TABLE public.platform_vouchers IS
'Admin-managed voucher metadata. verification_status is not proof of official platform validation.';
COMMENT ON TABLE public.platform_variant_prices IS
'Append-only per-platform additional price history for variant options.';
COMMENT ON TABLE public.platform_variant_availability IS
'Append-only per-platform availability history for variant options.';
COMMENT ON FUNCTION public.resolve_platform_voucher(TEXT, TEXT) IS
'Returns public-safe voucher metadata for guest/authenticated estimates. Invalid or inactive vouchers are not auto-applied by the API layer.';

COMMIT;
