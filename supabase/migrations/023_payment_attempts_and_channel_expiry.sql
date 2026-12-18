-- ============================================================================
-- 023. PAYMENT ATTEMPTS WITH A SEVEN-DAY INVOICE WINDOW
-- ============================================================================
-- One application invoice may have multiple Midtrans Snap attempts.
-- The invoice deadline remains issued_at + 168 hours. Each payment attempt
-- keeps its own Midtrans order_id and provider state so an expired QRIS attempt
-- can be replaced without issuing a second application invoice.
-- ============================================================================

ALTER TABLE public.payment_invoices
    ADD COLUMN IF NOT EXISTS current_attempt_number INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS current_attempt_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (current_attempt_status IN (
            'creating',
            'pending',
            'paid',
            'expired',
            'failed',
            'cancelled',
            'requires_reconciliation'
        ));

CREATE TABLE IF NOT EXISTS public.payment_invoice_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_id UUID NOT NULL
        REFERENCES public.payment_invoices(id) ON DELETE RESTRICT,
    provider TEXT NOT NULL CHECK (length(btrim(provider)) > 0),
    attempt_number INTEGER NOT NULL CHECK (attempt_number >= 1),
    provider_invoice_id TEXT,
    external_reference TEXT NOT NULL UNIQUE,
    payment_url TEXT,
    attempt_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (attempt_status IN (
            'creating',
            'pending',
            'paid',
            'expired',
            'failed',
            'cancelled',
            'requires_reconciliation'
        )),
    transaction_id TEXT,
    provider_transaction_status TEXT,
    provider_fraud_status TEXT,
    provider_event_at TIMESTAMPTZ,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expired_at TIMESTAMPTZ,
    provider_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT payment_invoice_attempts_number_unique
        UNIQUE (invoice_id, attempt_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_invoice_attempt_provider_token
    ON public.payment_invoice_attempts (provider, provider_invoice_id)
    WHERE provider_invoice_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_invoice_attempt_transaction
    ON public.payment_invoice_attempts (provider, transaction_id)
    WHERE transaction_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_invoice_attempts_invoice_latest
    ON public.payment_invoice_attempts (invoice_id, attempt_number DESC);

CREATE INDEX IF NOT EXISTS idx_payment_invoice_attempts_status
    ON public.payment_invoice_attempts (attempt_status, updated_at DESC);

ALTER TABLE public.payment_invoice_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.payment_invoice_attempts
    FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.payment_invoice_attempts TO service_role;

COMMENT ON TABLE public.payment_invoice_attempts IS
    'One row per Midtrans Snap Order ID. Multiple attempts belong to one seven-day application invoice.';
COMMENT ON COLUMN public.payment_invoices.current_attempt_status IS
    'Status of the latest Midtrans attempt. A terminal attempt does not expire the application invoice before due_at.';
COMMENT ON COLUMN public.payment_invoices.current_attempt_number IS
    'Attempt number currently shown to the applicant.';

-- Existing invoices become attempt #1. This also preserves the existing
-- provider order IDs so their in-flight webhooks remain verifiable.
INSERT INTO public.payment_invoice_attempts (
    invoice_id,
    provider,
    attempt_number,
    provider_invoice_id,
    external_reference,
    payment_url,
    attempt_status,
    transaction_id,
    provider_transaction_status,
    provider_fraud_status,
    provider_event_at,
    issued_at,
    expired_at,
    provider_payload,
    created_at,
    updated_at
)
SELECT
    invoice.id,
    invoice.provider,
    1,
    invoice.provider_invoice_id,
    invoice.external_reference,
    invoice.payment_url,
    CASE invoice.payment_status
        WHEN 'paid' THEN 'paid'
        WHEN 'expired' THEN 'expired'
        WHEN 'failed' THEN 'failed'
        WHEN 'cancelled' THEN 'cancelled'
        ELSE 'pending'
    END,
    invoice.transaction_id,
    invoice.provider_transaction_status,
    invoice.provider_fraud_status,
    invoice.provider_event_at,
    invoice.issued_at,
    invoice.expired_at,
    invoice.provider_payload,
    invoice.created_at,
    invoice.updated_at
FROM public.payment_invoices AS invoice
WHERE invoice.provider = 'midtrans'
ON CONFLICT (external_reference) DO NOTHING;

UPDATE public.payment_invoices AS invoice
SET
    current_attempt_number = 1,
    current_attempt_status = CASE invoice.payment_status
        WHEN 'paid' THEN 'paid'
        WHEN 'expired' THEN 'expired'
        WHEN 'failed' THEN 'failed'
        WHEN 'cancelled' THEN 'cancelled'
        ELSE 'pending'
    END
WHERE invoice.provider = 'midtrans';

-- Every new invoice automatically receives its first attempt.
CREATE OR REPLACE FUNCTION public.create_initial_payment_invoice_attempt()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF NEW.provider = 'midtrans' THEN
        INSERT INTO public.payment_invoice_attempts (
            invoice_id,
            provider,
            attempt_number,
            provider_invoice_id,
            external_reference,
            payment_url,
            attempt_status,
            transaction_id,
            provider_transaction_status,
            provider_fraud_status,
            provider_event_at,
            issued_at,
            expired_at,
            provider_payload
        )
        VALUES (
            NEW.id,
            NEW.provider,
            1,
            NEW.provider_invoice_id,
            NEW.external_reference,
            NEW.payment_url,
            CASE NEW.payment_status
                WHEN 'paid' THEN 'paid'
                WHEN 'expired' THEN 'expired'
                WHEN 'failed' THEN 'failed'
                WHEN 'cancelled' THEN 'cancelled'
                ELSE 'pending'
            END,
            NEW.transaction_id,
            NEW.provider_transaction_status,
            NEW.provider_fraud_status,
            NEW.provider_event_at,
            NEW.issued_at,
            NEW.expired_at,
            NEW.provider_payload
        )
        ON CONFLICT (external_reference) DO NOTHING;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_create_initial_payment_invoice_attempt
    ON public.payment_invoices;
CREATE TRIGGER trg_create_initial_payment_invoice_attempt
AFTER INSERT ON public.payment_invoices
FOR EACH ROW
EXECUTE FUNCTION public.create_initial_payment_invoice_attempt();

REVOKE ALL ON FUNCTION public.create_initial_payment_invoice_attempt()
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_initial_payment_invoice_attempt()
    TO service_role;

-- Reserve a unique provider order ID before calling Midtrans. The invoice row
-- lock prevents two requests from creating parallel attempts.
CREATE OR REPLACE FUNCTION public.begin_umkm_promotion_payment_attempt(
    p_invoice_id UUID,
    p_external_reference TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_invoice public.payment_invoices%ROWTYPE;
    v_latest public.payment_invoice_attempts%ROWTYPE;
    v_attempt public.payment_invoice_attempts%ROWTYPE;
    v_attempt_number INTEGER;
    v_external_reference TEXT;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required to begin payment attempts'
            USING ERRCODE = '42501';
    END IF;

    v_external_reference := NULLIF(pg_catalog.btrim(COALESCE(p_external_reference, '')), '');
    IF p_invoice_id IS NULL
       OR v_external_reference IS NULL
       OR pg_catalog.length(v_external_reference) > 50
       OR v_external_reference !~ '^[A-Za-z0-9._~-]+$' THEN
        RAISE EXCEPTION 'Payment attempt identity is invalid'
            USING ERRCODE = '22023';
    END IF;

    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.id = p_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment invoice does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_invoice.provider <> 'midtrans'
       OR v_invoice.payment_status <> 'pending'
       OR v_invoice.due_at <= pg_catalog.clock_timestamp() THEN
        RAISE EXCEPTION 'Invoice is not eligible for another payment attempt'
            USING ERRCODE = '55000';
    END IF;

    SELECT attempt.*
    INTO v_latest
    FROM public.payment_invoice_attempts AS attempt
    WHERE attempt.invoice_id = v_invoice.id
    ORDER BY attempt.attempt_number DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND
       OR v_latest.attempt_status NOT IN ('expired', 'failed', 'cancelled') THEN
        RAISE EXCEPTION 'Previous payment attempt is not confirmed as terminal'
            USING ERRCODE = '55000';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.payment_invoice_attempts AS attempt
        WHERE attempt.external_reference = v_external_reference
    ) THEN
        RAISE EXCEPTION 'Payment attempt order ID has already been used'
            USING ERRCODE = '23505';
    END IF;

    v_attempt_number := v_latest.attempt_number + 1;

    INSERT INTO public.payment_invoice_attempts (
        invoice_id,
        provider,
        attempt_number,
        external_reference,
        attempt_status
    )
    VALUES (
        v_invoice.id,
        v_invoice.provider,
        v_attempt_number,
        v_external_reference,
        'creating'
    )
    RETURNING * INTO v_attempt;

    UPDATE public.payment_invoices AS invoice
    SET
        external_reference = v_external_reference,
        provider_invoice_id = NULL,
        payment_url = NULL,
        transaction_id = NULL,
        provider_transaction_status = NULL,
        provider_fraud_status = NULL,
        provider_event_at = NULL,
        provider_last_checked_at = NULL,
        current_attempt_number = v_attempt_number,
        current_attempt_status = 'creating',
        updated_at = pg_catalog.clock_timestamp()
    WHERE invoice.id = v_invoice.id;

    RETURN pg_catalog.jsonb_build_object(
        'attemptId', v_attempt.id,
        'invoiceId', v_invoice.id,
        'submissionId', v_invoice.submission_id,
        'attemptNumber', v_attempt_number,
        'externalReference', v_external_reference,
        'amount', v_invoice.amount,
        'currency', v_invoice.currency,
        'dueAt', v_invoice.due_at
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.complete_umkm_promotion_payment_attempt(
    p_attempt_id UUID,
    p_provider_invoice_id TEXT,
    p_payment_url TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_invoice_id UUID;
    v_attempt public.payment_invoice_attempts%ROWTYPE;
    v_invoice public.payment_invoices%ROWTYPE;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required to complete payment attempts'
            USING ERRCODE = '42501';
    END IF;

    IF p_attempt_id IS NULL
       OR NULLIF(pg_catalog.btrim(COALESCE(p_provider_invoice_id, '')), '') IS NULL
       OR NULLIF(pg_catalog.btrim(COALESCE(p_payment_url, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Payment attempt checkout data is invalid'
            USING ERRCODE = '22023';
    END IF;

    -- Lock order is always invoice first, then attempt, matching the webhook
    -- and reservation RPC to avoid deadlocks during concurrent status updates.
    SELECT attempt.invoice_id
    INTO v_invoice_id
    FROM public.payment_invoice_attempts AS attempt
    WHERE attempt.id = p_attempt_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment attempt does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.id = v_invoice_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_invoice.payment_status <> 'pending'
       OR v_invoice.due_at <= pg_catalog.clock_timestamp() THEN
        RAISE EXCEPTION 'Invoice is no longer payable'
            USING ERRCODE = '55000';
    END IF;

    SELECT attempt.*
    INTO v_attempt
    FROM public.payment_invoice_attempts AS attempt
    WHERE attempt.id = p_attempt_id
      AND attempt.invoice_id = v_invoice_id
    FOR UPDATE;

    IF NOT FOUND OR v_attempt.attempt_status <> 'creating' THEN
        RAISE EXCEPTION 'Payment attempt is not awaiting checkout completion'
            USING ERRCODE = '55000';
    END IF;

    UPDATE public.payment_invoice_attempts AS attempt
    SET
        provider_invoice_id = pg_catalog.btrim(p_provider_invoice_id),
        payment_url = pg_catalog.btrim(p_payment_url),
        attempt_status = 'pending',
        updated_at = pg_catalog.clock_timestamp()
    WHERE attempt.id = v_attempt.id
    RETURNING * INTO v_attempt;

    UPDATE public.payment_invoices AS invoice
    SET
        provider_invoice_id = v_attempt.provider_invoice_id,
        payment_url = v_attempt.payment_url,
        current_attempt_status = 'pending',
        updated_at = pg_catalog.clock_timestamp()
    WHERE invoice.id = v_attempt.invoice_id
      AND invoice.external_reference = v_attempt.external_reference
      AND invoice.payment_status = 'pending'
    RETURNING invoice.* INTO v_invoice;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invoice changed while completing payment attempt'
            USING ERRCODE = '55000';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'attemptId', v_attempt.id,
        'invoiceId', v_invoice.id,
        'submissionId', v_invoice.submission_id,
        'attemptNumber', v_attempt.attempt_number,
        'paymentUrl', v_attempt.payment_url,
        'paymentStatus', v_invoice.payment_status,
        'attemptStatus', v_attempt.attempt_status,
        'dueAt', v_invoice.due_at
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.fail_umkm_promotion_payment_attempt(
    p_attempt_id UUID,
    p_attempt_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_invoice_id UUID;
    v_attempt public.payment_invoice_attempts%ROWTYPE;
    v_invoice public.payment_invoices%ROWTYPE;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required to fail payment attempts'
            USING ERRCODE = '42501';
    END IF;

    IF p_attempt_id IS NULL
       OR p_attempt_status NOT IN ('failed', 'requires_reconciliation') THEN
        RAISE EXCEPTION 'Payment attempt failure state is invalid'
            USING ERRCODE = '22023';
    END IF;

    -- Match the invoice -> attempt lock order used by every other writer.
    SELECT attempt.invoice_id
    INTO v_invoice_id
    FROM public.payment_invoice_attempts AS attempt
    WHERE attempt.id = p_attempt_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment attempt does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.id = v_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment invoice for attempt does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT attempt.*
    INTO v_attempt
    FROM public.payment_invoice_attempts AS attempt
    WHERE attempt.id = p_attempt_id
      AND attempt.invoice_id = v_invoice_id
    FOR UPDATE;

    IF NOT FOUND OR v_attempt.attempt_status <> 'creating' THEN
        RAISE EXCEPTION 'Payment attempt cannot be marked failed'
            USING ERRCODE = '55000';
    END IF;

    UPDATE public.payment_invoice_attempts AS attempt
    SET
        attempt_status = p_attempt_status,
        updated_at = pg_catalog.clock_timestamp()
    WHERE attempt.id = p_attempt_id
    RETURNING * INTO v_attempt;

    UPDATE public.payment_invoices AS invoice
    SET
        current_attempt_status = p_attempt_status,
        payment_url = NULL,
        updated_at = pg_catalog.clock_timestamp()
    WHERE invoice.id = v_attempt.invoice_id
      AND invoice.external_reference = v_attempt.external_reference
      AND invoice.payment_status = 'pending';

    RETURN pg_catalog.jsonb_build_object(
        'attemptId', v_attempt.id,
        'attemptStatus', v_attempt.attempt_status,
        'invoiceId', v_attempt.invoice_id
    );
END;
$function$;

-- Route every webhook to the exact attempt. Only a successful attempt changes
-- the application invoice to paid; an expired QRIS attempt leaves the invoice
-- pending until the invoice's independent seven-day due_at is reached.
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
    v_invoice_id UUID;
    v_attempt public.payment_invoice_attempts%ROWTYPE;
    v_invoice public.payment_invoices%ROWTYPE;
    v_order_id TEXT;
    v_transaction_id TEXT;
    v_transaction_status TEXT;
    v_fraud_status TEXT;
    v_currency TEXT;
    v_next_attempt_status TEXT;
    v_current_transaction_status TEXT;
    v_current_fraud_status TEXT;
    v_duplicate BOOLEAN := FALSE;
    v_stale BOOLEAN := FALSE;
    v_duplicate_payment BOOLEAN := FALSE;
    v_event_at TIMESTAMPTZ;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'Service role required to process payment notifications'
            USING ERRCODE = '42501';
    END IF;

    v_order_id := NULLIF(pg_catalog.btrim(COALESCE(p_order_id, '')), '');
    v_transaction_id := NULLIF(pg_catalog.btrim(COALESCE(p_transaction_id, '')), '');
    v_transaction_status := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_transaction_status, '')));
    v_fraud_status := NULLIF(pg_catalog.lower(pg_catalog.btrim(COALESCE(p_fraud_status, ''))), '');
    v_currency := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_currency, '')));
    v_event_at := COALESCE(p_provider_event_at, pg_catalog.clock_timestamp());

    IF v_order_id IS NULL
       OR v_transaction_id IS NULL
       OR v_transaction_status = ''
       OR p_gross_amount IS NULL
       OR p_gross_amount <= 0
       OR v_currency = '' THEN
        RAISE EXCEPTION 'Required payment notification fields are missing or invalid'
            USING ERRCODE = '22023';
    END IF;

    IF v_transaction_status NOT IN (
        'pending', 'authorize', 'capture', 'settlement',
        'deny', 'cancel', 'expire', 'failure'
    ) THEN
        RAISE EXCEPTION 'Unsupported Midtrans transaction status'
            USING ERRCODE = '22023';
    END IF;

    IF v_fraud_status IS NOT NULL
       AND v_fraud_status NOT IN ('accept', 'challenge', 'deny') THEN
        RAISE EXCEPTION 'Unsupported Midtrans fraud status'
            USING ERRCODE = '22023';
    END IF;

    -- Discover the parent invoice without locking, then lock invoice before
    -- attempt. This is the same lock order used by retry/complete/fail RPCs.
    SELECT attempt.invoice_id
    INTO v_invoice_id
    FROM public.payment_invoice_attempts AS attempt
    WHERE attempt.external_reference = v_order_id
      AND attempt.provider = 'midtrans';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Midtrans order does not match an existing payment attempt'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.id = v_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment invoice for attempt does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT attempt.*
    INTO v_attempt
    FROM public.payment_invoice_attempts AS attempt
    WHERE attempt.external_reference = v_order_id
      AND attempt.provider = 'midtrans'
      AND attempt.invoice_id = v_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Midtrans payment attempt changed while locking its invoice'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_invoice.amount <> p_gross_amount THEN
        RAISE EXCEPTION 'Midtrans gross amount does not match the invoice'
            USING ERRCODE = '22023';
    END IF;

    IF v_invoice.currency <> v_currency THEN
        RAISE EXCEPTION 'Midtrans currency does not match the invoice'
            USING ERRCODE = '22023';
    END IF;

    IF v_attempt.transaction_id IS NOT NULL
       AND v_attempt.transaction_id <> v_transaction_id THEN
        RAISE EXCEPTION 'Midtrans transaction ID does not match the payment attempt'
            USING ERRCODE = '23505';
    END IF;

    v_current_transaction_status := pg_catalog.lower(COALESCE(v_attempt.provider_transaction_status, ''));
    v_current_fraud_status := pg_catalog.lower(COALESCE(v_attempt.provider_fraud_status, ''));

    v_next_attempt_status := CASE
        WHEN v_transaction_status IN ('capture', 'settlement') AND v_fraud_status = 'deny' THEN 'failed'
        WHEN v_transaction_status IN ('capture', 'settlement') AND v_fraud_status = 'challenge' THEN 'pending'
        WHEN v_transaction_status IN ('capture', 'settlement') THEN 'paid'
        WHEN v_transaction_status IN ('pending', 'authorize') THEN 'pending'
        WHEN v_transaction_status IN ('deny', 'failure') THEN 'failed'
        WHEN v_transaction_status = 'cancel' THEN 'cancelled'
        WHEN v_transaction_status = 'expire' THEN 'expired'
        ELSE NULL
    END;

    IF v_next_attempt_status IS NULL THEN
        RAISE EXCEPTION 'Could not map Midtrans transaction status'
            USING ERRCODE = '22023';
    END IF;

    IF v_current_transaction_status = v_transaction_status
       AND (v_fraud_status IS NULL OR v_current_fraud_status = v_fraud_status) THEN
        v_duplicate := TRUE;
    END IF;

    IF v_duplicate THEN
        RETURN pg_catalog.jsonb_build_object(
            'processed', FALSE,
            'duplicate', TRUE,
            'stale', FALSE,
            'duplicatePayment', FALSE,
            'invoiceId', v_invoice.id,
            'submissionId', v_invoice.submission_id,
            'paymentStatus', v_invoice.payment_status,
            'providerTransactionStatus', v_attempt.provider_transaction_status,
            'attemptStatus', v_attempt.attempt_status
        );
    END IF;

    IF v_current_transaction_status <> ''
       AND v_current_transaction_status <> v_transaction_status THEN
        CASE v_current_transaction_status
            WHEN 'pending' THEN
                IF v_transaction_status NOT IN ('capture', 'settlement', 'deny', 'cancel', 'expire', 'failure') THEN
                    v_stale := TRUE;
                END IF;
            WHEN 'authorize' THEN
                IF v_transaction_status NOT IN ('capture', 'deny', 'cancel', 'expire') THEN
                    v_stale := TRUE;
                END IF;
            WHEN 'capture' THEN
                IF v_transaction_status NOT IN ('settlement', 'cancel') THEN
                    v_stale := TRUE;
                END IF;
            WHEN 'settlement' THEN
                IF v_transaction_status <> 'deny' THEN
                    v_stale := TRUE;
                END IF;
            WHEN 'deny', 'cancel', 'expire', 'failure' THEN
                v_stale := TRUE;
            ELSE
                v_stale := TRUE;
        END CASE;
    END IF;

    IF v_stale THEN
        RETURN pg_catalog.jsonb_build_object(
            'processed', FALSE,
            'duplicate', FALSE,
            'stale', TRUE,
            'duplicatePayment', FALSE,
            'invoiceId', v_invoice.id,
            'submissionId', v_invoice.submission_id,
            'paymentStatus', v_invoice.payment_status,
            'providerTransactionStatus', v_attempt.provider_transaction_status,
            'attemptStatus', v_attempt.attempt_status
        );
    END IF;

    UPDATE public.payment_invoice_attempts AS attempt
    SET
        transaction_id = COALESCE(attempt.transaction_id, v_transaction_id),
        provider_transaction_status = v_transaction_status,
        provider_fraud_status = COALESCE(v_fraud_status, attempt.provider_fraud_status),
        provider_event_at = v_event_at,
        attempt_status = v_next_attempt_status,
        expired_at = CASE
            WHEN v_next_attempt_status = 'expired'
                THEN COALESCE(attempt.expired_at, v_event_at)
            ELSE attempt.expired_at
        END,
        updated_at = pg_catalog.clock_timestamp()
    WHERE attempt.id = v_attempt.id
    RETURNING attempt.* INTO v_attempt;

    -- A paid attempt owns the application invoice. If another attempt has
    -- already paid the invoice, record this provider attempt but do not replace
    -- the first successful payment identity.
    IF v_next_attempt_status = 'paid' THEN
        IF v_invoice.payment_status <> 'paid' THEN
            UPDATE public.payment_invoices AS invoice
            SET
                provider_invoice_id = v_attempt.provider_invoice_id,
                external_reference = v_attempt.external_reference,
                payment_url = v_attempt.payment_url,
                transaction_id = v_transaction_id,
                provider_transaction_status = v_transaction_status,
                provider_fraud_status = COALESCE(v_fraud_status, invoice.provider_fraud_status),
                provider_event_at = v_event_at,
                payment_status = 'paid',
                current_attempt_number = v_attempt.attempt_number,
                current_attempt_status = 'paid',
                paid_at = COALESCE(invoice.paid_at, p_paid_at, pg_catalog.clock_timestamp()),
                updated_at = pg_catalog.clock_timestamp()
            WHERE invoice.id = v_invoice.id
            RETURNING invoice.* INTO v_invoice;
        ELSE
            v_duplicate_payment := v_invoice.external_reference <> v_attempt.external_reference;
            IF NOT v_duplicate_payment THEN
                UPDATE public.payment_invoices AS invoice
                SET
                    provider_transaction_status = v_transaction_status,
                    provider_fraud_status = COALESCE(v_fraud_status, invoice.provider_fraud_status),
                    provider_event_at = v_event_at,
                    current_attempt_status = 'paid',
                    updated_at = pg_catalog.clock_timestamp()
                WHERE invoice.id = v_invoice.id
                RETURNING invoice.* INTO v_invoice;
            END IF;
        END IF;
    ELSIF v_invoice.external_reference = v_attempt.external_reference
       AND v_invoice.payment_status = 'pending' THEN
        UPDATE public.payment_invoices AS invoice
        SET
            transaction_id = COALESCE(invoice.transaction_id, v_transaction_id),
            provider_transaction_status = v_transaction_status,
            provider_fraud_status = COALESCE(v_fraud_status, invoice.provider_fraud_status),
            provider_event_at = v_event_at,
            current_attempt_status = v_next_attempt_status,
            payment_url = CASE
                WHEN v_next_attempt_status IN ('expired', 'failed', 'cancelled') THEN NULL
                ELSE invoice.payment_url
            END,
            updated_at = pg_catalog.clock_timestamp()
        WHERE invoice.id = v_invoice.id
        RETURNING invoice.* INTO v_invoice;
    ELSIF v_invoice.external_reference = v_attempt.external_reference
       AND v_invoice.payment_status = 'paid'
       AND v_current_transaction_status IN ('capture', 'settlement')
       AND v_transaction_status IN ('cancel', 'deny') THEN
        UPDATE public.payment_invoices AS invoice
        SET
            provider_transaction_status = v_transaction_status,
            provider_fraud_status = COALESCE(v_fraud_status, invoice.provider_fraud_status),
            provider_event_at = v_event_at,
            payment_status = v_next_attempt_status,
            current_attempt_status = v_next_attempt_status,
            updated_at = pg_catalog.clock_timestamp()
        WHERE invoice.id = v_invoice.id
        RETURNING invoice.* INTO v_invoice;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'processed', TRUE,
        'duplicate', FALSE,
        'stale', FALSE,
        'duplicatePayment', v_duplicate_payment,
        'invoiceId', v_invoice.id,
        'submissionId', v_invoice.submission_id,
        'paymentStatus', v_invoice.payment_status,
        'providerTransactionStatus', v_attempt.provider_transaction_status,
        'attemptStatus', v_attempt.attempt_status
    );
END;
$function$;

-- The notification RPC keeps the same signature, so the existing webhook and
-- status-sync service continues to use its established API contract.
REVOKE ALL ON FUNCTION public.begin_umkm_promotion_payment_attempt(UUID, TEXT)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_umkm_promotion_payment_attempt(UUID, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fail_umkm_promotion_payment_attempt(UUID, TEXT)
    FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.process_midtrans_payment_notification(
    TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ, TIMESTAMPTZ
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.begin_umkm_promotion_payment_attempt(UUID, TEXT)
    TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_umkm_promotion_payment_attempt(UUID, TEXT, TEXT)
    TO service_role;
GRANT EXECUTE ON FUNCTION public.fail_umkm_promotion_payment_attempt(UUID, TEXT)
    TO service_role;
GRANT EXECUTE ON FUNCTION public.process_midtrans_payment_notification(
    TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, TIMESTAMPTZ, TIMESTAMPTZ
) TO service_role;

GRANT SELECT (
    current_attempt_number,
    current_attempt_status
) ON public.payment_invoices TO authenticated;
