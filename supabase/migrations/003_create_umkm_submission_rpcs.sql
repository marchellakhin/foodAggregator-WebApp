-- ================================================================
-- BITE N BYTE WEB APP
-- SPRINT 1 - P3 ATOMIC SUBMISSION CREATION RPCs
-- PostgreSQL / Supabase
-- Depends on: 001_initial_schema.sql (P2), 002_operational_schema.sql (P3)
--
-- These functions run as the authenticated caller (SECURITY INVOKER).
-- They use auth.uid() and existing RLS/table grants. Each function is one
-- PostgreSQL transaction, so parent + detail rows are committed together.
-- ================================================================

BEGIN;

-- ------------------------------------------------
-- 1. CREATE CLAIM SUBMISSION
-- ------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_umkm_claim_submission(
    p_restaurant_id UUID,
    p_applicant_full_name TEXT,
    p_applicant_phone TEXT,
    p_business_relationship TEXT,
    p_social_media_url TEXT DEFAULT NULL,
    p_official_contact TEXT DEFAULT NULL,
    p_additional_information TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_submission public.umkm_submissions%ROWTYPE;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    -- Keep the applicant workflow exclusive to accounts with the P2 user role.
    -- This also prevents Admin accounts from bypassing the API role check by
    -- invoking the public RPC endpoint directly.
    IF public.is_admin()
       OR NOT EXISTS (
            SELECT 1
            FROM public.user_roles AS user_role
            WHERE user_role.user_id = v_user_id
              AND user_role.role = 'user'
       ) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Applicant user role required';
    END IF;

    IF p_restaurant_id IS NULL
       OR pg_catalog.length(pg_catalog.btrim(COALESCE(p_applicant_full_name, ''))) = 0
       OR pg_catalog.length(pg_catalog.btrim(COALESCE(p_applicant_phone, ''))) = 0
       OR pg_catalog.length(pg_catalog.btrim(COALESCE(p_business_relationship, ''))) = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Required claim fields are missing';
    END IF;

    IF public.is_restaurant_verified(p_restaurant_id) THEN
        RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'Restaurant already has a verified owner claim';
    END IF;

    INSERT INTO public.umkm_submissions (
        applicant_id,
        restaurant_id,
        submission_type,
        status
    )
    VALUES (
        v_user_id,
        p_restaurant_id,
        'claim',
        'pending_approval'
    )
    RETURNING * INTO v_submission;

    INSERT INTO public.claim_submission_details (
        submission_id,
        applicant_full_name,
        applicant_phone,
        business_relationship,
        social_media_url,
        official_contact,
        additional_information
    )
    VALUES (
        v_submission.id,
        pg_catalog.btrim(p_applicant_full_name),
        pg_catalog.btrim(p_applicant_phone),
        pg_catalog.btrim(p_business_relationship),
        NULLIF(pg_catalog.btrim(COALESCE(p_social_media_url, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(p_official_contact, '')), ''),
        NULLIF(pg_catalog.btrim(COALESCE(p_additional_information, '')), '')
    );

    RETURN pg_catalog.jsonb_build_object(
        'id', v_submission.id,
        'type', v_submission.submission_type,
        'restaurantId', v_submission.restaurant_id,
        'status', v_submission.status,
        'submittedAt', v_submission.submitted_at
    );
END;
$function$;

-- ------------------------------------------------
-- 2. CREATE CORRECTION SUBMISSION
-- p_items is an array of objects with:
-- fieldKey, fieldLabel, currentValue?, proposedValue, reason, sortOrder?
-- ------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_umkm_correction_submission(
    p_restaurant_id UUID,
    p_items JSONB,
    p_additional_information TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_submission public.umkm_submissions%ROWTYPE;
    v_item JSONB;
    v_field_key TEXT;
    v_field_label TEXT;
    v_current_value TEXT;
    v_proposed_value TEXT;
    v_reason TEXT;
    v_sort_order INTEGER;
    v_item_count INTEGER := 0;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    -- Keep the applicant workflow exclusive to accounts with the P2 user role.
    -- This also prevents Admin accounts from bypassing the API role check by
    -- invoking the public RPC endpoint directly.
    IF public.is_admin()
       OR NOT EXISTS (
            SELECT 1
            FROM public.user_roles AS user_role
            WHERE user_role.user_id = v_user_id
              AND user_role.role = 'user'
       ) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Applicant user role required';
    END IF;

    IF p_restaurant_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Restaurant is required';
    END IF;

    IF pg_catalog.jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Correction items must be an array';
    END IF;

    IF pg_catalog.jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'At least one correction item is required';
    END IF;

    INSERT INTO public.umkm_submissions (
        applicant_id,
        restaurant_id,
        submission_type,
        status
    )
    VALUES (
        v_user_id,
        p_restaurant_id,
        'correction',
        'pending_approval'
    )
    RETURNING * INTO v_submission;

    INSERT INTO public.correction_submission_details (
        submission_id,
        additional_information
    )
    VALUES (
        v_submission.id,
        NULLIF(pg_catalog.btrim(COALESCE(p_additional_information, '')), '')
    );

    FOR v_item IN
        SELECT item.value
        FROM pg_catalog.jsonb_array_elements(p_items) AS item(value)
    LOOP
        IF pg_catalog.jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Each correction item must be an object';
        END IF;

        v_field_key := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'fieldKey', '')), '');
        v_field_label := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'fieldLabel', '')), '');
        v_current_value := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'currentValue', '')), '');
        v_proposed_value := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'proposedValue', '')), '');
        v_reason := NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'reason', '')), '');
        v_sort_order := COALESCE(NULLIF(v_item ->> 'sortOrder', '')::INTEGER, v_item_count);

        IF v_field_key IS NULL
           OR v_field_label IS NULL
           OR v_proposed_value IS NULL
           OR v_reason IS NULL THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Correction item is missing a required field';
        END IF;

        IF v_sort_order < 0 THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Correction sortOrder cannot be negative';
        END IF;

        INSERT INTO public.correction_submission_items (
            correction_submission_id,
            field_key,
            field_label,
            current_value,
            proposed_value,
            reason,
            sort_order
        )
        VALUES (
            v_submission.id,
            v_field_key,
            v_field_label,
            v_current_value,
            v_proposed_value,
            v_reason,
            v_sort_order
        );

        v_item_count := v_item_count + 1;
    END LOOP;

    RETURN pg_catalog.jsonb_build_object(
        'id', v_submission.id,
        'type', v_submission.submission_type,
        'restaurantId', v_submission.restaurant_id,
        'status', v_submission.status,
        'submittedAt', v_submission.submitted_at,
        'correctionItemCount', v_item_count
    );
END;
$function$;

-- ------------------------------------------------
-- 3. CREATE PROMOTION SUBMISSION
-- Package values are always read from DB and snapshotted server-side;
-- client-supplied price/name/duration are never trusted.
-- ------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_umkm_promotion_submission(
    p_restaurant_id UUID,
    p_package_id UUID,
    p_promotion_title TEXT,
    p_promotion_description TEXT,
    p_starts_at TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_submission public.umkm_submissions%ROWTYPE;
    v_package public.promotion_packages%ROWTYPE;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    -- Keep the applicant workflow exclusive to accounts with the P2 user role.
    -- This also prevents Admin accounts from bypassing the API role check by
    -- invoking the public RPC endpoint directly.
    IF public.is_admin()
       OR NOT EXISTS (
            SELECT 1
            FROM public.user_roles AS user_role
            WHERE user_role.user_id = v_user_id
              AND user_role.role = 'user'
       ) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Applicant user role required';
    END IF;

    IF p_restaurant_id IS NULL
       OR p_package_id IS NULL
       OR pg_catalog.length(pg_catalog.btrim(COALESCE(p_promotion_title, ''))) = 0
       OR p_starts_at IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Required promotion fields are missing';
    END IF;

    SELECT package.*
    INTO v_package
    FROM public.promotion_packages AS package
    WHERE package.id = p_package_id
      AND package.is_active = TRUE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Promotion package is unavailable';
    END IF;

    INSERT INTO public.umkm_submissions (
        applicant_id,
        restaurant_id,
        submission_type,
        status
    )
    VALUES (
        v_user_id,
        p_restaurant_id,
        'promotion',
        'pending_approval'
    )
    RETURNING * INTO v_submission;

    INSERT INTO public.promotion_submission_details (
        submission_id,
        package_id,
        package_name_snapshot,
        package_price_snapshot,
        package_currency_snapshot,
        package_duration_days_snapshot,
        package_terms_snapshot,
        promotion_title,
        promotion_description,
        starts_at
    )
    VALUES (
        v_submission.id,
        v_package.id,
        v_package.name,
        v_package.price_amount,
        v_package.currency,
        v_package.duration_days,
        v_package.terms,
        pg_catalog.btrim(p_promotion_title),
        NULLIF(pg_catalog.btrim(COALESCE(p_promotion_description, '')), ''),
        p_starts_at
    );

    RETURN pg_catalog.jsonb_build_object(
        'id', v_submission.id,
        'type', v_submission.submission_type,
        'restaurantId', v_submission.restaurant_id,
        'status', v_submission.status,
        'submittedAt', v_submission.submitted_at,
        'promotionPackage', pg_catalog.jsonb_build_object(
            'id', v_package.id,
            'name', v_package.name,
            'price', v_package.price_amount,
            'currency', v_package.currency,
            'durationDays', v_package.duration_days
        )
    );
END;
$function$;

-- Only logged-in callers may invoke these functions. RLS and table grants
-- remain enforced because all functions use SECURITY INVOKER.
REVOKE ALL ON FUNCTION public.create_umkm_claim_submission(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_umkm_correction_submission(UUID, JSONB, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_umkm_promotion_submission(UUID, UUID, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_umkm_claim_submission(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_umkm_correction_submission(UUID, JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_umkm_promotion_submission(UUID, UUID, TEXT, TEXT, TIMESTAMPTZ) TO authenticated;

COMMENT ON FUNCTION public.create_umkm_claim_submission(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) IS
    'Creates a claim submission and its detail row atomically for the authenticated applicant.';
COMMENT ON FUNCTION public.create_umkm_correction_submission(UUID, JSONB, TEXT) IS
    'Creates a correction submission, detail row, and correction items atomically for the authenticated applicant.';
COMMENT ON FUNCTION public.create_umkm_promotion_submission(UUID, UUID, TEXT, TEXT, TIMESTAMPTZ) IS
    'Creates a promotion submission and snapshots the active package from the database atomically.';

COMMIT;
