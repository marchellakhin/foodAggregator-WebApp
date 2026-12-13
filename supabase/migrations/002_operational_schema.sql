-- ================================================================
-- BITE N BYTE WEB APP
-- SPRINT 1 - P3 OPERATIONAL SCHEMA
-- PostgreSQL / Supabase
-- Depends on: 001_initial_schema.sql (P2)
-- Owner: Programmer 3 - UMKM & Business Operations
-- ================================================================
-- IMPORTANT
-- - Do not modify 001_initial_schema.sql from P2.
-- - This migration reuses public.user_roles, public.restaurants,
--   public.is_admin(), and auth.users created by P2.
-- - Applicant-facing status changes are restricted to RPC functions.
-- - Payment callbacks must be verified server-to-server; never expose
--   the service-role key in a browser.
-- ================================================================

-- ================================================================
-- 1. UMKM SUBMISSIONS (PARENT TABLE)
-- ================================================================

CREATE TABLE IF NOT EXISTS public.umkm_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    applicant_id UUID NOT NULL REFERENCES auth.users(id),
    restaurant_id UUID NOT NULL REFERENCES public.restaurants(id),
    submission_type TEXT NOT NULL
        CHECK (submission_type IN ('claim', 'correction', 'promotion')),
    status TEXT NOT NULL DEFAULT 'pending_approval'
        CHECK (status IN (
            'pending_approval',
            'revision_requested',
            'approved',
            'rejected',
            'pending_payment',
            'expired',
            'cancelled'
        )),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resubmitted_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    cancel_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT umkm_submissions_non_promotion_status_check
        CHECK (
            submission_type = 'promotion'
            OR status NOT IN ('pending_payment', 'expired', 'cancelled')
        ),
    CONSTRAINT umkm_submissions_cancelled_timestamp_check
        CHECK (status <> 'cancelled' OR cancelled_at IS NOT NULL)
);

COMMENT ON TABLE public.umkm_submissions IS
    'Parent record for UMKM claim, correction, and paid-promotion submissions.';

COMMENT ON COLUMN public.umkm_submissions.applicant_id IS
    'Supabase Auth user ID. The API must derive this from the verified session, never from request body.';

COMMENT ON COLUMN public.umkm_submissions.status IS
    'Business status. Applicant status changes are performed through guarded RPC functions.';

-- A restaurant can have only one approved ownership claim.
-- Other submissions remain visible for Admin review; approval is protected
-- against concurrent duplicate claims by this unique partial index.
CREATE UNIQUE INDEX IF NOT EXISTS uq_umkm_submissions_one_approved_claim_per_restaurant
    ON public.umkm_submissions (restaurant_id)
    WHERE submission_type = 'claim' AND status = 'approved';

CREATE INDEX IF NOT EXISTS idx_umkm_submissions_applicant_created
    ON public.umkm_submissions (applicant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_umkm_submissions_type_status_created
    ON public.umkm_submissions (submission_type, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_umkm_submissions_restaurant_type_status
    ON public.umkm_submissions (restaurant_id, submission_type, status);

-- Publicly expose only the verification boolean required by restaurant
-- profiles. No applicant identity or claim document data is returned.
CREATE OR REPLACE FUNCTION public.is_restaurant_verified(p_restaurant_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS submission
        WHERE submission.restaurant_id = p_restaurant_id
          AND submission.submission_type = 'claim'
          AND submission.status = 'approved'
    );
$function$;

REVOKE ALL ON FUNCTION public.is_restaurant_verified(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_restaurant_verified(UUID) TO anon, authenticated;

COMMENT ON FUNCTION public.is_restaurant_verified(UUID) IS
    'Returns only whether a restaurant has an approved UMKM ownership claim; no applicant details are exposed.';

-- ================================================================
-- 2. CLAIM SUBMISSION DETAILS
-- ================================================================

CREATE TABLE IF NOT EXISTS public.claim_submission_details (
    submission_id UUID PRIMARY KEY
        REFERENCES public.umkm_submissions(id) ON DELETE CASCADE,
    applicant_full_name TEXT NOT NULL
        CHECK (length(btrim(applicant_full_name)) > 0),
    applicant_phone TEXT NOT NULL
        CHECK (length(btrim(applicant_phone)) > 0),
    business_relationship TEXT NOT NULL
        CHECK (length(btrim(business_relationship)) > 0),
    social_media_url TEXT,
    official_contact TEXT,
    additional_information TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.claim_submission_details IS
    'Applicant identity and business-relationship details for claim submissions.';

-- ================================================================
-- 3. CORRECTION SUBMISSION DETAILS + ITEMS
-- One detail parent per correction submission; each parent can contain
-- multiple proposed field corrections for the same restaurant.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.correction_submission_details (
    submission_id UUID PRIMARY KEY
        REFERENCES public.umkm_submissions(id) ON DELETE CASCADE,
    additional_information TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.correction_submission_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    correction_submission_id UUID NOT NULL
        REFERENCES public.correction_submission_details(submission_id) ON DELETE CASCADE,
    field_key TEXT NOT NULL
        CHECK (length(btrim(field_key)) > 0),
    field_label TEXT NOT NULL
        CHECK (length(btrim(field_label)) > 0),
    current_value TEXT,
    proposed_value TEXT NOT NULL
        CHECK (length(btrim(proposed_value)) > 0),
    reason TEXT NOT NULL
        CHECK (length(btrim(reason)) > 0),
    sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_correction_items_parent_sort
    ON public.correction_submission_items (correction_submission_id, sort_order, created_at);

COMMENT ON TABLE public.correction_submission_items IS
    'One or more proposed field corrections belonging to one correction submission.';

-- ================================================================
-- 4. PROMOTION PACKAGES
-- Packages are managed by Admin. Referenced packages are deactivated
-- instead of hard-deleted so submission snapshots remain auditable.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.promotion_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (length(btrim(name)) > 0),
    description TEXT,
    price_amount NUMERIC(12,2) NOT NULL CHECK (price_amount > 0),
    currency TEXT NOT NULL DEFAULT 'IDR'
        CHECK (currency ~ '^[A-Z]{3}$'),
    duration_days INTEGER NOT NULL CHECK (duration_days > 0),
    terms TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by UUID REFERENCES auth.users(id),
    updated_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_promotion_packages_active_created
    ON public.promotion_packages (is_active, created_at DESC);

COMMENT ON TABLE public.promotion_packages IS
    'Admin-managed paid promotion packages. Set is_active=false instead of deleting packages already used.';

-- ================================================================
-- 5. PROMOTION SUBMISSION DETAILS
-- Package values are snapshotted so later package edits do not mutate
-- an already-submitted offer or its expected invoice amount.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.promotion_submission_details (
    submission_id UUID PRIMARY KEY
        REFERENCES public.umkm_submissions(id) ON DELETE CASCADE,
    package_id UUID NOT NULL
        REFERENCES public.promotion_packages(id) ON DELETE RESTRICT,
    package_name_snapshot TEXT NOT NULL,
    package_price_snapshot NUMERIC(12,2) NOT NULL
        CHECK (package_price_snapshot > 0),
    package_currency_snapshot TEXT NOT NULL DEFAULT 'IDR'
        CHECK (package_currency_snapshot ~ '^[A-Z]{3}$'),
    package_duration_days_snapshot INTEGER NOT NULL
        CHECK (package_duration_days_snapshot > 0),
    package_terms_snapshot TEXT NOT NULL DEFAULT '',
    promotion_title TEXT NOT NULL
        CHECK (length(btrim(promotion_title)) > 0),
    promotion_description TEXT,
    starts_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ================================================================
-- 6. SUBMISSION REVIEWS
-- Records each Admin decision; visible_to_applicant controls whether
-- the accompanying note is shown in the applicant's submission history.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.submission_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id UUID NOT NULL
        REFERENCES public.umkm_submissions(id) ON DELETE CASCADE,
    action TEXT NOT NULL
        CHECK (action IN ('approve', 'reject', 'request_revision')),
    note TEXT,
    reviewed_by UUID NOT NULL REFERENCES auth.users(id),
    visible_to_applicant BOOLEAN NOT NULL DEFAULT TRUE,
    reviewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT submission_reviews_note_required_check
        CHECK (
            action = 'approve'
            OR length(btrim(COALESCE(note, ''))) > 0
        )
);

CREATE INDEX IF NOT EXISTS idx_submission_reviews_submission_date
    ON public.submission_reviews (submission_id, reviewed_at DESC);

COMMENT ON TABLE public.submission_reviews IS
    'Append-only history of Admin approval, rejection, and revision requests.';

-- ================================================================
-- 7. SUBMISSION ATTACHMENTS
-- Object contents live in a private Supabase Storage bucket. This table
-- stores metadata and the exact bucket/path association.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.submission_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id UUID NOT NULL
        REFERENCES public.umkm_submissions(id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES auth.users(id),
    bucket_id TEXT NOT NULL DEFAULT 'umkm-submission-attachments'
        CHECK (bucket_id = 'umkm-submission-attachments'),
    storage_path TEXT NOT NULL UNIQUE
        CHECK (length(btrim(storage_path)) > 0),
    original_file_name TEXT NOT NULL
        CHECK (length(btrim(original_file_name)) > 0),
    mime_type TEXT NOT NULL
        CHECK (length(btrim(mime_type)) > 0),
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_submission_attachments_submission
    ON public.submission_attachments (submission_id, created_at DESC);

-- ================================================================
-- 8. PAYMENT INVOICES
-- payment_status and refund_status are deliberately separate so an
-- already-paid invoice can still have a pending/failed refund process.
-- The application/service calculates due_at as issued_at + 168 hours.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.payment_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id UUID NOT NULL
        REFERENCES public.umkm_submissions(id) ON DELETE RESTRICT,
    provider TEXT NOT NULL CHECK (length(btrim(provider)) > 0),
    provider_invoice_id TEXT,
    external_reference TEXT NOT NULL UNIQUE,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'IDR'
        CHECK (currency ~ '^[A-Z]{3}$'),
    payment_url TEXT,
    payment_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (payment_status IN ('pending', 'paid', 'expired', 'failed', 'cancelled')),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_at TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ,
    expired_at TIMESTAMPTZ,
    refund_status TEXT NOT NULL DEFAULT 'not_requested'
        CHECK (refund_status IN ('not_requested', 'pending', 'refunded', 'failed')),
    refund_reference TEXT,
    refund_requested_at TIMESTAMPTZ,
    refunded_at TIMESTAMPTZ,
    refund_failure_reason TEXT,
    provider_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT payment_invoices_paid_timestamp_check
        CHECK (payment_status <> 'paid' OR paid_at IS NOT NULL),
    CONSTRAINT payment_invoices_refunded_timestamp_check
        CHECK (refund_status <> 'refunded' OR refunded_at IS NOT NULL),
    CONSTRAINT payment_invoices_refund_requires_paid_check
        CHECK (refund_status = 'not_requested' OR payment_status = 'paid'),
    CONSTRAINT payment_invoices_due_after_issue_check
        CHECK (due_at > issued_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_invoices_provider_invoice
    ON public.payment_invoices (provider, provider_invoice_id)
    WHERE provider_invoice_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_invoices_submission_created
    ON public.payment_invoices (submission_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_invoices_pending_due
    ON public.payment_invoices (due_at)
    WHERE payment_status = 'pending';

COMMENT ON COLUMN public.payment_invoices.due_at IS
    'Deadline calculated by trigger as issued_at + 168 hours. A scheduled backend job must mark overdue invoices and their promotion submissions expired.';

COMMENT ON COLUMN public.payment_invoices.provider_payload IS
    'Server-side provider metadata only. Never return secrets or raw sensitive gateway payloads to the browser.';

-- The deadline is always exactly 7 x 24 hours after invoice issuance.
CREATE OR REPLACE FUNCTION public.set_p3_payment_due_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    NEW.due_at := NEW.issued_at + INTERVAL '168 hours';
    RETURN NEW;
END;
$function$;

CREATE TRIGGER trg_payment_invoices_due_at
BEFORE INSERT OR UPDATE OF issued_at ON public.payment_invoices
FOR EACH ROW EXECUTE FUNCTION public.set_p3_payment_due_at();

-- ================================================================
-- 9. PROMOTIONS
-- A promotion is created by trusted backend logic after successful
-- payment. Public visibility is derived from paid invoice + active dates.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.promotions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    submission_id UUID NOT NULL UNIQUE
        REFERENCES public.umkm_submissions(id) ON DELETE RESTRICT,
    restaurant_id UUID NOT NULL
        REFERENCES public.restaurants(id) ON DELETE RESTRICT,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT promotions_valid_period_check CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_promotions_restaurant_period
    ON public.promotions (restaurant_id, starts_at, ends_at);

COMMENT ON TABLE public.promotions IS
    'Paid promotion schedule. Current/completed display state is derived from starts_at and ends_at; a scheduler is still required for status-change notifications and persisted lifecycle updates.';

-- ================================================================
-- 10. NOTIFICATIONS
-- In-app notification records. Email delivery is handled by a separate
-- server/provider adapter and is not stored as browser-readable data.
-- ================================================================

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID NOT NULL REFERENCES auth.users(id),
    event TEXT NOT NULL
        CHECK (event IN (
            'submission.created',
            'submission.status_changed',
            'promotion.status_changed',
            'catalog.price_update_stale'
        )),
    submission_id UUID REFERENCES public.umkm_submissions(id) ON DELETE SET NULL,
    promotion_id UUID REFERENCES public.promotions(id) ON DELETE SET NULL,
    title TEXT NOT NULL CHECK (length(btrim(title)) > 0),
    body TEXT NOT NULL CHECK (length(btrim(body)) > 0),
    data JSONB NOT NULL DEFAULT '{}'::JSONB,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT notifications_read_timestamp_check
        CHECK (
            (is_read = FALSE AND read_at IS NULL)
            OR (is_read = TRUE AND read_at IS NOT NULL)
        )
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created
    ON public.notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_unread_recipient
    ON public.notifications (recipient_id, created_at DESC)
    WHERE is_read = FALSE;

-- ================================================================
-- 11. UPDATED_AT TRIGGER HELPER
-- P3-prefixed function avoids replacing or conflicting with P2 helpers.
-- ================================================================

CREATE OR REPLACE FUNCTION public.set_p3_operational_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$function$;

CREATE TRIGGER trg_umkm_submissions_updated_at
BEFORE UPDATE ON public.umkm_submissions
FOR EACH ROW EXECUTE FUNCTION public.set_p3_operational_updated_at();

CREATE TRIGGER trg_claim_submission_details_updated_at
BEFORE UPDATE ON public.claim_submission_details
FOR EACH ROW EXECUTE FUNCTION public.set_p3_operational_updated_at();

CREATE TRIGGER trg_correction_submission_details_updated_at
BEFORE UPDATE ON public.correction_submission_details
FOR EACH ROW EXECUTE FUNCTION public.set_p3_operational_updated_at();

CREATE TRIGGER trg_correction_submission_items_updated_at
BEFORE UPDATE ON public.correction_submission_items
FOR EACH ROW EXECUTE FUNCTION public.set_p3_operational_updated_at();

CREATE TRIGGER trg_promotion_packages_updated_at
BEFORE UPDATE ON public.promotion_packages
FOR EACH ROW EXECUTE FUNCTION public.set_p3_operational_updated_at();

CREATE TRIGGER trg_promotion_submission_details_updated_at
BEFORE UPDATE ON public.promotion_submission_details
FOR EACH ROW EXECUTE FUNCTION public.set_p3_operational_updated_at();

CREATE TRIGGER trg_payment_invoices_updated_at
BEFORE UPDATE ON public.payment_invoices
FOR EACH ROW EXECUTE FUNCTION public.set_p3_operational_updated_at();

CREATE TRIGGER trg_promotions_updated_at
BEFORE UPDATE ON public.promotions
FOR EACH ROW EXECUTE FUNCTION public.set_p3_operational_updated_at();

-- Enforce the relationship between a submission type and its detail table.
CREATE OR REPLACE FUNCTION public.validate_p3_submission_detail_type()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_submission_type TEXT;
BEGIN
    SELECT submission.submission_type
    INTO v_submission_type
    FROM public.umkm_submissions AS submission
    WHERE submission.id = NEW.submission_id;

    IF v_submission_type IS DISTINCT FROM TG_ARGV[0] THEN
        RAISE EXCEPTION 'Submission % must have type %', NEW.submission_id, TG_ARGV[0]
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$function$;

CREATE TRIGGER trg_claim_detail_submission_type
BEFORE INSERT OR UPDATE OF submission_id ON public.claim_submission_details
FOR EACH ROW EXECUTE FUNCTION public.validate_p3_submission_detail_type('claim');

CREATE TRIGGER trg_correction_detail_submission_type
BEFORE INSERT OR UPDATE OF submission_id ON public.correction_submission_details
FOR EACH ROW EXECUTE FUNCTION public.validate_p3_submission_detail_type('correction');

CREATE TRIGGER trg_promotion_detail_submission_type
BEFORE INSERT OR UPDATE OF submission_id ON public.promotion_submission_details
FOR EACH ROW EXECUTE FUNCTION public.validate_p3_submission_detail_type('promotion');

-- ================================================================
-- 12. ENABLE ROW LEVEL SECURITY
-- ================================================================

ALTER TABLE public.umkm_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claim_submission_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correction_submission_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.correction_submission_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_submission_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- ================================================================
-- 13. UMKM SUBMISSION POLICIES
-- Applicant may read own rows and create pending rows. Applicant cannot
-- directly UPDATE status or DELETE submissions. Admin is managed via
-- the P2 public.is_admin() helper.
-- ================================================================

CREATE POLICY "P3 applicants read own submissions"
ON public.umkm_submissions FOR SELECT TO authenticated
USING (applicant_id = (SELECT auth.uid()) OR public.is_admin());

CREATE POLICY "P3 applicants create own submissions"
ON public.umkm_submissions FOR INSERT TO authenticated
WITH CHECK (
    applicant_id = (SELECT auth.uid())
    AND status = 'pending_approval'
    AND cancelled_at IS NULL
);

CREATE POLICY "P3 admins read submissions"
ON public.umkm_submissions FOR SELECT TO authenticated
USING (public.is_admin());

-- ================================================================
-- 14. CLAIM DETAIL POLICIES
-- ================================================================

CREATE POLICY "P3 applicants read own claim details"
ON public.claim_submission_details FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = claim_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
    )
    OR public.is_admin()
);

CREATE POLICY "P3 applicants create claim details"
ON public.claim_submission_details FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = claim_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'claim'
          AND s.status = 'pending_approval'
    )
);

CREATE POLICY "P3 applicants update claim details during revision"
ON public.claim_submission_details FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = claim_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'claim'
          AND s.status IN ('revision_requested', 'rejected')
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = claim_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'claim'
          AND s.status IN ('revision_requested', 'rejected')
    )
);

CREATE POLICY "P3 admins read claim details"
ON public.claim_submission_details FOR SELECT TO authenticated
USING (public.is_admin());

-- ================================================================
-- 15. CORRECTION DETAIL + ITEM POLICIES
-- ================================================================

CREATE POLICY "P3 applicants read own correction details"
ON public.correction_submission_details FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = correction_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
    )
    OR public.is_admin()
);

CREATE POLICY "P3 applicants create correction details"
ON public.correction_submission_details FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = correction_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'correction'
          AND s.status = 'pending_approval'
    )
);

CREATE POLICY "P3 applicants update correction details during revision"
ON public.correction_submission_details FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = correction_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'correction'
          AND s.status IN ('revision_requested', 'rejected')
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = correction_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'correction'
          AND s.status IN ('revision_requested', 'rejected')
    )
);

CREATE POLICY "P3 admins read correction details"
ON public.correction_submission_details FOR SELECT TO authenticated
USING (public.is_admin());

CREATE POLICY "P3 applicants read own correction items"
ON public.correction_submission_items FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.correction_submission_details AS d
        JOIN public.umkm_submissions AS s ON s.id = d.submission_id
        WHERE d.submission_id = correction_submission_items.correction_submission_id
          AND s.applicant_id = (SELECT auth.uid())
    )
    OR public.is_admin()
);

CREATE POLICY "P3 applicants create correction items"
ON public.correction_submission_items FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.correction_submission_details AS d
        JOIN public.umkm_submissions AS s ON s.id = d.submission_id
        WHERE d.submission_id = correction_submission_items.correction_submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'correction'
          AND s.status = 'pending_approval'
    )
);

CREATE POLICY "P3 applicants update correction items during revision"
ON public.correction_submission_items FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.correction_submission_details AS d
        JOIN public.umkm_submissions AS s ON s.id = d.submission_id
        WHERE d.submission_id = correction_submission_items.correction_submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'correction'
          AND s.status IN ('revision_requested', 'rejected')
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.correction_submission_details AS d
        JOIN public.umkm_submissions AS s ON s.id = d.submission_id
        WHERE d.submission_id = correction_submission_items.correction_submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'correction'
          AND s.status IN ('revision_requested', 'rejected')
    )
);

CREATE POLICY "P3 applicants delete correction items during revision"
ON public.correction_submission_items FOR DELETE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.correction_submission_details AS d
        JOIN public.umkm_submissions AS s ON s.id = d.submission_id
        WHERE d.submission_id = correction_submission_items.correction_submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'correction'
          AND s.status IN ('revision_requested', 'rejected')
    )
);

CREATE POLICY "P3 admins read correction items"
ON public.correction_submission_items FOR SELECT TO authenticated
USING (public.is_admin());

-- ================================================================
-- 16. PROMOTION PACKAGE POLICIES
-- ================================================================

CREATE POLICY "P3 users read active promotion packages"
ON public.promotion_packages FOR SELECT TO authenticated
USING (is_active OR public.is_admin());

CREATE POLICY "P3 admins manage promotion packages"
ON public.promotion_packages FOR ALL TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- ================================================================
-- 17. PROMOTION SUBMISSION DETAIL POLICIES
-- ================================================================

CREATE POLICY "P3 applicants read own promotion details"
ON public.promotion_submission_details FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = promotion_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
    )
    OR public.is_admin()
);

CREATE POLICY "P3 applicants create promotion details"
ON public.promotion_submission_details FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = promotion_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'promotion'
          AND s.status = 'pending_approval'
    )
    AND EXISTS (
        SELECT 1
        FROM public.promotion_packages AS package
        WHERE package.id = promotion_submission_details.package_id
          AND package.is_active
          AND package.price_amount = promotion_submission_details.package_price_snapshot
          AND package.currency = promotion_submission_details.package_currency_snapshot
          AND package.duration_days = promotion_submission_details.package_duration_days_snapshot
          AND package.name = promotion_submission_details.package_name_snapshot
          AND package.terms = promotion_submission_details.package_terms_snapshot
    )
);

CREATE POLICY "P3 applicants update promotion details during revision"
ON public.promotion_submission_details FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = promotion_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'promotion'
          AND s.status IN ('revision_requested', 'rejected')
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = promotion_submission_details.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type = 'promotion'
          AND s.status IN ('revision_requested', 'rejected')
    )
    AND EXISTS (
        SELECT 1
        FROM public.promotion_packages AS package
        WHERE package.id = promotion_submission_details.package_id
          AND package.is_active
          AND package.price_amount = promotion_submission_details.package_price_snapshot
          AND package.currency = promotion_submission_details.package_currency_snapshot
          AND package.duration_days = promotion_submission_details.package_duration_days_snapshot
          AND package.name = promotion_submission_details.package_name_snapshot
          AND package.terms = promotion_submission_details.package_terms_snapshot
    )
);

CREATE POLICY "P3 admins read promotion details"
ON public.promotion_submission_details FOR SELECT TO authenticated
USING (public.is_admin());

-- ================================================================
-- 18. SUBMISSION REVIEW POLICIES
-- Applicant reads only notes marked visible. Only Admin creates reviews.
-- ================================================================

CREATE POLICY "P3 applicants read visible reviews"
ON public.submission_reviews FOR SELECT TO authenticated
USING (
    visible_to_applicant
    AND EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = submission_reviews.submission_id
          AND s.applicant_id = (SELECT auth.uid())
    )
);

CREATE POLICY "P3 admins read submission reviews"
ON public.submission_reviews FOR SELECT TO authenticated
USING (public.is_admin());

-- ================================================================
-- 19. SUBMISSION ATTACHMENT METADATA POLICIES
-- Applicant can add metadata for their own claim/correction only while
-- initially submitted or waiting for revision/resubmission.
-- ================================================================

CREATE POLICY "P3 applicants read own attachment metadata"
ON public.submission_attachments FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = submission_attachments.submission_id
          AND s.applicant_id = (SELECT auth.uid())
    )
    OR public.is_admin()
);

CREATE POLICY "P3 applicants add own attachment metadata"
ON public.submission_attachments FOR INSERT TO authenticated
WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = submission_attachments.submission_id
          AND s.applicant_id = (SELECT auth.uid())
          AND s.submission_type IN ('claim', 'correction')
          AND s.status IN ('pending_approval', 'revision_requested', 'rejected')
          AND submission_attachments.storage_path LIKE (SELECT auth.uid())::TEXT || '/' || s.id::TEXT || '/%'
    )
);

CREATE POLICY "P3 admins read attachment metadata"
ON public.submission_attachments FOR SELECT TO authenticated
USING (public.is_admin());

-- ================================================================
-- 20. PAYMENT INVOICE POLICIES
-- Applicant has read-only access. Admin can issue/manage records through
-- guarded backend endpoints. Gateway webhook updates use trusted server
-- credentials after signature verification (service role bypasses RLS).
-- ================================================================

CREATE POLICY "P3 applicants read own payment invoices"
ON public.payment_invoices FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = payment_invoices.submission_id
          AND s.applicant_id = (SELECT auth.uid())
    )
    OR public.is_admin()
);

CREATE POLICY "P3 admins read payment invoices"
ON public.payment_invoices FOR SELECT TO authenticated
USING (public.is_admin());

-- ================================================================
-- 21. PROMOTION VISIBILITY + POLICIES
-- Public users may only read a currently-running promotion with a paid
-- invoice and no refund request. Keep the SECURITY DEFINER helper in a
-- non-API-exposed schema so it cannot be called as a public RPC oracle.
-- Ensure the Supabase API's exposed schemas do NOT include `p3_private`.
-- ================================================================

CREATE SCHEMA IF NOT EXISTS p3_private;
REVOKE ALL ON SCHEMA p3_private FROM PUBLIC;
GRANT USAGE ON SCHEMA p3_private TO anon, authenticated;

CREATE OR REPLACE FUNCTION p3_private.is_p3_promotion_publicly_visible(
    p_submission_id UUID,
    p_starts_at TIMESTAMPTZ,
    p_ends_at TIMESTAMPTZ,
    p_cancelled_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT
        p_cancelled_at IS NULL
        AND p_starts_at <= NOW()
        AND p_ends_at > NOW()
        AND EXISTS (
            SELECT 1
            FROM public.payment_invoices AS invoice
            WHERE invoice.submission_id = p_submission_id
              AND invoice.payment_status = 'paid'
              AND invoice.refund_status = 'not_requested'
        );
$function$;

REVOKE ALL ON FUNCTION p3_private.is_p3_promotion_publicly_visible(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION p3_private.is_p3_promotion_publicly_visible(UUID, TIMESTAMPTZ, TIMESTAMPTZ, TIMESTAMPTZ) TO anon, authenticated;

CREATE POLICY "P3 public read currently active paid promotions"
ON public.promotions FOR SELECT TO anon, authenticated
USING (
    p3_private.is_p3_promotion_publicly_visible(
        submission_id,
        starts_at,
        ends_at,
        cancelled_at
    )
);

CREATE POLICY "P3 applicants read own promotions"
ON public.promotions FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS s
        WHERE s.id = promotions.submission_id
          AND s.applicant_id = (SELECT auth.uid())
    )
);

CREATE POLICY "P3 admins read promotions"
ON public.promotions FOR SELECT TO authenticated
USING (public.is_admin());

-- ================================================================
-- 22. NOTIFICATION POLICIES
-- Notifications are inserted by trusted server logic only. Recipients
-- can read their own records and update only read-state columns.
-- ================================================================

CREATE POLICY "P3 recipients read own notifications"
ON public.notifications FOR SELECT TO authenticated
USING (recipient_id = (SELECT auth.uid()));

CREATE POLICY "P3 recipients update own notification read state"
ON public.notifications FOR UPDATE TO authenticated
USING (recipient_id = (SELECT auth.uid()))
WITH CHECK (recipient_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.set_p3_notification_read_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.is_read THEN
        NEW.read_at := COALESCE(NEW.read_at, NOW());
    ELSE
        NEW.read_at := NULL;
    END IF;
    RETURN NEW;
END;
$function$;

CREATE TRIGGER trg_notifications_read_at
BEFORE UPDATE OF is_read ON public.notifications
FOR EACH ROW EXECUTE FUNCTION public.set_p3_notification_read_at();

-- ================================================================
-- 23. RPC: RESUBMIT AND CANCEL OWN PROMOTION SUBMISSION
-- These functions are narrow SECURITY DEFINER entry points. They avoid
-- granting applicants unrestricted UPDATE access to submission status.
-- ================================================================

CREATE OR REPLACE FUNCTION public.resubmit_umkm_submission(p_submission_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_submission public.umkm_submissions%ROWTYPE;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    UPDATE public.umkm_submissions AS submission
    SET status = 'pending_approval',
        resubmitted_at = NOW()
    WHERE submission.id = p_submission_id
      AND submission.applicant_id = v_user_id
      AND submission.status IN ('revision_requested', 'rejected')
    RETURNING submission.* INTO v_submission;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Submission not found or cannot be resubmitted';
    END IF;

    RETURN jsonb_build_object(
        'id', v_submission.id,
        'status', v_submission.status,
        'resubmittedAt', v_submission.resubmitted_at
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_umkm_promotion_submission(
    p_submission_id UUID,
    p_cancel_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_submission public.umkm_submissions%ROWTYPE;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    IF length(btrim(COALESCE(p_cancel_reason, ''))) = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cancellation reason is required';
    END IF;

    UPDATE public.umkm_submissions AS submission
    SET status = 'cancelled',
        cancelled_at = NOW(),
        cancel_reason = btrim(p_cancel_reason)
    WHERE submission.id = p_submission_id
      AND submission.applicant_id = v_user_id
      AND submission.submission_type = 'promotion'
      AND submission.status = 'pending_approval'
    RETURNING submission.* INTO v_submission;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Promotion submission not found or cannot be cancelled';
    END IF;

    RETURN jsonb_build_object(
        'id', v_submission.id,
        'status', v_submission.status,
        'cancelledAt', v_submission.cancelled_at
    );
END;
$function$;

-- ================================================================
-- 24. RPC: ADMIN ISSUES PROMOTION INVOICE
-- Persists the gateway invoice and moves the submission to
-- pending_payment in one database transaction. The gateway invoice is
-- created by the server before this RPC is called.
-- ================================================================

CREATE OR REPLACE FUNCTION public.issue_umkm_promotion_invoice(
    p_submission_id UUID,
    p_provider TEXT,
    p_provider_invoice_id TEXT,
    p_external_reference TEXT,
    p_payment_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_admin_id UUID := auth.uid();
    v_submission public.umkm_submissions%ROWTYPE;
    v_details public.promotion_submission_details%ROWTYPE;
    v_invoice public.payment_invoices%ROWTYPE;
BEGIN
    IF v_admin_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Admin role required';
    END IF;

    IF length(btrim(COALESCE(p_provider, ''))) = 0
       OR length(btrim(COALESCE(p_external_reference, ''))) = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Payment provider and external reference are required';
    END IF;

    SELECT *
    INTO v_submission
    FROM public.umkm_submissions AS submission
    WHERE submission.id = p_submission_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Promotion submission not found';
    END IF;

    IF v_submission.submission_type <> 'promotion'
       OR v_submission.status <> 'approved' THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Promotion submission is not ready for invoice issuance';
    END IF;

    SELECT *
    INTO v_details
    FROM public.promotion_submission_details AS detail
    WHERE detail.submission_id = p_submission_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Promotion details are missing';
    END IF;

    INSERT INTO public.payment_invoices (
        submission_id,
        provider,
        provider_invoice_id,
        external_reference,
        amount,
        currency,
        payment_url
    )
    VALUES (
        p_submission_id,
        btrim(p_provider),
        NULLIF(btrim(COALESCE(p_provider_invoice_id, '')), ''),
        btrim(p_external_reference),
        v_details.package_price_snapshot,
        v_details.package_currency_snapshot,
        NULLIF(btrim(COALESCE(p_payment_url, '')), '')
    )
    RETURNING * INTO v_invoice;

    UPDATE public.umkm_submissions AS submission
    SET status = 'pending_payment'
    WHERE submission.id = p_submission_id;

    RETURN jsonb_build_object(
        'invoiceId', v_invoice.id,
        'submissionId', v_invoice.submission_id,
        'provider', v_invoice.provider,
        'amount', v_invoice.amount,
        'currency', v_invoice.currency,
        'paymentUrl', v_invoice.payment_url,
        'paymentStatus', v_invoice.payment_status,
        'issuedAt', v_invoice.issued_at,
        'dueAt', v_invoice.due_at
    );
END;
$function$;

-- ================================================================
-- 25. RPC: ADMIN REVIEW (STATUS UPDATE + REVIEW HISTORY ATOMICALLY)
-- ================================================================

CREATE OR REPLACE FUNCTION public.review_umkm_submission(
    p_submission_id UUID,
    p_action TEXT,
    p_note TEXT DEFAULT NULL,
    p_visible_to_applicant BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_admin_id UUID := auth.uid();
    v_submission public.umkm_submissions%ROWTYPE;
    v_next_status TEXT;
    v_review_id UUID;
    v_reviewed_at TIMESTAMPTZ := NOW();
BEGIN
    IF v_admin_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Admin role required';
    END IF;

    IF p_action NOT IN ('approve', 'reject', 'request_revision') THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid review action';
    END IF;

    IF p_action IN ('reject', 'request_revision')
       AND length(btrim(COALESCE(p_note, ''))) = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Review note is required';
    END IF;

    SELECT *
    INTO v_submission
    FROM public.umkm_submissions AS submission
    WHERE submission.id = p_submission_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Submission not found';
    END IF;

    IF v_submission.status <> 'pending_approval' THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Submission is not awaiting review';
    END IF;

    v_next_status := CASE p_action
        WHEN 'approve' THEN 'approved'
        WHEN 'reject' THEN 'rejected'
        WHEN 'request_revision' THEN 'revision_requested'
    END;

    UPDATE public.umkm_submissions AS submission
    SET status = v_next_status
    WHERE submission.id = p_submission_id;

    INSERT INTO public.submission_reviews (
        submission_id,
        action,
        note,
        reviewed_by,
        visible_to_applicant,
        reviewed_at
    )
    VALUES (
        p_submission_id,
        p_action,
        NULLIF(btrim(p_note), ''),
        v_admin_id,
        COALESCE(p_visible_to_applicant, TRUE),
        v_reviewed_at
    )
    RETURNING id INTO v_review_id;

    RETURN jsonb_build_object(
        'submissionId', p_submission_id,
        'status', v_next_status,
        'reviewId', v_review_id,
        'reviewedAt', v_reviewed_at
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.resubmit_umkm_submission(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_umkm_promotion_submission(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.review_umkm_submission(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.issue_umkm_promotion_invoice(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_p3_operational_updated_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.validate_p3_submission_detail_type() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_p3_notification_read_at() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_p3_payment_due_at() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.resubmit_umkm_submission(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_umkm_promotion_submission(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_umkm_submission(UUID, TEXT, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.issue_umkm_promotion_invoice(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- Trigger functions are only intended to run from their attached triggers.
-- Grant execution to the roles that may write the corresponding records.
GRANT EXECUTE ON FUNCTION public.set_p3_operational_updated_at() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.validate_p3_submission_detail_type() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_p3_notification_read_at() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_p3_payment_due_at() TO authenticated, service_role;

-- ================================================================
-- 26. TABLE PRIVILEGES
-- Keep applicant writes narrow. Status/audit/payment changes are performed
-- through guarded RPCs or trusted server-side service-role processing.
-- ================================================================

REVOKE ALL ON
    public.umkm_submissions,
    public.claim_submission_details,
    public.correction_submission_details,
    public.correction_submission_items,
    public.promotion_packages,
    public.promotion_submission_details,
    public.submission_reviews,
    public.submission_attachments,
    public.payment_invoices,
    public.promotions,
    public.notifications
FROM PUBLIC, anon, authenticated;

-- The trusted server role requires table privileges for verified webhook
-- processing and backend-only notification writes. It bypasses RLS by design.
GRANT ALL ON
    public.umkm_submissions,
    public.claim_submission_details,
    public.correction_submission_details,
    public.correction_submission_items,
    public.promotion_packages,
    public.promotion_submission_details,
    public.submission_reviews,
    public.submission_attachments,
    public.payment_invoices,
    public.promotions,
    public.notifications
TO service_role;

GRANT SELECT, INSERT ON public.umkm_submissions TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.claim_submission_details TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.correction_submission_details TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.correction_submission_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.promotion_packages TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.promotion_submission_details TO authenticated;
GRANT SELECT ON public.submission_reviews TO authenticated;
GRANT SELECT, INSERT ON public.submission_attachments TO authenticated;
-- Do not grant table-wide SELECT: provider_payload, provider_invoice_id,
-- external_reference, refund_reference, and refund_failure_reason are
-- backend-only fields. Applicant/Admin-facing reads must select only these
-- explicitly granted columns; service_role retains full access above.
GRANT SELECT (
    id,
    submission_id,
    provider,
    amount,
    currency,
    payment_url,
    payment_status,
    issued_at,
    due_at,
    paid_at,
    expired_at,
    refund_status,
    refunded_at,
    created_at,
    updated_at
) ON public.payment_invoices TO authenticated;
GRANT SELECT ON public.promotions TO authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (is_read) ON public.notifications TO authenticated;

GRANT SELECT ON public.promotions TO anon;

-- ================================================================
-- 27. PRIVATE SUPABASE STORAGE BUCKET + POLICIES
-- File size and MIME allow-list are intentionally not hard-coded because
-- they were not specified in the approved product/schema decisions.
-- ================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES (
    'umkm-submission-attachments',
    'umkm-submission-attachments',
    FALSE
)
ON CONFLICT (id) DO UPDATE
SET public = FALSE;

CREATE POLICY "P3 applicants upload own UMKM attachments"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'umkm-submission-attachments'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    AND EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS submission
        WHERE submission.id::TEXT = (storage.foldername(name))[2]
          AND submission.applicant_id = (SELECT auth.uid())
          AND submission.submission_type IN ('claim', 'correction')
          AND submission.status IN ('pending_approval', 'revision_requested', 'rejected')
    )
);

CREATE POLICY "P3 applicants read own UMKM attachments"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'umkm-submission-attachments'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    AND EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS submission
        WHERE submission.id::TEXT = (storage.foldername(name))[2]
          AND submission.applicant_id = (SELECT auth.uid())
    )
);

CREATE POLICY "P3 admins read UMKM attachments"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'umkm-submission-attachments'
    AND public.is_admin()
);


-- ================================================================
-- END OF P3 OPERATIONAL SCHEMA
-- ================================================================
