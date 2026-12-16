-- ============================================================================
-- 021. ADMIN-INITIATED RETRY FOR FAILED MIDTRANS PROMOTION REFUNDS
-- ============================================================================
-- Admins may retry a failed automatic refund from the refund-review queue.
-- The retry always reuses the original refund_reference (Midtrans refund_key).
-- Provider status must be re-verified by the trusted backend before this RPC.
-- A row lock and short lease prevent concurrent Admin requests from issuing
-- duplicate provider requests. Manual-required cases are intentionally blocked.
-- ============================================================================

ALTER TABLE public.payment_invoices
    ADD COLUMN IF NOT EXISTS late_payment_action_last_admin_retry_by UUID
        REFERENCES auth.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS late_payment_action_last_admin_retry_at TIMESTAMPTZ;

COMMENT ON COLUMN public.payment_invoices.late_payment_action_last_admin_retry_by IS
    'Admin user who most recently initiated an automatic retry for a failed late-promotion refund.';

COMMENT ON COLUMN public.payment_invoices.late_payment_action_last_admin_retry_at IS
    'Timestamp when an Admin most recently claimed an automatic retry for a failed late-promotion refund.';

CREATE INDEX IF NOT EXISTS idx_payment_invoices_admin_refund_retry
    ON public.payment_invoices (late_payment_action_status, refund_status, updated_at DESC)
    WHERE late_payment_action = 'refund'
      AND late_payment_action_status = 'failed'
      AND refund_status = 'failed';

CREATE OR REPLACE FUNCTION public.claim_admin_late_promotion_refund_retry(
    p_invoice_id UUID,
    p_admin_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_invoice public.payment_invoices%ROWTYPE;
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
    v_token UUID;
    v_lease_expires_at TIMESTAMPTZ;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION
            'Service role required to claim Admin refund retries'
            USING ERRCODE = '42501';
    END IF;

    IF p_invoice_id IS NULL OR p_admin_user_id IS NULL THEN
        RAISE EXCEPTION
            'Admin refund retry identity is required'
            USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.user_roles AS user_role
        WHERE user_role.user_id = p_admin_user_id
          AND user_role.role = 'admin'
    ) THEN
        RAISE EXCEPTION
            'Admin role is required to retry a refund'
            USING ERRCODE = '42501';
    END IF;

    SELECT invoice.*
    INTO v_invoice
    FROM public.payment_invoices AS invoice
    WHERE invoice.id = p_invoice_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Refund invoice does not exist'
            USING ERRCODE = 'P0002';
    END IF;

    IF v_invoice.refund_status = 'refunded'
       OR v_invoice.late_payment_action_status = 'succeeded' THEN
        RETURN pg_catalog.jsonb_build_object(
            'claimed', FALSE,
            'duplicate', TRUE,
            'invoiceId', v_invoice.id,
            'action', v_invoice.late_payment_action,
            'actionStatus', v_invoice.late_payment_action_status,
            'refundStatus', v_invoice.refund_status
        );
    END IF;

    IF v_invoice.provider <> 'midtrans'
       OR v_invoice.payment_status <> 'paid'
       OR v_invoice.late_payment_action <> 'refund' THEN
        RAISE EXCEPTION
            'Invoice is not an eligible Midtrans refund'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.transaction_id IS NULL
       OR v_invoice.external_reference IS NULL
       OR v_invoice.refund_reference IS NULL
       OR v_invoice.late_payment_action_reference IS DISTINCT FROM
          v_invoice.refund_reference THEN
        RAISE EXCEPTION
            'Refund retry metadata is inconsistent'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.late_payment_action_status = 'processing'
       AND v_invoice.late_payment_action_lease_expires_at > v_now THEN
        RETURN pg_catalog.jsonb_build_object(
            'claimed', FALSE,
            'duplicate', TRUE,
            'invoiceId', v_invoice.id,
            'action', v_invoice.late_payment_action,
            'actionStatus', v_invoice.late_payment_action_status,
            'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at
        );
    END IF;

    IF v_invoice.late_payment_action_status <> 'failed'
       OR v_invoice.refund_status <> 'failed' THEN
        RETURN pg_catalog.jsonb_build_object(
            'claimed', FALSE,
            'duplicate', TRUE,
            'invoiceId', v_invoice.id,
            'action', v_invoice.late_payment_action,
            'actionStatus', v_invoice.late_payment_action_status,
            'refundStatus', v_invoice.refund_status,
            'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at
        );
    END IF;

    IF v_invoice.late_payment_action_lease_token IS NOT NULL
       OR v_invoice.late_payment_action_lease_expires_at IS NOT NULL THEN
        RAISE EXCEPTION
            'Refund retry already has an active or inconsistent lease'
            USING ERRCODE = '55000';
    END IF;

    IF v_invoice.late_payment_action_first_attempted_at IS NULL THEN
        RAISE EXCEPTION
            'Refund retry window cannot be verified'
            USING ERRCODE = '55000';
    END IF;

    v_token := pg_catalog.gen_random_uuid();
    v_lease_expires_at := v_now + INTERVAL '60 seconds';

    UPDATE public.payment_invoices
    SET
        late_payment_action_status = 'processing',
        late_payment_action_attempt_count =
            late_payment_action_attempt_count + 1,
        late_payment_action_lease_token = v_token,
        late_payment_action_lease_expires_at = v_lease_expires_at,
        late_payment_action_last_admin_retry_by = p_admin_user_id,
        late_payment_action_last_admin_retry_at = v_now,
        refund_status = 'pending',
        refund_failure_reason = NULL,
        updated_at = v_now
    WHERE id = v_invoice.id
    RETURNING * INTO v_invoice;

    RETURN pg_catalog.jsonb_build_object(
        'claimed', TRUE,
        'duplicate', FALSE,
        'invoiceId', v_invoice.id,
        'action', v_invoice.late_payment_action,
        'actionStatus', v_invoice.late_payment_action_status,
        'transactionId', v_invoice.transaction_id,
        'refundKey', v_invoice.refund_reference,
        'actionReference', v_invoice.late_payment_action_reference,
        'leaseToken', v_invoice.late_payment_action_lease_token,
        'leaseExpiresAt', v_invoice.late_payment_action_lease_expires_at,
        'firstAttemptedAt', v_invoice.late_payment_action_first_attempted_at,
        'attemptCount', v_invoice.late_payment_action_attempt_count,
        'lastAdminRetryBy', v_invoice.late_payment_action_last_admin_retry_by,
        'lastAdminRetryAt', v_invoice.late_payment_action_last_admin_retry_at
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_admin_late_promotion_refund_retry(UUID, UUID)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_admin_late_promotion_refund_retry(UUID, UUID)
    TO service_role;

COMMENT ON FUNCTION public.claim_admin_late_promotion_refund_retry(UUID, UUID) IS
    'Atomically claims an Admin retry for a failed Midtrans promotion refund. It only reuses the persisted refund key, records the Admin actor, and blocks manual_required or already-completed cases.';
