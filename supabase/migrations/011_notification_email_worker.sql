
-- Notification email worker:
-- atomic claiming, lease management, retry scheduling, and provider tracking.
-- Apply after migration 010_attachment_policy_cleanup.sql.

-- -----------------------------------------------------------------------------
-- 1. Extend the notification delivery outbox
-- -----------------------------------------------------------------------------

ALTER TABLE public.notification_deliveries
    ADD COLUMN IF NOT EXISTS lease_token UUID,
    ADD COLUMN IF NOT EXISTS lease_until TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS next_attempt_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS provider_message_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW();

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'notification_deliveries_lease_pair_check'
          AND conrelid = 'public.notification_deliveries'::regclass
    ) THEN
        ALTER TABLE public.notification_deliveries
            ADD CONSTRAINT notification_deliveries_lease_pair_check
            CHECK (
                (lease_token IS NULL) = (lease_until IS NULL)
            );
    END IF;
END;
$migration$;

COMMENT ON COLUMN public.notification_deliveries.lease_token IS
    'Unique token identifying the worker currently holding the email delivery lease.';

COMMENT ON COLUMN public.notification_deliveries.lease_until IS
    'Expiration time of the current email delivery lease.';

COMMENT ON COLUMN public.notification_deliveries.next_attempt_at IS
    'Earliest time when a pending email delivery can be claimed again.';

COMMENT ON COLUMN public.notification_deliveries.provider_message_id IS
    'Message identifier returned by the external email provider.';

COMMENT ON COLUMN public.notification_deliveries.updated_at IS
    'Last time the delivery state was changed.';

CREATE INDEX IF NOT EXISTS idx_notification_deliveries_email_due
    ON public.notification_deliveries (
        next_attempt_at,
        created_at,
        id
    )
    WHERE channel = 'email'
      AND status = 'pending';


-- -----------------------------------------------------------------------------
-- 2. Atomic claim function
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
      AND notification.event IS DISTINCT FROM 'submission.created'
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
      AND notification.event = 'submission.created'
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
          AND notification.event = 'submission.created'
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


-- -----------------------------------------------------------------------------
-- 3. Complete a successfully delivered email
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.complete_notification_email_delivery(
    p_delivery_id UUID,
    p_lease_token UUID,
    p_provider_message_id TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_updated_rows INTEGER;
BEGIN
    IF p_delivery_id IS NULL
       OR p_lease_token IS NULL
       OR p_provider_message_id IS NULL
       OR pg_catalog.btrim(p_provider_message_id) = '' THEN
        RETURN FALSE;
    END IF;

    UPDATE public.notification_deliveries AS delivery
    SET
        status = 'delivered',
        delivered_at = pg_catalog.now(),
        provider_message_id = pg_catalog.btrim(p_provider_message_id),
        last_error = NULL,
        lease_token = NULL,
        lease_until = NULL,
        updated_at = pg_catalog.now()
    WHERE delivery.id = p_delivery_id
      AND delivery.channel = 'email'
      AND delivery.status = 'pending'
      AND delivery.lease_token = p_lease_token
      AND delivery.lease_until > pg_catalog.now();

    GET DIAGNOSTICS v_updated_rows = ROW_COUNT;

    RETURN v_updated_rows = 1;
END;
$function$;


-- -----------------------------------------------------------------------------
-- 4. Record a failed attempt and schedule retry when eligible
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.fail_notification_email_delivery(
    p_delivery_id UUID,
    p_lease_token UUID,
    p_error TEXT,
    p_retryable BOOLEAN,
    p_max_attempts INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_status TEXT;
BEGIN
    IF p_max_attempts IS NULL
       OR p_max_attempts < 1
       OR p_max_attempts > 20 THEN
        RAISE EXCEPTION 'Invalid email delivery max attempts'
            USING ERRCODE = '22023';
    END IF;

    IF p_retryable IS NULL THEN
        RAISE EXCEPTION 'Retryable flag cannot be null'
            USING ERRCODE = '22023';
    END IF;

    IF p_delivery_id IS NULL OR p_lease_token IS NULL THEN
        RETURN 'lease_lost';
    END IF;

    UPDATE public.notification_deliveries AS delivery
    SET
        status = CASE
            WHEN p_retryable
                 AND delivery.attempt_count < p_max_attempts
                THEN 'pending'
            ELSE 'failed'
        END,

        next_attempt_at = CASE
            WHEN p_retryable
                 AND delivery.attempt_count < p_max_attempts
            THEN
                pg_catalog.now()
                + pg_catalog.make_interval(
                    secs => CASE
                        WHEN delivery.attempt_count <= 1 THEN 30
                        WHEN delivery.attempt_count = 2 THEN 60
                        WHEN delivery.attempt_count = 3 THEN 120
                        WHEN delivery.attempt_count = 4 THEN 240
                        WHEN delivery.attempt_count = 5 THEN 480
                        WHEN delivery.attempt_count = 6 THEN 960
                        WHEN delivery.attempt_count = 7 THEN 1920
                        ELSE 3600
                    END
                )
            ELSE pg_catalog.now()
        END,

        last_error = pg_catalog.left(
            pg_catalog.regexp_replace(
                COALESCE(
                    NULLIF(pg_catalog.btrim(p_error), ''),
                    'Email delivery failed'
                ),
                E'[\\r\\n]+',
                ' ',
                'g'
            ),
            1000
        ),

        lease_token = NULL,
        lease_until = NULL,
        updated_at = pg_catalog.now()

    WHERE delivery.id = p_delivery_id
      AND delivery.channel = 'email'
      AND delivery.status = 'pending'
      AND delivery.lease_token = p_lease_token
      AND delivery.lease_until > pg_catalog.now()

    RETURNING delivery.status INTO v_status;

    IF NOT FOUND THEN
        RETURN 'lease_lost';
    END IF;

    RETURN v_status;
END;
$function$;


-- -----------------------------------------------------------------------------
-- 5. Restrict RPC execution to the service role
-- -----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION
    public.claim_notification_email_deliveries(INTEGER, INTEGER, INTEGER)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.complete_notification_email_delivery(UUID, UUID, TEXT)
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
    public.fail_notification_email_delivery(UUID, UUID, TEXT, BOOLEAN, INTEGER)
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
    public.claim_notification_email_deliveries(INTEGER, INTEGER, INTEGER)
    TO service_role;

GRANT EXECUTE ON FUNCTION
    public.complete_notification_email_delivery(UUID, UUID, TEXT)
    TO service_role;

GRANT EXECUTE ON FUNCTION
    public.fail_notification_email_delivery(UUID, UUID, TEXT, BOOLEAN, INTEGER)
    TO service_role;

COMMENT ON FUNCTION public.claim_notification_email_deliveries(INTEGER, INTEGER, INTEGER) IS
    'Atomically claims pending submission.created email deliveries using row locks and expiring leases.';

COMMENT ON FUNCTION public.complete_notification_email_delivery(UUID, UUID, TEXT) IS
    'Marks a claimed email delivery as delivered and stores the provider message ID.';

COMMENT ON FUNCTION public.fail_notification_email_delivery(UUID, UUID, TEXT, BOOLEAN, INTEGER) IS
    'Records an email delivery failure and schedules exponential-backoff retries when eligible.';
