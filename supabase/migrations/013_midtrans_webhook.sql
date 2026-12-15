
-- ============================================================================
-- 013. MIDTRANS WEBHOOK AND PAYMENT NOTIFICATION PROCESSING
-- ============================================================================
-- Adds provider transaction metadata and a trusted, atomic RPC for processing
-- verified Midtrans notifications.
--
-- The application must verify the notification signature, merchant identity,
-- and transaction status before calling this RPC.
--
-- Promotion activation and refund processing are handled by later checkpoints.
-- ============================================================================

-- 1. Store provider transaction identity and status metadata.

ALTER TABLE public.payment_invoices
    ADD COLUMN IF NOT EXISTS transaction_id TEXT,
    ADD COLUMN IF NOT EXISTS provider_transaction_status TEXT,
    ADD COLUMN IF NOT EXISTS provider_fraud_status TEXT,
    ADD COLUMN IF NOT EXISTS provider_event_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS
    uq_payment_invoices_provider_transaction_id
ON public.payment_invoices (provider, transaction_id)
WHERE transaction_id IS NOT NULL;

COMMENT ON COLUMN public.payment_invoices.transaction_id IS
    'Transaction ID returned by Midtrans. Server-side metadata; not exposed to browser roles.';

COMMENT ON COLUMN public.payment_invoices.provider_transaction_status IS
    'Latest accepted transaction_status returned by the verified payment provider.';

COMMENT ON COLUMN public.payment_invoices.provider_fraud_status IS
    'Latest accepted fraud_status returned by the verified payment provider, when supplied.';

COMMENT ON COLUMN public.payment_invoices.provider_event_at IS
    'Provider event timestamp associated with the latest accepted notification.';

-- ============================================================================
-- 2. Atomic processing RPC
-- ============================================================================
-- Only the trusted service role may execute this function.
--
-- The invoice row is locked before state validation and update. Repeated
-- notifications are acknowledged without applying the same transition twice.
--
-- This function does not activate promotions or process refunds.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.process_midtrans_payment_notification(
    p_order_id TEXT,
    p_transaction_id TEXT,
    p_transaction_status TEXT,
    p_fraud_status TEXT,
    p_gross_amount NUMERIC,
    p_currency TEXT,
    p_paid_at TIMESTAMPTZ DEFAULT NULL,
    p_provider_event_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_invoice public.payment_invoices%ROWTYPE;
    v_order_id TEXT;
    v_transaction_id TEXT;
    v_transaction_status TEXT;
    v_fraud_status TEXT;
    v_currency TEXT;
    v_next_payment_status TEXT;
    v_current_transaction_status TEXT;
    v_current_fraud_status TEXT;
    v_duplicate BOOLEAN := FALSE;
    v_stale BOOLEAN := FALSE;
BEGIN
    -- Restrict execution to the trusted backend service role.
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION
            'Service role required to process payment notifications'
            USING ERRCODE = '42501';
    END IF;

    -- Normalize input.
    v_order_id := NULLIF(
        btrim(COALESCE(p_order_id, '')),
        ''
    );

    v_transaction_id := NULLIF(
        btrim(COALESCE(p_transaction_id, '')),
        ''
    );

    v_transaction_status := lower(
        btrim(COALESCE(p_transaction_status, ''))
    );

    v_fraud_status := NULLIF(
        lower(btrim(COALESCE(p_fraud_status, ''))),
        ''
    );

    v_currency := upper(
        btrim(COALESCE(p_currency, ''))
    );

    -- Validate required fields.
    IF v_order_id IS NULL
       OR v_transaction_id IS NULL
       OR v_transaction_status = ''
       OR p_gross_amount IS NULL
       OR p_gross_amount <= 0
       OR v_currency = '' THEN
        RAISE EXCEPTION
            'Required payment notification fields are missing or invalid'
            USING ERRCODE = '22023';
    END IF;

    IF v_transaction_status NOT IN (
        'pending',
        'authorize',
        'capture',
        'settlement',
        'deny',
        'cancel',
        'expire',
        'failure'
    ) THEN
        RAISE EXCEPTION
            'Unsupported Midtrans transaction status'
            USING ERRCODE = '22023';
    END IF;

    IF v_fraud_status IS NOT NULL
       AND v_fraud_status NOT IN (
           'accept',
           'challenge',
           'deny'
       ) THEN
        RAISE EXCEPTION
            'Unsupported Midtrans fraud status'
            USING ERRCODE = '22023';
    END IF;

    -- Lock the invoice identified by the deterministic Midtrans order ID.
    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.external_reference = v_order_id
      AND invoice.provider = 'midtrans'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Midtrans order does not match an existing invoice'
            USING ERRCODE = 'P0002';
    END IF;

    -- Validate amount and currency again inside the database transaction.
    IF v_invoice.amount <> p_gross_amount THEN
        RAISE EXCEPTION
            'Midtrans gross amount does not match the invoice'
            USING ERRCODE = '22023';
    END IF;

    IF v_invoice.currency <> v_currency THEN
        RAISE EXCEPTION
            'Midtrans currency does not match the invoice'
            USING ERRCODE = '22023';
    END IF;

    -- One invoice cannot be associated with two different Midtrans
    -- transaction IDs.
    IF v_invoice.transaction_id IS NOT NULL
       AND v_invoice.transaction_id <> v_transaction_id THEN
        RAISE EXCEPTION
            'Midtrans transaction ID does not match the existing invoice'
            USING ERRCODE = '23505';
    END IF;

    v_current_transaction_status := lower(
        COALESCE(v_invoice.provider_transaction_status, '')
    );

    v_current_fraud_status := lower(
        COALESCE(v_invoice.provider_fraud_status, '')
    );

    -- Map provider status into the application's payment status.
    --
    -- capture / settlement:
    --   fraud_status=accept or absent -> paid
    --   fraud_status=challenge       -> pending
    --   fraud_status=deny            -> failed
    --
    -- authorize remains pending because this application does not use
    -- Midtrans pre-authorization as its standard payment flow.
    v_next_payment_status := CASE
        WHEN v_transaction_status IN ('capture', 'settlement')
             AND v_fraud_status = 'deny'
            THEN 'failed'

        WHEN v_transaction_status IN ('capture', 'settlement')
             AND v_fraud_status = 'challenge'
            THEN 'pending'

        WHEN v_transaction_status IN ('capture', 'settlement')
            THEN 'paid'

        WHEN v_transaction_status IN ('pending', 'authorize')
            THEN 'pending'

        WHEN v_transaction_status IN ('deny', 'failure')
            THEN 'failed'

        WHEN v_transaction_status = 'cancel'
            THEN 'cancelled'

        WHEN v_transaction_status = 'expire'
            THEN 'expired'

        ELSE NULL
    END;

    IF v_next_payment_status IS NULL THEN
        RAISE EXCEPTION
            'Could not map Midtrans transaction status'
            USING ERRCODE = '22023';
    END IF;

    -- Repeated event with the same transaction status and fraud status
    -- is idempotent.
    --
    -- If fraud_status is omitted in a later notification, retain the
    -- previously known fraud result.
    IF v_current_transaction_status = v_transaction_status
       AND (
           v_fraud_status IS NULL
           OR v_current_fraud_status = v_fraud_status
       ) THEN
        v_duplicate := TRUE;
    END IF;

    IF v_duplicate THEN
        RETURN jsonb_build_object(
            'processed', FALSE,
            'duplicate', TRUE,
            'stale', FALSE,
            'invoiceId', v_invoice.id,
            'submissionId', v_invoice.submission_id,
            'paymentStatus', v_invoice.payment_status,
            'providerTransactionStatus',
                v_invoice.provider_transaction_status
        );
    END IF;

    -- Guard against out-of-order or invalid provider status transitions.
    --
    -- Allowed transitions:
    -- pending   -> capture / settlement / deny / cancel / expire / failure
    -- authorize -> capture / deny / cancel / expire
    -- capture   -> settlement / cancel
    -- settlement -> deny (rare provider reversal)
    --
    -- Repeated transaction_status values with a changed fraud_status
    -- are allowed through so a challenge can be resolved.
    IF v_current_transaction_status <> ''
       AND v_current_transaction_status <> v_transaction_status THEN

        CASE v_current_transaction_status
            WHEN 'pending' THEN
                IF v_transaction_status NOT IN (
                    'capture',
                    'settlement',
                    'deny',
                    'cancel',
                    'expire',
                    'failure'
                ) THEN
                    v_stale := TRUE;
                END IF;

            WHEN 'authorize' THEN
                IF v_transaction_status NOT IN (
                    'capture',
                    'deny',
                    'cancel',
                    'expire'
                ) THEN
                    v_stale := TRUE;
                END IF;

            WHEN 'capture' THEN
                IF v_transaction_status NOT IN (
                    'settlement',
                    'cancel'
                ) THEN
                    v_stale := TRUE;
                END IF;

            WHEN 'settlement' THEN
                -- Midtrans documents a rare settlement -> deny reversal
                -- for certain payment methods. This must be processed.
                IF v_transaction_status <> 'deny' THEN
                    v_stale := TRUE;
                END IF;

            WHEN 'deny', 'cancel', 'expire', 'failure' THEN
                -- These provider transaction states are terminal.
                v_stale := TRUE;

            ELSE
                v_stale := TRUE;
        END CASE;
    END IF;

    -- Never downgrade an already-paid invoice because of an older or
    -- inconsistent notification.
    --
    -- The two documented exceptions are:
    -- 1. capture -> cancel
    -- 2. settlement -> deny (provider reversal)
    IF v_invoice.payment_status = 'paid'
       AND v_next_payment_status <> 'paid'
       AND NOT (
           v_current_transaction_status = 'capture'
           AND v_transaction_status = 'cancel'
       )
       AND NOT (
           v_current_transaction_status = 'settlement'
           AND v_transaction_status = 'deny'
       ) THEN
        v_stale := TRUE;
    END IF;

    IF v_stale THEN
        RETURN jsonb_build_object(
            'processed', FALSE,
            'duplicate', FALSE,
            'stale', TRUE,
            'invoiceId', v_invoice.id,
            'submissionId', v_invoice.submission_id,
            'paymentStatus', v_invoice.payment_status,
            'providerTransactionStatus',
                v_invoice.provider_transaction_status
        );
    END IF;

    -- Persist the verified provider state atomically.
    UPDATE public.payment_invoices AS invoice
    SET
        transaction_id = COALESCE(
            invoice.transaction_id,
            v_transaction_id
        ),

        provider_transaction_status = v_transaction_status,

        provider_fraud_status = COALESCE(
            v_fraud_status,
            invoice.provider_fraud_status
        ),

        provider_event_at = COALESCE(
            p_provider_event_at,
            pg_catalog.clock_timestamp()
        ),

        payment_status = v_next_payment_status,

        -- Preserve the first successful payment timestamp.
        paid_at = CASE
            WHEN v_next_payment_status = 'paid'
                THEN COALESCE(
                    invoice.paid_at,
                    p_paid_at,
                    pg_catalog.clock_timestamp()
                )
            ELSE invoice.paid_at
        END,

        -- Preserve expiry history if a later verified payment arrives.
        -- Late-payment handling belongs to the promotion lifecycle checkpoint.
        expired_at = CASE
            WHEN v_next_payment_status = 'expired'
                THEN COALESCE(
                    invoice.expired_at,
                    pg_catalog.clock_timestamp()
                )
            ELSE invoice.expired_at
        END

    WHERE invoice.id = v_invoice.id
    RETURNING invoice.* INTO v_invoice;

    RETURN jsonb_build_object(
        'processed', TRUE,
        'duplicate', FALSE,
        'stale', FALSE,
        'invoiceId', v_invoice.id,
        'submissionId', v_invoice.submission_id,
        'paymentStatus', v_invoice.payment_status,
        'providerTransactionStatus',
            v_invoice.provider_transaction_status
    );
END;
$function$;

-- ============================================================================
-- 3. Restrict the RPC to the trusted backend service role.
-- ============================================================================

REVOKE ALL ON FUNCTION public.process_midtrans_payment_notification(
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    NUMERIC,
    TEXT,
    TIMESTAMPTZ,
    TIMESTAMPTZ
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.process_midtrans_payment_notification(
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    NUMERIC,
    TEXT,
    TIMESTAMPTZ,
    TIMESTAMPTZ
) TO service_role;
