-- Sprint 2 P3: transactional notification events for UMKM submissions.
-- Apply after migrations 001-006.
--
-- Design notes:
-- - submission.created is emitted after a row is inserted into umkm_submissions.
-- - submission.status_changed is emitted after an Admin review row is inserted.
--   This deliberately avoids notifying applicants for user-initiated resubmission,
--   cancellation, or payment-expiry status changes.
-- - Notification rows and delivery-outbox rows are written in the same transaction
--   as the originating submission/review operation.
-- - No client INSERT policy is added. Trigger functions use SECURITY DEFINER and
--   have EXECUTE revoked from API roles.

-- -----------------------------------------------------------------------------
-- 1. Idempotency key on in-app notification records
-- -----------------------------------------------------------------------------

ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS event_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_event_key
    ON public.notifications (event_key)
    WHERE event_key IS NOT NULL;

COMMENT ON COLUMN public.notifications.event_key IS
    'Deterministic source-event/recipient key used to prevent duplicate notification rows.';

-- -----------------------------------------------------------------------------
-- 2. Delivery outbox
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notification_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id UUID NOT NULL
        REFERENCES public.notifications(id) ON DELETE CASCADE,
    channel TEXT NOT NULL
        CHECK (channel IN ('in_app', 'email')),
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'delivered', 'failed', 'skipped')),
    attempt_count INTEGER NOT NULL DEFAULT 0
        CHECK (attempt_count >= 0),
    last_attempt_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT notification_deliveries_notification_channel_unique
        UNIQUE (notification_id, channel),
    CONSTRAINT notification_deliveries_delivery_timestamp_check
        CHECK (status <> 'delivered' OR delivered_at IS NOT NULL)
);

COMMENT ON TABLE public.notification_deliveries IS
    'Private delivery outbox for in-app and email notification channels. In-app rows are delivered when persisted; email rows remain pending until a provider worker is configured.';

CREATE INDEX IF NOT EXISTS idx_notification_deliveries_pending
    ON public.notification_deliveries (channel, created_at)
    WHERE status = 'pending';

ALTER TABLE public.notification_deliveries ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.notification_deliveries
    FROM PUBLIC, anon, authenticated;

GRANT ALL ON public.notification_deliveries TO service_role;

-- -----------------------------------------------------------------------------
-- 3. Trigger: new submission -> Admin in-app notification + email outbox
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.notify_p3_umkm_submission_created()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_admin RECORD;
    v_restaurant_name TEXT;
    v_submission_type_label TEXT;
    v_notification_id UUID;
    v_event_key TEXT;
    v_occurred_at TIMESTAMPTZ := COALESCE(NEW.submitted_at, pg_catalog.now());
BEGIN
    SELECT restaurant.name
    INTO v_restaurant_name
    FROM public.restaurants AS restaurant
    WHERE restaurant.id = NEW.restaurant_id;

    v_restaurant_name := COALESCE(v_restaurant_name, 'Restoran');

    v_submission_type_label := CASE NEW.submission_type
        WHEN 'claim' THEN 'klaim profil bisnis'
        WHEN 'correction' THEN 'koreksi data'
        WHEN 'promotion' THEN 'promosi berbayar'
        ELSE 'UMKM'
    END;

    FOR v_admin IN
        SELECT DISTINCT user_role.user_id
        FROM public.user_roles AS user_role
        WHERE user_role.role = 'admin'
    LOOP
        v_event_key := pg_catalog.format(
            'submission.created:%s:%s',
            NEW.id,
            v_admin.user_id
        );
        v_notification_id := NULL;

        INSERT INTO public.notifications (
            event_key,
            recipient_id,
            event,
            submission_id,
            promotion_id,
            title,
            body,
            data
        )
        VALUES (
            v_event_key,
            v_admin.user_id,
            'submission.created',
            NEW.id,
            NULL,
            'Pengajuan UMKM baru',
            pg_catalog.format(
                'Pengajuan %s untuk %s menunggu peninjauan Admin.',
                v_submission_type_label,
                v_restaurant_name
            ),
            pg_catalog.jsonb_build_object(
                'submissionType', NEW.submission_type,
                'restaurantId', NEW.restaurant_id,
                'restaurantName', v_restaurant_name,
                'status', NEW.status,
                'occurredAt', v_occurred_at
            )
        )
        ON CONFLICT (event_key) WHERE event_key IS NOT NULL DO NOTHING
        RETURNING id INTO v_notification_id;

        -- The delivery rows are created only when a new notification row was
        -- inserted. A repeated source event therefore cannot duplicate delivery.
        IF v_notification_id IS NOT NULL THEN
            INSERT INTO public.notification_deliveries (
                notification_id,
                channel,
                status,
                delivered_at
            )
            VALUES
                (
                    v_notification_id,
                    'in_app',
                    'delivered',
                    pg_catalog.now()
                ),
                (
                    v_notification_id,
                    'email',
                    'pending',
                    NULL
                )
            ON CONFLICT (notification_id, channel) DO NOTHING;
        END IF;
    END LOOP;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.notify_p3_umkm_submission_created()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_p3_umkm_submission_created_notification
    ON public.umkm_submissions;

CREATE TRIGGER trg_p3_umkm_submission_created_notification
AFTER INSERT ON public.umkm_submissions
FOR EACH ROW
EXECUTE FUNCTION public.notify_p3_umkm_submission_created();

-- -----------------------------------------------------------------------------
-- 4. Trigger: Admin review -> applicant in-app status notification
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.notify_p3_umkm_submission_reviewed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_applicant_id UUID;
    v_submission_status TEXT;
    v_submission_type TEXT;
    v_restaurant_id UUID;
    v_restaurant_name TEXT;
    v_submission_type_label TEXT;
    v_status_label TEXT;
    v_notification_id UUID;
    v_event_key TEXT;
BEGIN
    SELECT
        submission.applicant_id,
        submission.status,
        submission.submission_type,
        submission.restaurant_id,
        restaurant.name
    INTO
        v_applicant_id,
        v_submission_status,
        v_submission_type,
        v_restaurant_id,
        v_restaurant_name
    FROM public.umkm_submissions AS submission
    LEFT JOIN public.restaurants AS restaurant
        ON restaurant.id = submission.restaurant_id
    WHERE submission.id = NEW.submission_id;

    IF NOT FOUND OR v_applicant_id IS NULL THEN
        RETURN NEW;
    END IF;

    v_restaurant_name := COALESCE(v_restaurant_name, 'Restoran');

    v_submission_type_label := CASE v_submission_type
        WHEN 'claim' THEN 'klaim profil bisnis'
        WHEN 'correction' THEN 'koreksi data'
        WHEN 'promotion' THEN 'promosi berbayar'
        ELSE 'pengajuan UMKM'
    END;

    v_status_label := CASE v_submission_status
        WHEN 'approved' THEN 'disetujui'
        WHEN 'rejected' THEN 'ditolak'
        WHEN 'revision_requested' THEN 'memerlukan revisi'
        ELSE v_submission_status
    END;

    v_event_key := pg_catalog.format(
        'submission.status_changed:%s:%s',
        NEW.id,
        v_applicant_id
    );
    v_notification_id := NULL;

    INSERT INTO public.notifications (
        event_key,
        recipient_id,
        event,
        submission_id,
        promotion_id,
        title,
        body,
        data
    )
    VALUES (
        v_event_key,
        v_applicant_id,
        'submission.status_changed',
        NEW.submission_id,
        NULL,
        'Status pengajuan UMKM diperbarui',
        pg_catalog.format(
            'Pengajuan %s untuk %s %s.',
            v_submission_type_label,
            v_restaurant_name,
            v_status_label
        ),
        pg_catalog.jsonb_strip_nulls(
            pg_catalog.jsonb_build_object(
                'submissionType', v_submission_type,
                'restaurantId', v_restaurant_id,
                'restaurantName', v_restaurant_name,
                'status', v_submission_status,
                'reviewAction', NEW.action,
                'reviewId', NEW.id,
                'visibleToApplicant', NEW.visible_to_applicant,
                'reviewNote', CASE
                    WHEN NEW.visible_to_applicant THEN NEW.note
                    ELSE NULL
                END,
                'occurredAt', NEW.reviewed_at
            )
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
            pg_catalog.now()
        )
        ON CONFLICT (notification_id, channel) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.notify_p3_umkm_submission_reviewed()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_p3_umkm_submission_reviewed_notification
    ON public.submission_reviews;

CREATE TRIGGER trg_p3_umkm_submission_reviewed_notification
AFTER INSERT ON public.submission_reviews
FOR EACH ROW
EXECUTE FUNCTION public.notify_p3_umkm_submission_reviewed();

-- No trigger is attached to general UPDATEs of umkm_submissions.status.
-- This intentionally excludes user resubmission/cancellation and payment expiry
-- from the Admin-review notification event, per README product rules.
