-- ============================================================================
-- 014. LATE PROMOTION PAYMENT ACTIONS
-- ============================================================================
-- Tracks Cancel/Refund actions for promotion payments completed after the
-- promotion start time. Provider calls are made only by the trusted backend.
-- A short lease prevents concurrent workers from issuing duplicate requests.
-- Recovery reuses the original refund_key and never creates a second refund.
-- ============================================================================

-- 1. Provider payment method and late-payment action metadata.

ALTER TABLE public.payment_invoices
    ADD COLUMN IF NOT EXISTS payment_type TEXT,
    ADD COLUMN IF NOT EXISTS late_payment_action TEXT,
    ADD COLUMN IF NOT EXISTS late_payment_action_status TEXT
        NOT NULL DEFAULT 'not_required',
    ADD COLUMN IF NOT EXISTS late_payment_action_reference TEXT,
    ADD COLUMN IF NOT EXISTS late_payment_action_requested_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS late_payment_action_completed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS late_payment_action_failure_reason TEXT,
    ADD COLUMN IF NOT EXISTS late_payment_action_first_attempted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS late_payment_action_attempt_count INTEGER
        NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS late_payment_action_lease_token UUID,
    ADD COLUMN IF NOT EXISTS late_payment_action_lease_expires_at TIMESTAMPTZ;

ALTER TABLE public.payment_invoices
    DROP CONSTRAINT IF EXISTS payment_invoices_late_action_type_check,
    DROP CONSTRAINT IF EXISTS payment_invoices_late_action_status_check,
    DROP CONSTRAINT IF EXISTS payment_invoices_late_action_consistency_check,
    DROP CONSTRAINT IF EXISTS payment_invoices_late_refund_reference_check,
    DROP CONSTRAINT IF EXISTS payment_invoices_late_action_attempt_count_check,
    DROP CONSTRAINT IF EXISTS payment_invoices_late_action_lease_pair_check;

ALTER TABLE public.payment_invoices
    ADD CONSTRAINT payment_invoices_late_action_type_check
    CHECK (
        late_payment_action IS NULL
        OR late_payment_action IN ('cancel', 'refund', 'manual_refund')
    ),
    ADD CONSTRAINT payment_invoices_late_action_status_check
    CHECK (
        late_payment_action_status IN (
            'not_required',
            'pending',
            'processing',
            'submitted',
            'unknown',
            'succeeded',
            'failed',
            'manual_required'
        )
    ),
    ADD CONSTRAINT payment_invoices_late_action_consistency_check
    CHECK (
        (
            late_payment_action_status = 'not_required'
            AND late_payment_action IS NULL
        )
        OR
        (
            late_payment_action_status <> 'not_required'
            AND late_payment_action IS NOT NULL
        )
    ),
    ADD CONSTRAINT payment_invoices_late_refund_reference_check
    CHECK (
        late_payment_action <> 'refund'
        OR refund_reference IS NOT NULL
    ),
    ADD CONSTRAINT payment_invoices_late_action_attempt_count_check
    CHECK (late_payment_action_attempt_count >= 0),
    ADD CONSTRAINT payment_invoices_late_action_lease_pair_check
    CHECK (
        (late_payment_action_lease_token IS NULL)
        = (late_payment_action_lease_expires_at IS NULL)
    );

DROP INDEX IF EXISTS public.idx_payment_invoices_late_action_pending;

CREATE INDEX idx_payment_invoices_late_action_pending
    ON public.payment_invoices (
        late_payment_action_status,
        late_payment_action_lease_expires_at,
        late_payment_action_requested_at
    )
    WHERE late_payment_action_status IN (
        'pending',
        'processing',
        'submitted',
        'unknown'
    );

COMMENT ON COLUMN public.payment_invoices.payment_type IS
    'Verified Midtrans payment_type obtained from Get Status API.';

COMMENT ON COLUMN public.payment_invoices.late_payment_action IS
    'Action selected for payment completed after the promotion start time.';

COMMENT ON COLUMN public.payment_invoices.late_payment_action_status IS
    'Lifecycle status: not_required, pending, processing, submitted, unknown, succeeded, failed, or manual_required.';

COMMENT ON COLUMN public.payment_invoices.late_payment_action_reference IS
    'Stable internal action reference. Refund actions reuse refund_reference as the provider refund_key.';

COMMENT ON COLUMN public.payment_invoices.late_payment_action_failure_reason IS
    'Sanitized reason for a failed or manually handled late payment action.';

COMMENT ON COLUMN public.payment_invoices.late_payment_action_first_attempted_at IS
    'Timestamp of the first worker claim; used as the conservative start of the Midtrans refund_key retry window.';

COMMENT ON COLUMN public.payment_invoices.late_payment_action_attempt_count IS
    'Number of initial and recovery worker claims for this late payment action.';

COMMENT ON COLUMN public.payment_invoices.late_payment_action_lease_token IS
    'Fencing token for the worker currently holding the provider-action lease.';

COMMENT ON COLUMN public.payment_invoices.late_payment_action_lease_expires_at IS
    'Expiration of the provider-action lease. Expired processing actions may be recovered.';

-- ============================================================================
-- 2. Prepare a late promotion payment action.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prepare_late_promotion_payment_action(
    p_order_id TEXT,
    p_transaction_id TEXT,
    p_payment_type TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_invoice public.payment_invoices%ROWTYPE;
    v_submission public.umkm_submissions%ROWTYPE;
    v_promotion_starts_at TIMESTAMPTZ;
    v_order_id TEXT;
    v_transaction_id TEXT;
    v_payment_type TEXT;
    v_action TEXT;
    v_action_status TEXT;
    v_action_reference TEXT;
    v_refund_key TEXT;
    v_reason TEXT;
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION
            'Service role required to prepare late payment actions'
            USING ERRCODE = '42501';
    END IF;

    v_order_id := NULLIF(pg_catalog.btrim(COALESCE(p_order_id, '')), '');
    v_transaction_id := NULLIF(
        pg_catalog.btrim(COALESCE(p_transaction_id, '')),
        ''
    );
    v_payment_type := pg_catalog.lower(
        pg_catalog.btrim(COALESCE(p_payment_type, ''))
    );

    IF v_order_id IS NULL
       OR v_transaction_id IS NULL
       OR v_payment_type = ''
       OR v_payment_type !~ '^[a-z0-9_]+$' THEN
        RAISE EXCEPTION
            'Late payment action identity is invalid'
            USING ERRCODE = '22023';
    END IF;

    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.external_reference = v_order_id
      AND invoice.provider = 'midtrans'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Midtrans invoice does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_invoice.transaction_id IS DISTINCT FROM v_transaction_id THEN
        RAISE EXCEPTION
            'Transaction ID does not match the invoice'
            USING ERRCODE = '23505';
    END IF;

    IF v_invoice.payment_status <> 'paid'
       OR v_invoice.paid_at IS NULL THEN
        RETURN pg_catalog.jsonb_build_object(
            'action', 'none',
            'actionStatus', 'not_required',
            'invoiceId', v_invoice.id,
            'submissionId', v_invoice.submission_id,
            'paymentStatus', v_invoice.payment_status
        );
    END IF;

    IF v_invoice.payment_type IS NOT NULL
       AND v_invoice.payment_type <> v_payment_type THEN
        RAISE EXCEPTION
            'Verified payment type does not match the invoice'
            USING ERRCODE = '23505';
    END IF;

    SELECT submission.*
    INTO v_submission
    FROM public.umkm_submissions AS submission
    WHERE submission.id = v_invoice.submission_id
      AND submission.submission_type = 'promotion'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Promotion submission does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    SELECT detail.starts_at
    INTO v_promotion_starts_at
    FROM public.promotion_submission_details AS detail
    WHERE detail.submission_id = v_invoice.submission_id
    FOR SHARE;

    IF NOT FOUND OR v_promotion_starts_at IS NULL THEN
        RAISE EXCEPTION
            'Promotion start time does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    UPDATE public.payment_invoices
    SET
        payment_type = v_payment_type,
        updated_at = v_now
    WHERE id = v_invoice.id;

    v_invoice.payment_type := v_payment_type;

    IF v_invoice.paid_at <= v_promotion_starts_at THEN
        RETURN pg_catalog.jsonb_build_object(
            'action', 'none',
            'actionStatus', 'not_required',
            'invoiceId', v_invoice.id,
            'submissionId', v_invoice.submission_id,
            'paymentStatus', v_invoice.payment_status,
            'paymentType', v_payment_type
        );
    END IF;

    IF v_invoice.late_payment_action_status <> 'not_required' THEN
        RETURN pg_catalog.jsonb_build_object(
            'action', v_invoice.late_payment_action,
            'actionStatus', v_invoice.late_payment_action_status,
            'invoiceId', v_invoice.id,
            'submissionId', v_invoice.submission_id,
            'transactionId', v_invoice.transaction_id,
            'paymentStatus', v_invoice.payment_status,
            'paymentType', v_invoice.payment_type,
            'refundKey', v_invoice.refund_reference,
            'actionReference', v_invoice.late_payment_action_reference,
            'failureReason', v_invoice.late_payment_action_failure_reason,
            'firstAttemptedAt', v_invoice.late_payment_action_first_attempted_at,
            'attemptCount', v_invoice.late_payment_action_attempt_count,
            'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at
        );
    END IF;

    IF v_submission.status NOT IN (
        'pending_payment',
        'expired',
        'cancelled'
    ) THEN
        RAISE EXCEPTION
            'Promotion submission cannot be cancelled by late payment processing'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.refund_status <> 'not_requested'
       OR v_invoice.refund_reference IS NOT NULL
       OR v_invoice.refund_requested_at IS NOT NULL
       OR v_invoice.refunded_at IS NOT NULL THEN
        v_action := 'manual_refund';
        v_reason := 'EXISTING_REFUND_REQUIRES_RECONCILIATION';
    ELSIF v_invoice.provider_transaction_status = 'capture'
          AND v_payment_type = 'credit_card' THEN
        v_action := 'cancel';
        v_reason := NULL;
    ELSIF v_invoice.provider_transaction_status = 'settlement'
          AND v_payment_type IN (
              'credit_card',
              'gopay',
              'shopeepay',
              'dana',
              'ovo',
              'qris',
              'kredivo',
              'akulaku'
          ) THEN
        v_action := 'refund';
        v_reason := NULL;
    ELSIF v_invoice.provider_transaction_status = 'settlement' THEN
        v_action := 'manual_refund';
        v_reason := 'MIDTRANS_REFUND_UNSUPPORTED_FOR_PAYMENT_TYPE';
    ELSE
        v_action := 'manual_refund';
        v_reason := 'MIDTRANS_TRANSACTION_STATUS_NOT_ELIGIBLE_FOR_AUTOMATIC_ACTION';
    END IF;

    IF v_action = 'manual_refund' THEN
        v_action_status := 'manual_required';
    ELSE
        v_action_status := 'pending';
    END IF;

    v_refund_key :=
        'BNB-LATE-REFUND-' ||
        pg_catalog.replace(v_invoice.id::TEXT, '-', '');

    IF v_action = 'refund' THEN
        v_action_reference := v_refund_key;
    ELSE
        v_action_reference :=
            'BNB-LATE-' ||
            pg_catalog.upper(v_action) ||
            '-' ||
            pg_catalog.replace(v_invoice.id::TEXT, '-', '');
    END IF;

    UPDATE public.umkm_submissions
    SET
        status = 'cancelled',
        cancelled_at = COALESCE(cancelled_at, v_now),
        cancel_reason = COALESCE(
            cancel_reason,
            'Payment completed after the promotion start time.'
        ),
        updated_at = v_now
    WHERE id = v_submission.id;

    UPDATE public.promotions
    SET
        cancelled_at = COALESCE(cancelled_at, v_now),
        updated_at = v_now
    WHERE submission_id = v_submission.id;

    UPDATE public.payment_invoices
    SET
        payment_type = v_payment_type,
        late_payment_action = v_action,
        late_payment_action_status = v_action_status,
        late_payment_action_reference = v_action_reference,
        late_payment_action_requested_at = v_now,
        late_payment_action_completed_at = NULL,
        late_payment_action_failure_reason = v_reason,
        late_payment_action_first_attempted_at = NULL,
        late_payment_action_attempt_count = 0,
        late_payment_action_lease_token = NULL,
        late_payment_action_lease_expires_at = NULL,
        refund_status = CASE
            WHEN v_action = 'refund' THEN 'pending'
            ELSE refund_status
        END,
        refund_reference = CASE
            WHEN v_action = 'refund' THEN v_refund_key
            ELSE refund_reference
        END,
        refund_requested_at = CASE
            WHEN v_action = 'refund' THEN v_now
            ELSE refund_requested_at
        END,
        refund_failure_reason = CASE
            WHEN v_action = 'refund' THEN NULL
            ELSE refund_failure_reason
        END,
        updated_at = v_now
    WHERE id = v_invoice.id
    RETURNING * INTO v_invoice;

    RETURN pg_catalog.jsonb_build_object(
        'action', v_invoice.late_payment_action,
        'actionStatus', v_invoice.late_payment_action_status,
        'invoiceId', v_invoice.id,
        'submissionId', v_invoice.submission_id,
        'transactionId', v_invoice.transaction_id,
        'paymentStatus', v_invoice.payment_status,
        'paymentType', v_invoice.payment_type,
        'refundKey', v_invoice.refund_reference,
        'actionReference', v_invoice.late_payment_action_reference,
        'failureReason', v_invoice.late_payment_action_failure_reason,
        'firstAttemptedAt', v_invoice.late_payment_action_first_attempted_at,
        'attemptCount', v_invoice.late_payment_action_attempt_count,
        'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at
    );
END;
$function$;

-- ============================================================================
-- 3. Atomically claim the first provider action.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.claim_late_promotion_payment_action(
    p_order_id TEXT,
    p_transaction_id TEXT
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
    v_token UUID;
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
    v_lease_expires_at TIMESTAMPTZ;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION
            'Service role required to claim late payment actions'
            USING ERRCODE = '42501';
    END IF;

    v_order_id := NULLIF(pg_catalog.btrim(COALESCE(p_order_id, '')), '');
    v_transaction_id := NULLIF(
        pg_catalog.btrim(COALESCE(p_transaction_id, '')),
        ''
    );

    IF v_order_id IS NULL OR v_transaction_id IS NULL THEN
        RAISE EXCEPTION
            'Late payment action identity is invalid'
            USING ERRCODE = '22023';
    END IF;

    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.external_reference = v_order_id
      AND invoice.provider = 'midtrans'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Midtrans invoice does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_invoice.transaction_id IS DISTINCT FROM v_transaction_id THEN
        RAISE EXCEPTION
            'Transaction ID does not match the invoice'
            USING ERRCODE = '23505';
    END IF;

    IF v_invoice.payment_status <> 'paid'
       OR v_invoice.paid_at IS NULL THEN
        RAISE EXCEPTION
            'Invoice payment is not confirmed as paid'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.late_payment_action IS DISTINCT FROM 'cancel'
       AND v_invoice.late_payment_action IS DISTINCT FROM 'refund' THEN
        RAISE EXCEPTION
            'Invoice has no claimable provider action'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.late_payment_action_reference IS NULL THEN
        RAISE EXCEPTION
            'Invoice has no provider action reference'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.late_payment_action = 'refund'
       AND (
           v_invoice.refund_status <> 'pending'
           OR v_invoice.refund_reference IS DISTINCT FROM
              v_invoice.late_payment_action_reference
       ) THEN
        RAISE EXCEPTION
            'Refund metadata is inconsistent'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.late_payment_action_status <> 'pending' THEN
        RETURN pg_catalog.jsonb_build_object(
            'claimed', FALSE,
            'duplicate', TRUE,
            'invoiceId', v_invoice.id,
            'action', v_invoice.late_payment_action,
            'actionStatus', v_invoice.late_payment_action_status,
            'transactionId', v_invoice.transaction_id,
            'actionReference', v_invoice.late_payment_action_reference,
            'refundKey', v_invoice.refund_reference,
            'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at
        );
    END IF;

    v_token := pg_catalog.gen_random_uuid();
    v_lease_expires_at := v_now + INTERVAL '60 seconds';

    UPDATE public.payment_invoices
    SET
        late_payment_action_status = 'processing',
        late_payment_action_first_attempted_at = COALESCE(
            late_payment_action_first_attempted_at,
            v_now
        ),
        late_payment_action_attempt_count =
            late_payment_action_attempt_count + 1,
        late_payment_action_lease_token = v_token,
        late_payment_action_lease_expires_at = v_lease_expires_at,
        updated_at = v_now
    WHERE id = v_invoice.id
    RETURNING * INTO v_invoice;

    RETURN pg_catalog.jsonb_build_object(
        'claimed', TRUE,
        'duplicate', FALSE,
        'recovery', FALSE,
        'invoiceId', v_invoice.id,
        'action', v_invoice.late_payment_action,
        'actionStatus', v_invoice.late_payment_action_status,
        'transactionId', v_invoice.transaction_id,
        'actionReference', v_invoice.late_payment_action_reference,
        'refundKey', v_invoice.refund_reference,
        'leaseToken', v_invoice.late_payment_action_lease_token,
        'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at,
        'firstAttemptedAt', v_invoice.late_payment_action_first_attempted_at,
        'attemptCount', v_invoice.late_payment_action_attempt_count
    );
END;
$function$;

-- ============================================================================
-- 4. Atomically claim a stale/previously submitted action for recovery.
-- ============================================================================
-- A processing action is recoverable only after its lease expires. Submitted
-- and unknown actions have no active lease after their result is recorded.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.claim_late_promotion_payment_recovery(
    p_order_id TEXT,
    p_transaction_id TEXT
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
    v_token UUID;
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
    v_lease_expires_at TIMESTAMPTZ;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION
            'Service role required to recover late payment actions'
            USING ERRCODE = '42501';
    END IF;

    v_order_id := NULLIF(pg_catalog.btrim(COALESCE(p_order_id, '')), '');
    v_transaction_id := NULLIF(
        pg_catalog.btrim(COALESCE(p_transaction_id, '')),
        ''
    );

    IF v_order_id IS NULL OR v_transaction_id IS NULL THEN
        RAISE EXCEPTION
            'Late payment recovery identity is invalid'
            USING ERRCODE = '22023';
    END IF;

    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.external_reference = v_order_id
      AND invoice.provider = 'midtrans'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Midtrans invoice does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_invoice.transaction_id IS DISTINCT FROM v_transaction_id THEN
        RAISE EXCEPTION
            'Transaction ID does not match the invoice'
            USING ERRCODE = '23505';
    END IF;

    IF v_invoice.payment_status <> 'paid'
       OR v_invoice.paid_at IS NULL THEN
        RAISE EXCEPTION
            'Invoice payment is not confirmed as paid'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.late_payment_action IS DISTINCT FROM 'cancel'
       AND v_invoice.late_payment_action IS DISTINCT FROM 'refund' THEN
        RAISE EXCEPTION
            'Invoice has no recoverable provider action'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.late_payment_action_status NOT IN (
        'processing',
        'submitted',
        'unknown'
    ) THEN
        RETURN pg_catalog.jsonb_build_object(
            'claimed', FALSE,
            'duplicate', TRUE,
            'recovery', TRUE,
            'invoiceId', v_invoice.id,
            'action', v_invoice.late_payment_action,
            'actionStatus', v_invoice.late_payment_action_status,
            'transactionId', v_invoice.transaction_id,
            'actionReference', v_invoice.late_payment_action_reference,
            'refundKey', v_invoice.refund_reference,
            'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at
        );
    END IF;

    IF v_invoice.late_payment_action_lease_expires_at IS NOT NULL
       AND v_invoice.late_payment_action_lease_expires_at > v_now THEN
        RETURN pg_catalog.jsonb_build_object(
            'claimed', FALSE,
            'duplicate', TRUE,
            'recovery', TRUE,
            'invoiceId', v_invoice.id,
            'action', v_invoice.late_payment_action,
            'actionStatus', v_invoice.late_payment_action_status,
            'transactionId', v_invoice.transaction_id,
            'actionReference', v_invoice.late_payment_action_reference,
            'refundKey', v_invoice.refund_reference,
            'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at
        );
    END IF;

    IF v_invoice.late_payment_action = 'refund'
       AND (
           v_invoice.refund_status <> 'pending'
           OR v_invoice.refund_reference IS DISTINCT FROM
              v_invoice.late_payment_action_reference
       ) THEN
        RAISE EXCEPTION
            'Refund metadata is inconsistent during recovery'
            USING ERRCODE = '55000';
    END IF;

    v_token := pg_catalog.gen_random_uuid();
    v_lease_expires_at := v_now + INTERVAL '60 seconds';

    UPDATE public.payment_invoices
    SET
        late_payment_action_status = 'processing',
        late_payment_action_first_attempted_at = COALESCE(
            late_payment_action_first_attempted_at,
            v_now
        ),
        late_payment_action_attempt_count =
            late_payment_action_attempt_count + 1,
        late_payment_action_lease_token = v_token,
        late_payment_action_lease_expires_at = v_lease_expires_at,
        updated_at = v_now
    WHERE id = v_invoice.id
    RETURNING * INTO v_invoice;

    RETURN pg_catalog.jsonb_build_object(
        'claimed', TRUE,
        'duplicate', FALSE,
        'recovery', TRUE,
        'invoiceId', v_invoice.id,
        'action', v_invoice.late_payment_action,
        'actionStatus', v_invoice.late_payment_action_status,
        'transactionId', v_invoice.transaction_id,
        'actionReference', v_invoice.late_payment_action_reference,
        'refundKey', v_invoice.refund_reference,
        'leaseToken', v_invoice.late_payment_action_lease_token,
        'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at,
        'firstAttemptedAt', v_invoice.late_payment_action_first_attempted_at,
        'refundRetryExpiresAt', CASE
            WHEN v_invoice.late_payment_action = 'refund'
                AND v_invoice.late_payment_action_first_attempted_at IS NOT NULL
            THEN v_invoice.late_payment_action_first_attempted_at + INTERVAL '7 days'
            ELSE NULL
        END,
        'attemptCount', v_invoice.late_payment_action_attempt_count
    );
END;
$function$;

-- ============================================================================
-- 5. Record provider action results and trusted provider confirmations.
-- ============================================================================

DROP FUNCTION IF EXISTS public.complete_late_promotion_payment_action(
    TEXT,
    TEXT,
    TEXT,
    TEXT,
    TIMESTAMPTZ,
    TEXT
);

CREATE OR REPLACE FUNCTION public.complete_late_promotion_payment_action(
    p_order_id TEXT,
    p_transaction_id TEXT,
    p_action_status TEXT,
    p_refund_reference TEXT DEFAULT NULL,
    p_refunded_at TIMESTAMPTZ DEFAULT NULL,
    p_failure_reason TEXT DEFAULT NULL,
    p_lease_token UUID DEFAULT NULL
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
    v_action_status TEXT;
    v_failure_reason TEXT;
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION
            'Service role required to complete late payment actions'
            USING ERRCODE = '42501';
    END IF;

    v_order_id := NULLIF(pg_catalog.btrim(COALESCE(p_order_id, '')), '');
    v_transaction_id := NULLIF(
        pg_catalog.btrim(COALESCE(p_transaction_id, '')),
        ''
    );
    v_action_status := NULLIF(
        pg_catalog.lower(pg_catalog.btrim(COALESCE(p_action_status, ''))),
        ''
    );
    v_failure_reason := NULLIF(
        pg_catalog.left(pg_catalog.btrim(COALESCE(p_failure_reason, '')), 500),
        ''
    );

    IF v_order_id IS NULL
       OR v_transaction_id IS NULL
       OR v_action_status IS NULL
       OR v_action_status NOT IN (
           'submitted',
           'unknown',
           'succeeded',
           'failed',
           'manual_required'
       ) THEN
        RAISE EXCEPTION
            'Late payment action result is invalid'
            USING ERRCODE = '22023';
    END IF;

    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.external_reference = v_order_id
      AND invoice.provider = 'midtrans'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Midtrans invoice does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_invoice.transaction_id IS DISTINCT FROM v_transaction_id THEN
        RAISE EXCEPTION
            'Transaction ID does not match the invoice'
            USING ERRCODE = '23505';
    END IF;

    IF v_invoice.late_payment_action IS NULL
       OR v_invoice.late_payment_action_status = 'not_required' THEN
        RAISE EXCEPTION
            'No provider action is available for this invoice'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.late_payment_action_status = 'succeeded' THEN
        RETURN pg_catalog.jsonb_build_object(
            'updated', FALSE,
            'duplicate', TRUE,
            'invoiceId', v_invoice.id,
            'action', v_invoice.late_payment_action,
            'actionStatus', v_invoice.late_payment_action_status,
            'refundStatus', v_invoice.refund_status
        );
    END IF;

    -- A success/manual-review result is based on a trusted Get Status API
    -- response and can supersede a stale worker lease. Non-authoritative
    -- provider-request results must present the current fencing token.
    IF v_action_status IN ('submitted', 'unknown', 'failed') THEN
        IF v_invoice.late_payment_action_status <> 'processing'
           OR p_lease_token IS NULL
           OR p_lease_token IS DISTINCT FROM
              v_invoice.late_payment_action_lease_token
           OR v_invoice.late_payment_action_lease_expires_at IS NULL
           OR v_invoice.late_payment_action_lease_expires_at <= v_now THEN
            RAISE EXCEPTION
                'Late payment action lease is missing, expired, or no longer owned'
                USING ERRCODE = '55000';
        END IF;
    ELSIF v_action_status = 'manual_required' THEN
        IF v_invoice.late_payment_action_status <> 'processing'
           OR p_lease_token IS NULL
           OR p_lease_token IS DISTINCT FROM
              v_invoice.late_payment_action_lease_token
           OR v_invoice.late_payment_action_lease_expires_at IS NULL
           OR v_invoice.late_payment_action_lease_expires_at <= v_now THEN
            RAISE EXCEPTION
                'Late payment action manual-review lease is missing, expired, or no longer owned'
                USING ERRCODE = '55000';
        END IF;
    ELSIF v_action_status = 'succeeded' THEN
        IF v_invoice.late_payment_action_status NOT IN (
            'processing',
            'submitted',
            'unknown',
            'failed',
            'manual_required'
        ) THEN
            RAISE EXCEPTION
                'Late payment action is not in a completable state'
                USING ERRCODE = '55000';
        END IF;
    END IF;

    IF v_action_status = 'succeeded' THEN
        IF v_invoice.late_payment_action = 'refund' THEN
            IF p_refund_reference IS NULL
               OR p_refund_reference IS DISTINCT FROM v_invoice.refund_reference
               OR p_refunded_at IS NULL THEN
                RAISE EXCEPTION
                    'Verified refund confirmation is required'
                    USING ERRCODE = '22023';
            END IF;

            UPDATE public.payment_invoices
            SET
                refund_status = 'refunded',
                refunded_at = p_refunded_at,
                refund_failure_reason = NULL,
                late_payment_action_status = 'succeeded',
                late_payment_action_completed_at = v_now,
                late_payment_action_failure_reason = NULL,
                late_payment_action_lease_token = NULL,
                late_payment_action_lease_expires_at = NULL,
                updated_at = v_now
            WHERE id = v_invoice.id
            RETURNING * INTO v_invoice;

        ELSIF v_invoice.late_payment_action = 'cancel' THEN
            IF v_invoice.payment_status <> 'cancelled'
               OR v_invoice.provider_transaction_status <> 'cancel' THEN
                RAISE EXCEPTION
                    'Verified Midtrans cancellation is required'
                    USING ERRCODE = '55000';
            END IF;

            UPDATE public.payment_invoices
            SET
                late_payment_action_status = 'succeeded',
                late_payment_action_completed_at = v_now,
                late_payment_action_failure_reason = NULL,
                late_payment_action_lease_token = NULL,
                late_payment_action_lease_expires_at = NULL,
                updated_at = v_now
            WHERE id = v_invoice.id
            RETURNING * INTO v_invoice;
        ELSE
            RAISE EXCEPTION
                'Unsupported provider action completion'
                USING ERRCODE = '22023';
        END IF;

    ELSIF v_action_status = 'submitted' THEN
        UPDATE public.payment_invoices
        SET
            late_payment_action_status = 'submitted',
            late_payment_action_failure_reason = NULL,
            late_payment_action_lease_token = NULL,
            late_payment_action_lease_expires_at = NULL,
            refund_status = CASE
                WHEN late_payment_action = 'refund' THEN 'pending'
                ELSE refund_status
            END,
            refund_failure_reason = CASE
                WHEN late_payment_action = 'refund' THEN NULL
                ELSE refund_failure_reason
            END,
            updated_at = v_now
        WHERE id = v_invoice.id
        RETURNING * INTO v_invoice;

    ELSIF v_action_status = 'unknown' THEN
        UPDATE public.payment_invoices
        SET
            late_payment_action_status = 'unknown',
            late_payment_action_failure_reason = COALESCE(
                v_failure_reason,
                'PROVIDER_ACTION_OUTCOME_UNKNOWN'
            ),
            late_payment_action_lease_token = NULL,
            late_payment_action_lease_expires_at = NULL,
            updated_at = v_now
        WHERE id = v_invoice.id
        RETURNING * INTO v_invoice;

    ELSIF v_action_status = 'failed' THEN
        UPDATE public.payment_invoices
        SET
            late_payment_action_status = 'failed',
            late_payment_action_failure_reason = COALESCE(
                v_failure_reason,
                'PROVIDER_ACTION_FAILED'
            ),
            late_payment_action_lease_token = NULL,
            late_payment_action_lease_expires_at = NULL,
            refund_status = CASE
                WHEN late_payment_action = 'refund' THEN 'failed'
                ELSE refund_status
            END,
            refund_failure_reason = CASE
                WHEN late_payment_action = 'refund' THEN COALESCE(
                    v_failure_reason,
                    'PROVIDER_ACTION_FAILED'
                )
                ELSE refund_failure_reason
            END,
            updated_at = v_now
        WHERE id = v_invoice.id
        RETURNING * INTO v_invoice;

    ELSIF v_action_status = 'manual_required' THEN
        UPDATE public.payment_invoices
        SET
            late_payment_action_status = 'manual_required',
            late_payment_action_completed_at = v_now,
            late_payment_action_failure_reason = COALESCE(
                v_failure_reason,
                'MANUAL_REVIEW_REQUIRED'
            ),
            late_payment_action_lease_token = NULL,
            late_payment_action_lease_expires_at = NULL,
            refund_failure_reason = CASE
                WHEN late_payment_action = 'refund' THEN COALESCE(
                    v_failure_reason,
                    refund_failure_reason
                )
                ELSE refund_failure_reason
            END,
            updated_at = v_now
        WHERE id = v_invoice.id
        RETURNING * INTO v_invoice;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'updated', TRUE,
        'duplicate', FALSE,
        'invoiceId', v_invoice.id,
        'submissionId', v_invoice.submission_id,
        'action', v_invoice.late_payment_action,
        'actionStatus', v_invoice.late_payment_action_status,
        'paymentStatus', v_invoice.payment_status,
        'refundStatus', v_invoice.refund_status,
        'refundReference', v_invoice.refund_reference,
        'refundedAt', v_invoice.refunded_at,
        'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at
    );
END;
$function$;

-- ============================================================================
-- 6. Restrict all RPCs to the trusted backend service role.
-- ============================================================================

REVOKE ALL ON FUNCTION public.prepare_late_promotion_payment_action(
    TEXT, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_late_promotion_payment_action(
    TEXT, TEXT, TEXT
) TO service_role;

REVOKE ALL ON FUNCTION public.claim_late_promotion_payment_action(
    TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_late_promotion_payment_action(
    TEXT, TEXT
) TO service_role;

REVOKE ALL ON FUNCTION public.claim_late_promotion_payment_recovery(
    TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_late_promotion_payment_recovery(
    TEXT, TEXT
) TO service_role;

REVOKE ALL ON FUNCTION public.complete_late_promotion_payment_action(
    TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, UUID
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_late_promotion_payment_action(
    TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, UUID
) TO service_role;
