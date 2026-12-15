-- P3 Sprint 3 integration completion.
-- Apply after 011_notification_email_worker.sql.
--
-- This migration is additive: it does not edit previously-applied migrations.
-- It completes the public verification response, rejects past promotion dates,
-- notifies Admin after an applicant resubmits, and lets the email worker deliver
-- both initial-submission and resubmission events.

-- -----------------------------------------------------------------------------
-- 1. Publicly expose verification status for a batch of known restaurant IDs.
--    Only the restaurant UUID and boolean result are returned; claim documents,
--    applicant identity, and review details remain private.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_restaurant_verification_statuses(
    p_restaurant_ids UUID[]
)
RETURNS TABLE (
    restaurant_id UUID,
    is_verified BOOLEAN
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT
        restaurant.id,
        public.is_restaurant_verified(restaurant.id)
    FROM public.restaurants AS restaurant
    WHERE p_restaurant_ids IS NOT NULL
      AND restaurant.id = ANY (p_restaurant_ids)
    ORDER BY restaurant.id;
$function$;

REVOKE ALL ON FUNCTION public.get_restaurant_verification_statuses(UUID[])
    FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_restaurant_verification_statuses(UUID[])
    TO anon, authenticated;

COMMENT ON FUNCTION public.get_restaurant_verification_statuses(UUID[]) IS
    'Returns only the verification boolean for the supplied existing restaurant IDs; intended for public catalog list/detail responses.';

-- -----------------------------------------------------------------------------
-- 2. Prevent promotion submissions/resubmissions with a start date in the past
--    or at the current instant. The service layer also validates this for a
--    friendly error; this trigger is the authoritative database guard.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.validate_future_promotion_starts_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.starts_at IS NULL OR NEW.starts_at <= pg_catalog.clock_timestamp() THEN
            RAISE EXCEPTION
                'Promotion starts_at must be in the future'
                USING ERRCODE = '22023';
    END IF;

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_future_promotion_starts_at()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_validate_future_promotion_starts_at
    ON public.promotion_submission_details;

CREATE TRIGGER trg_validate_future_promotion_starts_at
BEFORE INSERT OR UPDATE OF starts_at
ON public.promotion_submission_details
FOR EACH ROW
EXECUTE FUNCTION public.validate_future_promotion_starts_at();

-- -----------------------------------------------------------------------------
-- 3. Permit the new resubmission event in the notifications event constraint.
--    Migration 002 originally allowed only the four initial event types.
-- -----------------------------------------------------------------------------

ALTER TABLE public.notifications
    DROP CONSTRAINT IF EXISTS notifications_event_check;

ALTER TABLE public.notifications
    ADD CONSTRAINT notifications_event_check
    CHECK (event IN (
        'submission.created',
        'submission.resubmitted',
        'submission.status_changed',
        'promotion.status_changed',
        'catalog.price_update_stale'
    ));

-- -----------------------------------------------------------------------------
-- 4. Notify every Admin when an applicant resubmits a revision.
--    The revision number is part of the event key, so each revision generates
--    one notification per Admin without duplicating notifications on retries.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.notify_p3_umkm_submission_resubmitted()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_admin RECORD;
    v_restaurant_name TEXT;
    v_submission_type_label TEXT;
    v_previous_status_label TEXT;
    v_notification_id UUID;
    v_event_key TEXT;
    v_occurred_at TIMESTAMPTZ := COALESCE(NEW.resubmitted_at, pg_catalog.now());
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
        ELSE 'pengajuan UMKM'
    END;

    v_previous_status_label := CASE OLD.status
        WHEN 'revision_requested' THEN 'revisi'
        WHEN 'rejected' THEN 'perbaikan setelah penolakan'
        ELSE 'pembaruan'
    END;

    FOR v_admin IN
        SELECT DISTINCT user_role.user_id
        FROM public.user_roles AS user_role
        WHERE user_role.role = 'admin'
    LOOP
        v_event_key := pg_catalog.format(
            'submission.resubmitted:%s:%s:%s',
            NEW.id,
            NEW.revision_number,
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
            'submission.resubmitted',
            NEW.id,
            NULL,
            'Pengajuan UMKM dikirim ulang',
            pg_catalog.format(
                'Pengajuan %s untuk %s telah dikirim ulang setelah %s dan menunggu peninjauan Admin.',
                v_submission_type_label,
                v_restaurant_name,
                v_previous_status_label
            ),
            pg_catalog.jsonb_build_object(
                'submissionType', NEW.submission_type,
                'restaurantId', NEW.restaurant_id,
                'restaurantName', v_restaurant_name,
                'status', NEW.status,
                'previousStatus', OLD.status,
                'revisionNumber', NEW.revision_number,
                'occurredAt', v_occurred_at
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

REVOKE ALL ON FUNCTION public.notify_p3_umkm_submission_resubmitted()
    FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_p3_umkm_submission_resubmitted_notification
    ON public.umkm_submissions;

CREATE TRIGGER trg_p3_umkm_submission_resubmitted_notification
AFTER UPDATE OF status, revision_number
ON public.umkm_submissions
FOR EACH ROW
WHEN (
    OLD.status IN ('revision_requested', 'rejected')
    AND NEW.status = 'pending_approval'
    AND NEW.revision_number = OLD.revision_number + 1
)
EXECUTE FUNCTION public.notify_p3_umkm_submission_resubmitted();

-- -----------------------------------------------------------------------------
-- 5. Email worker now supports the resubmission event as well.
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.claim_notification_email_deliveries(
    p_batch_size INTEGER,
    p_lease_seconds INTEGER,
    p_max_attempts INTEGER
)
RETURNS TABLE (
    delivery_id UUID,
    notification_id UUID,
    recipient_id UUID,
    recipient_email TEXT,
    title TEXT,
    body TEXT,
    event TEXT,
    lease_token UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF p_batch_size IS NULL
       OR p_batch_size < 1
       OR p_batch_size > 50 THEN
        RAISE EXCEPTION 'Invalid email delivery batch size'
            USING ERRCODE = '22023';
    END IF;

    IF p_lease_seconds IS NULL
       OR p_lease_seconds < 30
       OR p_lease_seconds > 3600 THEN
        RAISE EXCEPTION 'Invalid email delivery lease duration'
            USING ERRCODE = '22023';
    END IF;

    IF p_max_attempts IS NULL
       OR p_max_attempts < 1
       OR p_max_attempts > 20 THEN
        RAISE EXCEPTION 'Invalid email delivery max attempts'
            USING ERRCODE = '22023';
    END IF;

    -- Unsupported email events are not sent by this worker.
    UPDATE public.notification_deliveries AS delivery
    SET
        status = 'skipped',
        last_error = 'Email delivery is not enabled for this event',
        lease_token = NULL,
        lease_until = NULL,
        updated_at = pg_catalog.now()
    FROM public.notifications AS notification
    WHERE delivery.notification_id = notification.id
      AND delivery.channel = 'email'
      AND delivery.status = 'pending'
      AND notification.event NOT IN ('submission.created', 'submission.resubmitted')
      AND (
          delivery.lease_until IS NULL
          OR delivery.lease_until <= pg_catalog.now()
      );

    -- A missing recipient email address is a permanent delivery failure.
    UPDATE public.notification_deliveries AS delivery
    SET
        status = 'failed',
        last_error = 'Recipient email address is unavailable',
        lease_token = NULL,
        lease_until = NULL,
        updated_at = pg_catalog.now()
    FROM public.notifications AS notification
    LEFT JOIN auth.users AS recipient
        ON recipient.id = notification.recipient_id
    WHERE delivery.notification_id = notification.id
      AND delivery.channel = 'email'
      AND delivery.status = 'pending'
      AND notification.event IN ('submission.created', 'submission.resubmitted')
      AND (
          recipient.id IS NULL
          OR recipient.email IS NULL
          OR pg_catalog.btrim(recipient.email) = ''
      )
      AND (
          delivery.lease_until IS NULL
          OR delivery.lease_until <= pg_catalog.now()
      );

    -- Expire deliveries that exhausted their attempts, including deliveries
    -- whose previous worker crashed while holding a lease.
    UPDATE public.notification_deliveries AS delivery
    SET
        status = 'failed',
        last_error = COALESCE(
            delivery.last_error,
            'Maximum email delivery attempts reached'
        ),
        lease_token = NULL,
        lease_until = NULL,
        updated_at = pg_catalog.now()
    WHERE delivery.channel = 'email'
      AND delivery.status = 'pending'
      AND delivery.attempt_count >= p_max_attempts
      AND (
          delivery.lease_until IS NULL
          OR delivery.lease_until <= pg_catalog.now()
      );

    -- Lock eligible rows and skip rows already locked by another worker.
    -- The update and returned lease tokens happen in one transaction.
    RETURN QUERY
    WITH candidates AS (
        SELECT delivery.id
        FROM public.notification_deliveries AS delivery
        INNER JOIN public.notifications AS notification
            ON notification.id = delivery.notification_id
        INNER JOIN auth.users AS recipient
            ON recipient.id = notification.recipient_id
        WHERE delivery.channel = 'email'
          AND delivery.status = 'pending'
          AND notification.event IN ('submission.created', 'submission.resubmitted')
          AND recipient.email IS NOT NULL
          AND pg_catalog.btrim(recipient.email) <> ''
          AND delivery.attempt_count < p_max_attempts
          AND delivery.next_attempt_at <= pg_catalog.now()
          AND (
              delivery.lease_until IS NULL
              OR delivery.lease_until <= pg_catalog.now()
          )
        ORDER BY
            delivery.next_attempt_at,
            delivery.created_at,
            delivery.id
        LIMIT p_batch_size
        FOR UPDATE OF delivery SKIP LOCKED
    ),
    claimed AS (
        UPDATE public.notification_deliveries AS delivery
        SET
            lease_token = pg_catalog.gen_random_uuid(),
            lease_until = pg_catalog.now()
                + pg_catalog.make_interval(secs => p_lease_seconds),
            attempt_count = delivery.attempt_count + 1,
            last_attempt_at = pg_catalog.now(),
            updated_at = pg_catalog.now()
        FROM candidates
        WHERE delivery.id = candidates.id
        RETURNING
            delivery.id AS delivery_id,
            delivery.notification_id,
            delivery.lease_token
    )
    SELECT
        claimed.delivery_id,
        claimed.notification_id,
        notification.recipient_id,
        recipient.email::TEXT,
        notification.title,
        notification.body,
        notification.event,
        claimed.lease_token
    FROM claimed
    INNER JOIN public.notifications AS notification
        ON notification.id = claimed.notification_id
    INNER JOIN auth.users AS recipient
        ON recipient.id = notification.recipient_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_notification_email_deliveries(INTEGER, INTEGER, INTEGER)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_email_deliveries(INTEGER, INTEGER, INTEGER)
    TO service_role;

COMMENT ON FUNCTION public.claim_notification_email_deliveries(INTEGER, INTEGER, INTEGER) IS
    'Atomically claims pending submission.created and submission.resubmitted email deliveries using row locks and expiring leases.';
