-- ============================================================================
-- 020. P2 -> P3 CATALOG PRICE ALERT CONTRACT COMPATIBILITY
-- ============================================================================
-- P2 remains the source of truth in public.catalog_stale_alerts.
-- P3 stores a projection and Admin notifications keyed by P2 event_key.
-- Recovery is reconciled from P2 closed_at; P2 does not emit a recovery event.
-- ============================================================================

BEGIN;

-- The P3-owned platform_id UUID column from migration 018 is retained for
-- legacy rows, but new rows use source_platform_id BIGINT from P2.
ALTER TABLE public.catalog_price_alerts
    ALTER COLUMN platform_id DROP NOT NULL;

ALTER TABLE public.catalog_price_alerts
    ADD COLUMN IF NOT EXISTS event_key TEXT,
    ADD COLUMN IF NOT EXISTS offer_id UUID,
    ADD COLUMN IF NOT EXISTS source_platform_id BIGINT,
    ADD COLUMN IF NOT EXISTS platform_code TEXT,
    ADD COLUMN IF NOT EXISTS stale_basis TEXT,
    ADD COLUMN IF NOT EXISTS hours_stale NUMERIC(10,2),
    ADD COLUMN IF NOT EXISTS severity TEXT,
    ADD COLUMN IF NOT EXISTS last_price_updated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_availability_updated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS source_opened_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS source_closed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS source_closed_reason TEXT,
    ADD COLUMN IF NOT EXISTS source_updated_at TIMESTAMPTZ;

DO $constraints$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'catalog_price_alerts_offer_id_fkey'
          AND conrelid = 'public.catalog_price_alerts'::regclass
    ) THEN
        ALTER TABLE public.catalog_price_alerts
            ADD CONSTRAINT catalog_price_alerts_offer_id_fkey
            FOREIGN KEY (offer_id)
            REFERENCES public.platform_offers(id)
            ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'catalog_price_alerts_source_platform_id_fkey'
          AND conrelid = 'public.catalog_price_alerts'::regclass
    ) THEN
        ALTER TABLE public.catalog_price_alerts
            ADD CONSTRAINT catalog_price_alerts_source_platform_id_fkey
            FOREIGN KEY (source_platform_id)
            REFERENCES public.platforms(id)
            ON DELETE RESTRICT;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'catalog_price_alerts_stale_basis_check'
          AND conrelid = 'public.catalog_price_alerts'::regclass
    ) THEN
        ALTER TABLE public.catalog_price_alerts
            ADD CONSTRAINT catalog_price_alerts_stale_basis_check
            CHECK (
                stale_basis IS NULL
                OR stale_basis IN ('price', 'availability', 'both')
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'catalog_price_alerts_hours_stale_check'
          AND conrelid = 'public.catalog_price_alerts'::regclass
    ) THEN
        ALTER TABLE public.catalog_price_alerts
            ADD CONSTRAINT catalog_price_alerts_hours_stale_check
            CHECK (hours_stale IS NULL OR hours_stale > 24);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'catalog_price_alerts_severity_check'
          AND conrelid = 'public.catalog_price_alerts'::regclass
    ) THEN
        ALTER TABLE public.catalog_price_alerts
            ADD CONSTRAINT catalog_price_alerts_severity_check
            CHECK (severity IS NULL OR severity IN ('warning', 'critical'));
    END IF;
END;
$constraints$;

-- The original one-open-alert-per-UUID-platform index is incompatible with
-- P2's offer/platform model. event_key identifies each episode instead.
DROP INDEX IF EXISTS public.uq_catalog_price_alerts_one_stale_per_platform;

CREATE UNIQUE INDEX IF NOT EXISTS uq_catalog_price_alerts_event_key
    ON public.catalog_price_alerts (event_key)
    WHERE event_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_catalog_price_alerts_source_updated
    ON public.catalog_price_alerts (source_updated_at ASC)
    WHERE event_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_catalog_price_alerts_source_offer_platform
    ON public.catalog_price_alerts (offer_id, source_platform_id, source_opened_at DESC)
    WHERE event_key IS NOT NULL;

COMMENT ON TABLE public.catalog_price_alerts IS
    'P3-owned projection of P2 catalog_stale_alerts. P2 event_key identifies each alert episode; P2 closed_at determines resolution.';

COMMENT ON COLUMN public.catalog_price_alerts.platform_id IS
    'Legacy P3 UUID platform reference retained for rows created before migration 020. New P2 projections use source_platform_id BIGINT.';

COMMENT ON COLUMN public.catalog_price_alerts.source_updated_at IS
    'Last public.catalog_stale_alerts.updated_at value reconciled into this P3 projection.';

-- Internal helper: load the authoritative P2 row and upsert the P3 projection
-- and one in-app notification per Admin. This function never writes to P2.
CREATE OR REPLACE FUNCTION public.sync_p2_catalog_price_alert(
    p_event_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_source RECORD;
    v_stale_since TIMESTAMPTZ;
    v_status TEXT;
    v_admin RECORD;
    v_notification_id UUID;
    v_notification_key TEXT;
    v_notification_data JSONB;
    v_title TEXT;
    v_body TEXT;
    v_created_count INTEGER := 0;
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required to sync catalog price alerts'
            USING ERRCODE = '42501';
    END IF;

    IF p_event_key IS NULL
       OR pg_catalog.length(pg_catalog.btrim(p_event_key)) < 1
       OR pg_catalog.length(p_event_key) > 512 THEN
        RAISE EXCEPTION 'Invalid catalog price alert event key'
            USING ERRCODE = '22023';
    END IF;

    SELECT
        alert.id AS alert_id,
        alert.offer_id,
        alert.platform_id AS source_platform_id,
        alert.event_key,
        alert.stale_basis,
        alert.last_price_updated_at,
        alert.last_availability_updated_at,
        alert.hours_stale,
        alert.severity,
        alert.opened_at,
        alert.closed_at,
        alert.closed_reason,
        alert.updated_at AS source_updated_at,
        platform.code AS platform_code,
        platform.name AS platform_name
    INTO v_source
    FROM public.catalog_stale_alerts AS alert
    INNER JOIN public.platforms AS platform
        ON platform.id = alert.platform_id
    WHERE alert.event_key = p_event_key
    FOR SHARE OF alert;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'P2 catalog stale alert was not found'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_source.stale_basis = 'price' THEN
        v_stale_since := v_source.last_price_updated_at;
    ELSIF v_source.stale_basis = 'availability' THEN
        v_stale_since := v_source.last_availability_updated_at;
    ELSIF v_source.stale_basis = 'both' THEN
        IF v_source.last_price_updated_at IS NULL
           OR v_source.last_availability_updated_at IS NULL THEN
            RAISE EXCEPTION 'P2 both-basis alert is missing a source timestamp'
                USING ERRCODE = '22023';
        END IF;
        v_stale_since := LEAST(
            v_source.last_price_updated_at,
            v_source.last_availability_updated_at
        );
    ELSE
        RAISE EXCEPTION 'P2 catalog stale alert has an invalid stale_basis'
            USING ERRCODE = '22023';
    END IF;

    IF v_stale_since IS NULL
       OR v_source.hours_stale <= 24
       OR v_source.severity NOT IN ('warning', 'critical')
       OR pg_catalog.length(pg_catalog.btrim(v_source.platform_name)) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION 'P2 catalog stale alert contains invalid source data'
            USING ERRCODE = '22023';
    END IF;

    v_status := CASE
        WHEN v_source.closed_at IS NULL THEN 'stale'
        ELSE 'resolved'
    END;

    INSERT INTO public.catalog_price_alerts (
        alert_id,
        platform_id,
        platform_name,
        stale_since,
        status,
        successful_update_at,
        resolved_at,
        offer_id,
        source_platform_id,
        event_key,
        platform_code,
        stale_basis,
        hours_stale,
        severity,
        last_price_updated_at,
        last_availability_updated_at,
        source_opened_at,
        source_closed_at,
        source_closed_reason,
        source_updated_at
    )
    VALUES (
        v_source.alert_id,
        NULL,
        pg_catalog.btrim(v_source.platform_name),
        v_stale_since,
        v_status,
        v_source.closed_at,
        v_source.closed_at,
        v_source.offer_id,
        v_source.source_platform_id,
        v_source.event_key,
        v_source.platform_code,
        v_source.stale_basis,
        v_source.hours_stale,
        v_source.severity,
        v_source.last_price_updated_at,
        v_source.last_availability_updated_at,
        v_source.opened_at,
        v_source.closed_at,
        v_source.closed_reason,
        v_source.source_updated_at
    )
    ON CONFLICT (alert_id) DO UPDATE
    SET
        platform_id = NULL,
        platform_name = EXCLUDED.platform_name,
        stale_since = EXCLUDED.stale_since,
        status = EXCLUDED.status,
        successful_update_at = EXCLUDED.successful_update_at,
        resolved_at = EXCLUDED.resolved_at,
        offer_id = EXCLUDED.offer_id,
        source_platform_id = EXCLUDED.source_platform_id,
        event_key = EXCLUDED.event_key,
        platform_code = EXCLUDED.platform_code,
        stale_basis = EXCLUDED.stale_basis,
        hours_stale = EXCLUDED.hours_stale,
        severity = EXCLUDED.severity,
        last_price_updated_at = EXCLUDED.last_price_updated_at,
        last_availability_updated_at = EXCLUDED.last_availability_updated_at,
        source_opened_at = EXCLUDED.source_opened_at,
        source_closed_at = EXCLUDED.source_closed_at,
        source_closed_reason = EXCLUDED.source_closed_reason,
        source_updated_at = EXCLUDED.source_updated_at,
        updated_at = v_now;

    v_title := CASE
        WHEN v_source.severity = 'critical'
            THEN 'Data katalog sangat terlambat diperbarui'
        ELSE 'Data katalog belum diperbarui'
    END;

    v_body := pg_catalog.format(
        'Data %s untuk penawaran %s belum diperbarui selama %s jam.',
        pg_catalog.btrim(v_source.platform_name),
        v_source.offer_id,
        v_source.hours_stale
    );

    v_notification_data := pg_catalog.jsonb_build_object(
        'alertId', v_source.alert_id,
        'eventKey', v_source.event_key,
        'offerId', v_source.offer_id,
        'platformId', v_source.source_platform_id,
        'platformCode', v_source.platform_code,
        'platformName', pg_catalog.btrim(v_source.platform_name),
        'staleSince', v_stale_since,
        'staleBasis', v_source.stale_basis,
        'hoursStale', v_source.hours_stale,
        'severity', v_source.severity,
        'lastPriceUpdatedAt', v_source.last_price_updated_at,
        'lastAvailabilityUpdatedAt', v_source.last_availability_updated_at,
        'alertStatus', v_status,
        'occurredAt', v_source.opened_at,
        'resolvedAt', v_source.closed_at,
        'closedReason', v_source.closed_reason
    );

    FOR v_admin IN
        SELECT DISTINCT user_role.user_id
        FROM public.user_roles AS user_role
        WHERE user_role.role = 'admin'
    LOOP
        v_notification_key := pg_catalog.format(
            'catalog.price_update_stale:%s:%s',
            v_source.event_key,
            v_admin.user_id
        );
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
            v_notification_key,
            v_admin.user_id,
            'catalog.price_update_stale',
            v_title,
            v_body,
            v_notification_data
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

            v_created_count := v_created_count + 1;
        ELSE
            -- Severity escalation and P2 recovery update the existing row's
            -- metadata without creating another notification or marking it read.
            UPDATE public.notifications AS notification
            SET
                title = v_title,
                body = v_body,
                data = COALESCE(notification.data, '{}'::JSONB)
                    || v_notification_data
            WHERE notification.event_key = v_notification_key;
        END IF;
    END LOOP;

    RETURN pg_catalog.jsonb_build_object(
        'alertId', v_source.alert_id,
        'eventKey', v_source.event_key,
        'status', v_status,
        'notificationsCreated', v_created_count
    );
END;
$function$;

-- Event ingestion is keyed only by the P2-produced event_key. The database
-- reads the authoritative offer, platform, timestamps, severity, and closure
-- state from P2 rather than trusting duplicate payload fields.
CREATE OR REPLACE FUNCTION public.process_catalog_price_alert_event(
    p_event_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required to process catalog price alerts'
            USING ERRCODE = '42501';
    END IF;

    RETURN public.sync_p2_catalog_price_alert(p_event_key);
END;
$function$;

-- Reconcile all P2 alerts that are missing from P3 or have changed since the
-- last projection. This repairs missed HTTP events and mirrors closed_at.
CREATE OR REPLACE FUNCTION public.reconcile_catalog_price_alerts(
    p_batch_size INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_candidate RECORD;
    v_result JSONB;
    v_processed INTEGER := 0;
    v_notifications_created INTEGER := 0;
    v_stale_count INTEGER := 0;
    v_resolved_count INTEGER := 0;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required to reconcile catalog price alerts'
            USING ERRCODE = '42501';
    END IF;

    IF p_batch_size IS NULL OR p_batch_size < 1 OR p_batch_size > 500 THEN
        RAISE EXCEPTION 'Catalog price alert reconciliation batch must be between 1 and 500'
            USING ERRCODE = '22023';
    END IF;

    FOR v_candidate IN
        SELECT source.event_key
        FROM public.catalog_stale_alerts AS source
        LEFT JOIN public.catalog_price_alerts AS projection
            ON projection.event_key = source.event_key
        WHERE projection.event_key IS NULL
           OR projection.source_updated_at IS DISTINCT FROM source.updated_at
        ORDER BY source.updated_at ASC, source.id ASC
        LIMIT p_batch_size
    LOOP
        v_result := public.sync_p2_catalog_price_alert(v_candidate.event_key);
        v_processed := v_processed + 1;
        v_notifications_created := v_notifications_created
            + COALESCE((v_result ->> 'notificationsCreated')::INTEGER, 0);

        IF v_result ->> 'status' = 'stale' THEN
            v_stale_count := v_stale_count + 1;
        ELSIF v_result ->> 'status' = 'resolved' THEN
            v_resolved_count := v_resolved_count + 1;
        END IF;
    END LOOP;

    RETURN pg_catalog.jsonb_build_object(
        'processed', v_processed,
        'notificationsCreated', v_notifications_created,
        'staleCount', v_stale_count,
        'resolvedCount', v_resolved_count
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_p2_catalog_price_alert(TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_p2_catalog_price_alert(TEXT)
    TO service_role;

REVOKE ALL ON FUNCTION public.process_catalog_price_alert_event(TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.process_catalog_price_alert_event(TEXT)
    TO service_role;

REVOKE ALL ON FUNCTION public.reconcile_catalog_price_alerts(INTEGER)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_catalog_price_alerts(INTEGER)
    TO service_role;

COMMENT ON FUNCTION public.process_catalog_price_alert_event(TEXT) IS
    'Consumes a P2 stale-price event by event_key, reads the authoritative P2 alert row, and creates idempotent P3 Admin notifications.';

COMMENT ON FUNCTION public.reconcile_catalog_price_alerts(INTEGER) IS
    'Reconciles P3 catalog price alert projections from P2 catalog_stale_alerts, including P2 closed_at recovery state.';

COMMIT;
