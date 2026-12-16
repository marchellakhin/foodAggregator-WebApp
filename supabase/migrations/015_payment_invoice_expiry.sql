-- ============================================================================
-- 015. AUTOMATED PROMOTION INVOICE EXPIRY
-- ============================================================================
-- The worker must query Midtrans before expiring an overdue invoice. This RPC
-- only expires invoice IDs that the trusted worker has verified as still
-- pending (or definitively not found) after the local 168-hour deadline.
-- ============================================================================

-- Track the last successful provider status lookup. This lets the worker
-- rotate fairly through overdue pending invoices and expired invoices whose
-- provider status can still transition to a successful payment.

ALTER TABLE public.payment_invoices
    ADD COLUMN IF NOT EXISTS provider_last_checked_at TIMESTAMPTZ;

COMMENT ON COLUMN public.payment_invoices.provider_last_checked_at IS
    'Last successful or definitive Midtrans Get Status lookup performed by the scheduled reconciliation worker.';

CREATE INDEX IF NOT EXISTS idx_payment_invoices_provider_reconciliation
ON public.payment_invoices (
    provider_last_checked_at ASC NULLS FIRST,
    due_at ASC,
    id ASC
)
WHERE provider = 'midtrans'
  AND (
      payment_status = 'pending'
      OR (
          payment_status = 'expired'
          AND provider_transaction_status IN ('pending', 'authorize', 'capture')
      )
  );

COMMENT ON INDEX public.idx_payment_invoices_provider_reconciliation IS
    'Supports fair rotation of overdue pending invoices and expired invoices awaiting a final Midtrans provider state.';

-- 1. Keep promotion submission history aligned with its invoice state.

CREATE OR REPLACE FUNCTION public.sync_p3_promotion_submission_payment_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF NEW.payment_status = 'expired' THEN
        UPDATE public.umkm_submissions AS submission
        SET
            status = 'expired',
            updated_at = pg_catalog.clock_timestamp()
        WHERE submission.id = NEW.submission_id
          AND submission.submission_type = 'promotion'
          AND submission.status = 'pending_payment';

    ELSIF NEW.payment_status = 'paid'
          AND NEW.paid_at IS NOT NULL THEN
        IF NEW.paid_at <= NEW.due_at THEN
            -- A webhook can arrive after the expiry job even though Midtrans
            -- confirms that payment itself completed before the deadline.
            UPDATE public.umkm_submissions AS submission
            SET
                status = 'pending_payment',
                updated_at = pg_catalog.clock_timestamp()
            WHERE submission.id = NEW.submission_id
              AND submission.submission_type = 'promotion'
              AND submission.status = 'expired';
        ELSIF NEW.paid_at > NEW.due_at THEN
            -- A payment completed after the invoice deadline must not make
            -- an expired promotion submission eligible for publication.
            UPDATE public.umkm_submissions AS submission
            SET
                status = 'expired',
                updated_at = pg_catalog.clock_timestamp()
            WHERE submission.id = NEW.submission_id
              AND submission.submission_type = 'promotion'
              AND submission.status = 'pending_payment';
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_sync_p3_promotion_submission_payment_status
    ON public.payment_invoices;

CREATE TRIGGER trg_sync_p3_promotion_submission_payment_status
AFTER INSERT OR UPDATE OF payment_status, paid_at, due_at
ON public.payment_invoices
FOR EACH ROW
EXECUTE FUNCTION public.sync_p3_promotion_submission_payment_status();

COMMENT ON FUNCTION public.sync_p3_promotion_submission_payment_status() IS
    'Synchronizes promotion submission status with verified invoice expiry/payment timestamps. A valid on-time payment may restore an expired submission after a delayed webhook.';

-- 2. Atomically expire only the specified invoices that remain pending.
-- The worker supplies IDs only after checking current status through Midtrans.
-- FOR UPDATE SKIP LOCKED prevents overlapping invocations from racing.

CREATE OR REPLACE FUNCTION public.expire_due_promotion_invoices(
    p_invoice_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_now TIMESTAMPTZ := pg_catalog.clock_timestamp();
    v_expired_ids UUID[] := ARRAY[]::UUID[];
    v_count INTEGER := 0;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION
            'Service role required to expire promotion invoices'
            USING ERRCODE = '42501';
    END IF;

    IF p_invoice_ids IS NULL
       OR pg_catalog.cardinality(p_invoice_ids) < 1
       OR pg_catalog.cardinality(p_invoice_ids) > 200 THEN
        RAISE EXCEPTION
            'Invoice ID batch must contain between 1 and 200 values'
            USING ERRCODE = '22023';
    END IF;

    WITH due_invoices AS (
        SELECT invoice.id
        FROM public.payment_invoices AS invoice
        INNER JOIN public.umkm_submissions AS submission
            ON submission.id = invoice.submission_id
        WHERE invoice.id = ANY(p_invoice_ids)
          AND invoice.provider = 'midtrans'
          AND invoice.payment_status = 'pending'
          AND invoice.due_at <= v_now
          AND submission.submission_type = 'promotion'
          AND submission.status = 'pending_payment'
        ORDER BY invoice.due_at ASC, invoice.id ASC
        FOR UPDATE OF invoice SKIP LOCKED
    ), expired_invoices AS (
        UPDATE public.payment_invoices AS invoice
        SET
            payment_status = 'expired',
            expired_at = COALESCE(invoice.expired_at, v_now),
            updated_at = v_now
        FROM due_invoices
        WHERE invoice.id = due_invoices.id
          AND invoice.payment_status = 'pending'
          AND invoice.due_at <= v_now
        RETURNING invoice.id
    )
    SELECT
        COALESCE(pg_catalog.array_agg(expired_invoices.id), ARRAY[]::UUID[]),
        pg_catalog.count(*)::INTEGER
    INTO v_expired_ids, v_count
    FROM expired_invoices;

    RETURN pg_catalog.jsonb_build_object(
        'scanned', pg_catalog.cardinality(p_invoice_ids),
        'expired', v_count,
        'invoiceIds', pg_catalog.to_jsonb(v_expired_ids),
        'processedAt', v_now
    );
END;
$function$;

COMMENT ON FUNCTION public.expire_due_promotion_invoices(UUID[]) IS
    'Expires only specified pending Midtrans promotion invoices after due_at. IDs must come from the trusted worker after a Get Status API check.';

-- 3. Restrict the RPC to the trusted backend service role.

REVOKE ALL ON FUNCTION public.sync_p3_promotion_submission_payment_status()
    FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.expire_due_promotion_invoices(UUID[])
    FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.expire_due_promotion_invoices(UUID[])
    TO service_role;
