-- ============================================================================
-- 016. PAID PROMOTION SCHEDULE + PUBLIC EXPLORE FEED
-- ============================================================================
-- A promotion schedule is created only from a server-verified, on-time payment.
-- The schedule uses the immutable duration snapshot stored on the submission.
-- Public feed output is intentionally limited to public restaurant/promotion
-- fields; applicants, invoices, and provider metadata are never exposed.
-- ============================================================================

-- 1. Fast lookup for currently active schedule candidates.

CREATE INDEX IF NOT EXISTS idx_promotions_active_period
    ON public.promotions (starts_at ASC, ends_at ASC)
    WHERE cancelled_at IS NULL;

COMMENT ON INDEX public.idx_promotions_active_period IS
    'Supports the public Explore feed query for promotions within their scheduled period.';

-- 2. Create a promotion schedule after a verified invoice becomes paid.
-- The invoice payment state is written by the trusted Midtrans webhook/status
-- RPC. This trigger keeps invoice verification and schedule creation atomic.

CREATE OR REPLACE FUNCTION public.create_p3_paid_promotion_schedule()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_restaurant_id UUID;
    v_submission_type TEXT;
    v_submission_status TEXT;
    v_starts_at TIMESTAMPTZ;
    v_duration_days INTEGER;
    v_ends_at TIMESTAMPTZ;
BEGIN
    IF NEW.payment_status IS DISTINCT FROM 'paid'
       OR NEW.paid_at IS NULL
       OR NEW.paid_at > NEW.due_at
       OR NEW.refund_status IS DISTINCT FROM 'not_requested'
       OR NEW.late_payment_action_status IS DISTINCT FROM 'not_required' THEN
        RETURN NEW;
    END IF;

    SELECT
        submission.restaurant_id,
        submission.submission_type,
        submission.status,
        detail.starts_at,
        detail.package_duration_days_snapshot
    INTO
        v_restaurant_id,
        v_submission_type,
        v_submission_status,
        v_starts_at,
        v_duration_days
    FROM public.umkm_submissions AS submission
    INNER JOIN public.promotion_submission_details AS detail
        ON detail.submission_id = submission.id
    WHERE submission.id = NEW.submission_id
    FOR UPDATE OF submission;

    IF NOT FOUND THEN
        RETURN NEW;
    END IF;

    IF v_submission_type <> 'promotion'
       OR v_submission_status <> 'pending_payment' THEN
        RETURN NEW;
    END IF;

    -- Payment at the exact start timestamp remains valid. Payment after the
    -- start timestamp is handled by the existing cancel/refund workflow.
    IF NEW.paid_at > v_starts_at THEN
        RETURN NEW;
    END IF;

    IF v_duration_days IS NULL OR v_duration_days <= 0 THEN
        RAISE EXCEPTION
            'Promotion duration snapshot is invalid for submission %',
            NEW.submission_id
            USING ERRCODE = '23514';
    END IF;

    v_ends_at := v_starts_at + (v_duration_days * INTERVAL '24 hours');

    INSERT INTO public.promotions (
        submission_id,
        restaurant_id,
        starts_at,
        ends_at
    )
    VALUES (
        NEW.submission_id,
        v_restaurant_id,
        v_starts_at,
        v_ends_at
    )
    ON CONFLICT (submission_id) DO NOTHING;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_p3_paid_promotion_schedule()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_z_create_p3_paid_promotion_schedule
    ON public.payment_invoices;

-- PostgreSQL fires same-kind triggers alphabetically. The `trg_z_` name makes
-- this run after migration 015's `trg_sync_p3_promotion_submission_payment_status`
-- trigger. That trigger first restores an on-time paid submission from
-- `expired` to `pending_payment`, so this function accepts only that state.
CREATE TRIGGER trg_z_create_p3_paid_promotion_schedule
AFTER INSERT OR UPDATE OF payment_status, paid_at, due_at, refund_status
ON public.payment_invoices
FOR EACH ROW
EXECUTE FUNCTION public.create_p3_paid_promotion_schedule();

COMMENT ON FUNCTION public.create_p3_paid_promotion_schedule() IS
    'Creates one promotion schedule from the immutable submission snapshot only when the verified payment completed by both invoice due_at and promotion starts_at.';

-- 3. Public Explore feed. SECURITY DEFINER is needed because promotion title
-- and description live behind applicant-only RLS on promotion_submission_details.
-- Only explicitly selected public fields are returned.

CREATE OR REPLACE FUNCTION public.get_active_promotion_feed(
    p_limit INTEGER DEFAULT 20
)
RETURNS TABLE (
    promotion_id UUID,
    restaurant_id UUID,
    restaurant_slug TEXT,
    restaurant_name TEXT,
    restaurant_description TEXT,
    restaurant_address TEXT,
    restaurant_image_url TEXT,
    promotion_title TEXT,
    promotion_description TEXT,
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 50 THEN
        RAISE EXCEPTION
            'Promotion feed limit must be between 1 and 50'
            USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    SELECT
        promotion.id,
        restaurant.id,
        restaurant.slug,
        restaurant.name,
        restaurant.description,
        restaurant.address,
        restaurant.image_url,
        detail.promotion_title,
        detail.promotion_description,
        promotion.starts_at,
        promotion.ends_at
    FROM public.promotions AS promotion
    INNER JOIN public.restaurants AS restaurant
        ON restaurant.id = promotion.restaurant_id
    INNER JOIN public.umkm_submissions AS submission
        ON submission.id = promotion.submission_id
    INNER JOIN public.promotion_submission_details AS detail
        ON detail.submission_id = promotion.submission_id
    WHERE promotion.cancelled_at IS NULL
      AND promotion.starts_at <= pg_catalog.now()
      AND promotion.ends_at > pg_catalog.now()
      AND restaurant.is_active = TRUE
      AND submission.submission_type = 'promotion'
      AND submission.status NOT IN ('cancelled', 'expired')
      AND EXISTS (
          SELECT 1
          FROM public.payment_invoices AS invoice
          WHERE invoice.submission_id = promotion.submission_id
            AND invoice.payment_status = 'paid'
            AND invoice.paid_at IS NOT NULL
            AND invoice.paid_at <= invoice.due_at
            AND invoice.paid_at <= promotion.starts_at
            AND invoice.refund_status = 'not_requested'
            AND invoice.late_payment_action_status = 'not_required'
      )
    ORDER BY promotion.starts_at ASC, promotion.created_at DESC, promotion.id ASC
    LIMIT p_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_active_promotion_feed(INTEGER)
    FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_active_promotion_feed(INTEGER)
    TO anon, authenticated;

COMMENT ON FUNCTION public.get_active_promotion_feed(INTEGER) IS
    'Returns a bounded public list of currently active promotions whose invoice was paid on time and has no refund or late-payment action.';

-- 4. Keep direct table reads protected by the same stricter eligibility rules
-- as the dedicated feed RPC.

CREATE OR REPLACE FUNCTION p3_private.is_p3_promotion_publicly_visible(
    p_submission_id UUID,
    p_starts_at TIMESTAMPTZ,
    p_ends_at TIMESTAMPTZ,
    p_cancelled_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT
        p_cancelled_at IS NULL
        AND p_starts_at <= pg_catalog.now()
        AND p_ends_at > pg_catalog.now()
        AND EXISTS (
            SELECT 1
            FROM public.umkm_submissions AS submission
            INNER JOIN public.restaurants AS restaurant
                ON restaurant.id = submission.restaurant_id
            WHERE submission.id = p_submission_id
              AND submission.submission_type = 'promotion'
              AND submission.status NOT IN ('cancelled', 'expired')
              AND restaurant.is_active = TRUE
        )
        AND EXISTS (
            SELECT 1
            FROM public.payment_invoices AS invoice
            WHERE invoice.submission_id = p_submission_id
              AND invoice.payment_status = 'paid'
              AND invoice.paid_at IS NOT NULL
              AND invoice.paid_at <= invoice.due_at
              AND invoice.paid_at <= p_starts_at
              AND invoice.refund_status = 'not_requested'
              AND invoice.late_payment_action_status = 'not_required'
        );
$function$;

REVOKE ALL ON FUNCTION p3_private.is_p3_promotion_publicly_visible(
    UUID, TIMESTAMPTZ, TIMESTAMPTZ, TIMESTAMPTZ
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION p3_private.is_p3_promotion_publicly_visible(
    UUID, TIMESTAMPTZ, TIMESTAMPTZ, TIMESTAMPTZ
) TO anon, authenticated;

COMMENT ON FUNCTION p3_private.is_p3_promotion_publicly_visible(
    UUID, TIMESTAMPTZ, TIMESTAMPTZ, TIMESTAMPTZ
) IS
    'Allows public promotion reads only for active schedules backed by an on-time verified payment with no refund or late-payment action.';
