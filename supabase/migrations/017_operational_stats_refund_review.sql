-- ============================================================================
-- 017. P3 OPERATIONAL STATISTICS AND ADMIN REFUND REVIEW
-- ============================================================================
-- P3 owns operational metrics only. User/restaurant/menu counts remain P2-owned.
-- Refund review is read-only: no provider action or refund status is changed here.
-- ============================================================================

-- 1. P3 operational dashboard aggregates.
CREATE OR REPLACE FUNCTION public.get_p3_operational_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_active_promotions BIGINT;
    v_submission_counts JSONB;
    v_total_submissions BIGINT;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required for P3 operational statistics'
            USING ERRCODE = '42501';
    END IF;

    SELECT pg_catalog.count(*)
    INTO v_active_promotions
    FROM public.promotions AS promotion
    INNER JOIN public.restaurants AS restaurant
        ON restaurant.id = promotion.restaurant_id
    INNER JOIN public.umkm_submissions AS submission
        ON submission.id = promotion.submission_id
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
      );

    WITH known_statuses(status, sort_order) AS (
        VALUES
            ('pending_approval'::TEXT, 1),
            ('revision_requested'::TEXT, 2),
            ('approved'::TEXT, 3),
            ('rejected'::TEXT, 4),
            ('pending_payment'::TEXT, 5),
            ('expired'::TEXT, 6),
            ('cancelled'::TEXT, 7)
    ),
    actual_counts AS (
        SELECT submission.status, pg_catalog.count(*)::BIGINT AS total
        FROM public.umkm_submissions AS submission
        GROUP BY submission.status
    )
    SELECT
        COALESCE(
            pg_catalog.jsonb_agg(
                pg_catalog.jsonb_build_object(
                    'status', known.status,
                    'count', COALESCE(actual.total, 0)
                )
                ORDER BY known.sort_order
            ),
            '[]'::JSONB
        ),
        COALESCE(pg_catalog.sum(COALESCE(actual.total, 0)), 0)
    INTO v_submission_counts, v_total_submissions
    FROM known_statuses AS known
    LEFT JOIN actual_counts AS actual
        ON actual.status = known.status;

    RETURN pg_catalog.jsonb_build_object(
        'activePromotions', v_active_promotions,
        'totalSubmissions', v_total_submissions,
        'submissionsByStatus', v_submission_counts,
        'generatedAt', pg_catalog.now()
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_p3_operational_stats()
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_p3_operational_stats()
    TO service_role;

COMMENT ON FUNCTION public.get_p3_operational_stats() IS
    'Returns P3-owned operational dashboard metrics: currently visible paid promotions and UMKM submission counts by business status. Requires service_role.';

-- 2. Read-only, paginated queue for failed or manual-required refund actions.
CREATE OR REPLACE FUNCTION public.get_p3_refund_review_queue(
    p_limit INTEGER DEFAULT 20,
    p_offset INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_items JSONB;
    v_total BIGINT;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required for P3 refund review queue'
            USING ERRCODE = '42501';
    END IF;

    IF p_limit IS NULL OR p_limit < 1 OR p_limit > 50
       OR p_offset IS NULL OR p_offset < 0 THEN
        RAISE EXCEPTION 'Refund review pagination is invalid'
            USING ERRCODE = '22023';
    END IF;

    WITH review_rows AS MATERIALIZED (
        SELECT
            invoice.id AS invoice_id,
            submission.id AS submission_id,
            restaurant.id AS restaurant_id,
            restaurant.name AS restaurant_name,
            submission.status AS submission_status,
            detail.promotion_title,
            invoice.provider,
            invoice.external_reference,
            invoice.amount,
            invoice.currency,
            invoice.payment_status,
            invoice.payment_type,
            invoice.paid_at,
            invoice.refund_status,
            invoice.late_payment_action,
            invoice.late_payment_action_status,
            invoice.late_payment_action_failure_reason,
            invoice.late_payment_action_requested_at,
            invoice.late_payment_action_completed_at,
            invoice.late_payment_action_attempt_count,
            invoice.created_at
        FROM public.payment_invoices AS invoice
        INNER JOIN public.umkm_submissions AS submission
            ON submission.id = invoice.submission_id
        INNER JOIN public.restaurants AS restaurant
            ON restaurant.id = submission.restaurant_id
        LEFT JOIN public.promotion_submission_details AS detail
            ON detail.submission_id = submission.id
        WHERE submission.submission_type = 'promotion'
          AND invoice.late_payment_action IN ('refund', 'manual_refund')
          AND (
              invoice.late_payment_action_status IN ('failed', 'manual_required')
              OR invoice.refund_status = 'failed'
          )
    ),
    paged_rows AS (
        SELECT *
        FROM review_rows
        ORDER BY
            late_payment_action_requested_at DESC NULLS LAST,
            created_at DESC,
            invoice_id ASC
        LIMIT p_limit
        OFFSET p_offset
    )
    SELECT
        (SELECT pg_catalog.count(*) FROM review_rows),
        COALESCE(
            (
                SELECT pg_catalog.jsonb_agg(
                    pg_catalog.jsonb_build_object(
                        'invoiceId', invoice_id,
                        'submissionId', submission_id,
                        'restaurantId', restaurant_id,
                        'restaurantName', restaurant_name,
                        'submissionStatus', submission_status,
                        'promotionTitle', promotion_title,
                        'provider', provider,
                        'externalReference', external_reference,
                        'amount', amount,
                        'currency', currency,
                        'paymentStatus', payment_status,
                        'paymentType', payment_type,
                        'paidAt', paid_at,
                        'refundStatus', refund_status,
                        'action', late_payment_action,
                        'actionStatus', late_payment_action_status,
                        'failureReason', late_payment_action_failure_reason,
                        'requestedAt', late_payment_action_requested_at,
                        'completedAt', late_payment_action_completed_at,
                        'attemptCount', late_payment_action_attempt_count,
                        'createdAt', created_at
                    )
                    ORDER BY
                        late_payment_action_requested_at DESC NULLS LAST,
                        created_at DESC,
                        invoice_id ASC
                )
                FROM paged_rows
            ),
            '[]'::JSONB
        )
    INTO v_total, v_items;

    RETURN pg_catalog.jsonb_build_object(
        'items', v_items,
        'count', v_total,
        'limit', p_limit,
        'offset', p_offset
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_p3_refund_review_queue(INTEGER, INTEGER)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_p3_refund_review_queue(INTEGER, INTEGER)
    TO service_role;

COMMENT ON FUNCTION public.get_p3_refund_review_queue(INTEGER, INTEGER) IS
    'Returns a paginated, read-only Admin queue for failed or manual-required late promotion refunds. Provider references, transaction IDs, raw payloads, and secrets are not exposed.';
