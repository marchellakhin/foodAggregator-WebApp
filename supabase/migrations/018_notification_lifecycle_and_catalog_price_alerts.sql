-- ============================================================================
-- 018. PROMOTION LIFECYCLE NOTIFICATIONS + CATALOG PRICE ALERT CONSUMER
-- ============================================================================
-- P3 owns notification persistence and delivery. P2 remains the producer of
-- catalog stale/recovered events and calls the internal P3 event endpoint.
-- ============================================================================

-- 1. Track the current stale-price alert episode without duplicating P2 catalog
--    tables. alert_id is generated and retained by P2 for one stale episode.

CREATE TABLE IF NOT EXISTS public.catalog_price_alerts (
    alert_id UUID PRIMARY KEY,
    platform_id UUID NOT NULL,
    platform_name TEXT NOT NULL
        CHECK (length(pg_catalog.btrim(platform_name)) BETWEEN 1 AND 120),
    stale_since TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL DEFAULT 'stale'
        CHECK (status IN ('stale', 'resolved')),
    successful_update_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
    CONSTRAINT catalog_price_alerts_state_check CHECK (
        (status = 'stale' AND successful_update_at IS NULL AND resolved_at IS NULL)
        OR
        (status = 'resolved' AND successful_update_at IS NOT NULL AND resolved_at IS NOT NULL)
    ),
    CONSTRAINT catalog_price_alerts_resolution_after_stale_check CHECK (
        successful_update_at IS NULL OR successful_update_at >= stale_since
    )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_price_alerts_one_stale_per_platform
    ON public.catalog_price_alerts (platform_id)
    WHERE status = 'stale';

CREATE INDEX IF NOT EXISTS idx_catalog_price_alerts_status_stale_since
    ON public.catalog_price_alerts (status, stale_since ASC);

COMMENT ON TABLE public.catalog_price_alerts IS
    'P3-owned projection of P2 price freshness alerts. One alert_id identifies one stale episode; recovered events close that episode.';

ALTER TABLE public.catalog_price_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.catalog_price_alerts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.catalog_price_alerts TO service_role;

-- 2. Dispatch promotion active/completed notifications. The deterministic
--    event_key makes polling retries and overlapping workers idempotent.

CREATE OR REPLACE FUNCTION public.dispatch_due_promotion_status_notifications(
    p_batch_size INTEGER DEFAULT 100
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
    v_created_count INTEGER := 0;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required to dispatch promotion notifications'
            USING ERRCODE = '42501';
    END IF;

    IF p_batch_size IS NULL OR p_batch_size < 1 OR p_batch_size > 500 THEN
        RAISE EXCEPTION 'Promotion notification batch must be between 1 and 500'
            USING ERRCODE = '22023';
    END IF;

    WITH candidates AS (
        SELECT
            promotion.id AS promotion_id,
            promotion.submission_id,
            submission.applicant_id,
            restaurant.id AS restaurant_id,
            restaurant.name AS restaurant_name,
            detail.promotion_title,
            promotion.starts_at,
            promotion.ends_at,
            'active'::TEXT AS event_status,
            promotion.starts_at AS occurred_at
        FROM public.promotions AS promotion
        INNER JOIN public.umkm_submissions AS submission
            ON submission.id = promotion.submission_id
        INNER JOIN public.restaurants AS restaurant
            ON restaurant.id = promotion.restaurant_id
        INNER JOIN public.promotion_submission_details AS detail
            ON detail.submission_id = promotion.submission_id
        WHERE promotion.cancelled_at IS NULL
          AND restaurant.is_active = TRUE
          AND submission.submission_type = 'promotion'
          AND submission.status NOT IN ('cancelled', 'expired')
          AND promotion.starts_at <= v_now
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
          AND NOT EXISTS (
              SELECT 1
              FROM public.notifications AS notification
              WHERE notification.event_key = pg_catalog.format(
                  'promotion.status_changed:%s:active:%s',
                  promotion.id,
                  submission.applicant_id
              )
          )

        UNION ALL

        SELECT
            promotion.id AS promotion_id,
            promotion.submission_id,
            submission.applicant_id,
            restaurant.id AS restaurant_id,
            restaurant.name AS restaurant_name,
            detail.promotion_title,
            promotion.starts_at,
            promotion.ends_at,
            'completed'::TEXT AS event_status,
            promotion.ends_at AS occurred_at
        FROM public.promotions AS promotion
        INNER JOIN public.umkm_submissions AS submission
            ON submission.id = promotion.submission_id
        INNER JOIN public.restaurants AS restaurant
            ON restaurant.id = promotion.restaurant_id
        INNER JOIN public.promotion_submission_details AS detail
            ON detail.submission_id = promotion.submission_id
        WHERE promotion.cancelled_at IS NULL
          AND restaurant.is_active = TRUE
          AND submission.submission_type = 'promotion'
          AND submission.status NOT IN ('cancelled', 'expired')
          AND promotion.ends_at <= v_now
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
          AND NOT EXISTS (
              SELECT 1
              FROM public.notifications AS notification
              WHERE notification.event_key = pg_catalog.format(
                  'promotion.status_changed:%s:completed:%s',
                  promotion.id,
                  submission.applicant_id
              )
          )
    ), limited_candidates AS (
        SELECT *
        FROM candidates
        ORDER BY occurred_at ASC, promotion_id ASC, event_status ASC
        LIMIT p_batch_size
    ), inserted_notifications AS (
        INSERT INTO public.notifications (
            event_key,
            recipient_id,
            event,
            submission_id,
            promotion_id,
            title,
            body,
            data,
            created_at
        )
        SELECT
            pg_catalog.format(
                'promotion.status_changed:%s:%s:%s',
                candidate.promotion_id,
                candidate.event_status,
                candidate.applicant_id
            ),
            candidate.applicant_id,
            'promotion.status_changed',
            candidate.submission_id,
            candidate.promotion_id,
            CASE candidate.event_status
                WHEN 'active' THEN 'Promosi mulai aktif'
                ELSE 'Promosi selesai'
            END,
            CASE candidate.event_status
                WHEN 'active' THEN pg_catalog.format(
                    'Promosi "%s" untuk %s mulai ditampilkan.',
                    candidate.promotion_title,
                    candidate.restaurant_name
                )
                ELSE pg_catalog.format(
                    'Periode promosi "%s" untuk %s telah selesai.',
                    candidate.promotion_title,
                    candidate.restaurant_name
                )
            END,
            pg_catalog.jsonb_build_object(
                'status', candidate.event_status,
                'promotionId', candidate.promotion_id,
                'submissionId', candidate.submission_id,
                'restaurantId', candidate.restaurant_id,
                'restaurantName', candidate.restaurant_name,
                'promotionTitle', candidate.promotion_title,
                'startsAt', candidate.starts_at,
                'endsAt', candidate.ends_at,
                'occurredAt', candidate.occurred_at
            ),
            candidate.occurred_at
        FROM limited_candidates AS candidate
        ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING
        RETURNING id
    ), inserted_deliveries AS (
        INSERT INTO public.notification_deliveries (
            notification_id,
            channel,
            status,
            delivered_at
        )
        SELECT
            notification.id,
            'in_app',
            'delivered',
            v_now
        FROM inserted_notifications AS notification
        ON CONFLICT (notification_id, channel) DO NOTHING
        RETURNING notification_id
    )
    SELECT pg_catalog.count(*)::INTEGER
    INTO v_created_count
    FROM inserted_notifications;

    RETURN v_created_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.dispatch_due_promotion_status_notifications(INTEGER)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_due_promotion_status_notifications(INTEGER)
    TO service_role;

COMMENT ON FUNCTION public.dispatch_due_promotion_status_notifications(INTEGER) IS
    'Creates idempotent in-app applicant notifications when eligible paid promotions reach active or completed timestamps. Poll through the protected internal worker.';

-- 3. Consume P2 stale/recovered events. The recovery event updates the alert
--    projection and the original notification metadata; it does not mark the
--    notification as read and does not create a fictitious second alert.

CREATE OR REPLACE FUNCTION public.process_catalog_price_alert_event(
    p_event_type TEXT,
    p_alert_id UUID,
    p_platform_id UUID,
    p_platform_name TEXT,
    p_stale_since TIMESTAMPTZ,
    p_successful_update_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_inserted_alert_id UUID;
    v_existing public.catalog_price_alerts%ROWTYPE;
    v_admin RECORD;
    v_notification_id UUID;
    v_notification_count INTEGER := 0;
    v_status TEXT;
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required to process catalog price alerts'
            USING ERRCODE = '42501';
    END IF;

    IF p_event_type IS NULL
       OR p_event_type NOT IN ('catalog.price_update_stale', 'catalog.price_update_recovered')
       OR p_alert_id IS NULL
       OR p_platform_id IS NULL
       OR p_platform_name IS NULL
       OR pg_catalog.length(pg_catalog.btrim(p_platform_name)) NOT BETWEEN 1 AND 120
       OR p_stale_since IS NULL THEN
        RAISE EXCEPTION 'Invalid catalog price alert event'
            USING ERRCODE = '22023';
    END IF;

    IF p_event_type = 'catalog.price_update_stale' THEN
        IF p_successful_update_at IS NOT NULL THEN
            RAISE EXCEPTION 'Stale event must not include successful_update_at'
                USING ERRCODE = '22023';
        END IF;

        INSERT INTO public.catalog_price_alerts AS existing (
            alert_id,
            platform_id,
            platform_name,
            stale_since,
            status
        )
        VALUES (
            p_alert_id,
            p_platform_id,
            pg_catalog.btrim(p_platform_name),
            p_stale_since,
            'stale'
        )
        ON CONFLICT DO NOTHING
        RETURNING alert_id INTO v_inserted_alert_id;

        IF v_inserted_alert_id IS NULL THEN
            SELECT alert.*
            INTO v_existing
            FROM public.catalog_price_alerts AS alert
            WHERE alert.alert_id = p_alert_id
            FOR UPDATE;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Another stale alert is already open for this platform'
                    USING ERRCODE = '23505';
            END IF;

            IF v_existing.platform_id IS DISTINCT FROM p_platform_id
               OR v_existing.stale_since IS DISTINCT FROM p_stale_since THEN
                RAISE EXCEPTION 'Alert ID does not match the existing alert episode'
                    USING ERRCODE = '23505';
            END IF;

            v_status := v_existing.status;
        ELSE
            v_status := 'stale';

            FOR v_admin IN
                SELECT DISTINCT user_role.user_id
                FROM public.user_roles AS user_role
                WHERE user_role.role = 'admin'
            LOOP
                v_notification_id := NULL;

                INSERT INTO public.notifications (
                    event_key,
                    recipient_id,
                    event,
                    title,
                    body,
                    data
                )
                VALUES (
                    pg_catalog.format(
                        'catalog.price_update_stale:%s:%s',
                        p_alert_id,
                        v_admin.user_id
                    ),
                    v_admin.user_id,
                    'catalog.price_update_stale',
                    'Harga platform belum diperbarui',
                    pg_catalog.format(
                        'Data harga %s belum berhasil diperbarui lebih dari 24 jam.',
                        pg_catalog.btrim(p_platform_name)
                    ),
                    pg_catalog.jsonb_build_object(
                        'alertId', p_alert_id,
                        'platformId', p_platform_id,
                        'platformName', pg_catalog.btrim(p_platform_name),
                        'alertStatus', 'stale',
                        'staleSince', p_stale_since,
                        'occurredAt', v_now
                    )
                )
                ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING
                RETURNING id INTO v_notification_id;

                IF v_notification_id IS NOT NULL THEN
                    INSERT INTO public.notification_deliveries (
                        notification_id,
                        channel,
                        status,
                        delivered_at
                    )
                    VALUES (
                        v_notification_id,
                        'in_app',
                        'delivered',
                        v_now
                    )
                    ON CONFLICT (notification_id, channel) DO NOTHING;

                    v_notification_count := v_notification_count + 1;
                END IF;
            END LOOP;
        END IF;

    ELSE
        IF p_successful_update_at IS NULL
           OR p_successful_update_at < p_stale_since THEN
            RAISE EXCEPTION 'Recovered event requires a valid successful_update_at'
                USING ERRCODE = '22023';
        END IF;

        INSERT INTO public.catalog_price_alerts AS existing (
            alert_id,
            platform_id,
            platform_name,
            stale_since,
            status,
            successful_update_at,
            resolved_at
        )
        VALUES (
            p_alert_id,
            p_platform_id,
            pg_catalog.btrim(p_platform_name),
            p_stale_since,
            'resolved',
            p_successful_update_at,
            p_successful_update_at
        )
        ON CONFLICT (alert_id) DO UPDATE
        SET
            platform_name = EXCLUDED.platform_name,
            status = 'resolved',
            successful_update_at = EXCLUDED.successful_update_at,
            resolved_at = EXCLUDED.resolved_at,
            updated_at = v_now
        WHERE existing.platform_id = EXCLUDED.platform_id
          AND existing.stale_since = EXCLUDED.stale_since
        RETURNING status INTO v_status;

        IF v_status IS NULL THEN
            RAISE EXCEPTION 'Recovered event does not match the existing alert episode'
                USING ERRCODE = '23505';
        END IF;

        UPDATE public.notifications AS notification
        SET data = COALESCE(notification.data, '{}'::JSONB)
            || pg_catalog.jsonb_build_object(
                'alertStatus', 'resolved',
                'resolvedAt', p_successful_update_at,
                'successfulUpdateAt', p_successful_update_at
            )
        WHERE notification.event = 'catalog.price_update_stale'
          AND notification.data ->> 'alertId' = p_alert_id::TEXT;

        v_status := 'resolved';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'alertId', p_alert_id,
        'status', v_status,
        'notificationsCreated', v_notification_count
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.process_catalog_price_alert_event(
    TEXT, UUID, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_catalog_price_alert_event(
    TEXT, UUID, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ
) TO service_role;

COMMENT ON FUNCTION public.process_catalog_price_alert_event(
    TEXT, UUID, UUID, TEXT, TIMESTAMPTZ, TIMESTAMPTZ
) IS
    'Consumes P2 stale/recovered price events. Creates one Admin in-app notification per stale episode and closes the alert on recovery.';
