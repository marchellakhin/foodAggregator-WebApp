-- ================================================================
-- BITE N BYTE WEB APP
-- UMKM SUBMISSION REVIEW, RESUBMISSION, CANCELLATION, CORRECTION MODE
-- Depends on: 002_operational_schema.sql and 007_submission_notification_triggers.sql
-- Scope: UMKM & Business Operations
-- ================================================================

BEGIN;

-- Correction approvals must record whether Admin intends to apply the
-- accepted changes automatically through the P2 catalog service or update
-- the catalog manually.
ALTER TABLE public.umkm_submissions
    ADD COLUMN IF NOT EXISTS correction_resolution TEXT,
    ADD COLUMN IF NOT EXISTS correction_applied_at TIMESTAMPTZ;

-- Keep the current applicant revision and its evidence files aligned. Existing
-- submissions/attachments are revision 1; resubmission increments the version.
ALTER TABLE public.umkm_submissions
    ADD COLUMN IF NOT EXISTS revision_number INTEGER NOT NULL DEFAULT 1;

ALTER TABLE public.submission_attachments
    ADD COLUMN IF NOT EXISTS submission_version INTEGER NOT NULL DEFAULT 1;

DO $attachment_version_constraints$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'umkm_submissions_revision_number_check'
          AND conrelid = 'public.umkm_submissions'::regclass
    ) THEN
        ALTER TABLE public.umkm_submissions
            ADD CONSTRAINT umkm_submissions_revision_number_check
            CHECK (revision_number >= 1);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'submission_attachments_submission_version_check'
          AND conrelid = 'public.submission_attachments'::regclass
    ) THEN
        ALTER TABLE public.submission_attachments
            ADD CONSTRAINT submission_attachments_submission_version_check
            CHECK (submission_version >= 1);
    END IF;
END;
$attachment_version_constraints$;

CREATE INDEX IF NOT EXISTS idx_submission_attachments_current_version
    ON public.submission_attachments (submission_id, submission_version, created_at DESC);

COMMENT ON COLUMN public.umkm_submissions.revision_number IS
    'Current submitted version; incremented atomically whenever the applicant resubmits.';
COMMENT ON COLUMN public.submission_attachments.submission_version IS
    'Submission version associated with this evidence file. RLS exposes only the applicant draft version or current Admin review version.';

-- Attachment metadata policies expose only the version relevant to each actor.
-- The applicant can read the current version, or the next draft while revising.
DROP POLICY IF EXISTS "applicants read own attachment metadata"
    ON public.submission_attachments;
DROP POLICY IF EXISTS "admins read attachment metadata"
    ON public.submission_attachments;

CREATE POLICY "applicants read own attachment metadata"
ON public.submission_attachments FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS submission
        WHERE submission.id = submission_attachments.submission_id
          AND submission.applicant_id = (SELECT auth.uid())
          AND submission_attachments.submission_version = CASE
              WHEN submission.status IN ('revision_requested', 'rejected')
                  THEN submission.revision_number + 1
              ELSE submission.revision_number
          END
    )
);

CREATE POLICY "admins read attachment metadata"
ON public.submission_attachments FOR SELECT TO authenticated
USING (
    public.is_admin()
    AND EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS submission
        WHERE submission.id = submission_attachments.submission_id
          AND submission_attachments.submission_version = submission.revision_number
    )
);

-- Applicants may register metadata only for their own submission and expected version.
DROP POLICY IF EXISTS "applicants add own attachment metadata"
    ON public.submission_attachments;

CREATE POLICY "applicants add own attachment metadata"
ON public.submission_attachments FOR INSERT TO authenticated
WITH CHECK (
    uploaded_by = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS submission
        WHERE submission.id = submission_attachments.submission_id
          AND submission.applicant_id = (SELECT auth.uid())
          AND submission.submission_type IN ('claim', 'correction')
          AND submission.status IN ('pending_approval', 'revision_requested', 'rejected')
          AND submission_attachments.storage_path LIKE
              (SELECT auth.uid())::TEXT || '/' || submission.id::TEXT || '/%'
          AND submission_attachments.submission_version = CASE
              WHEN submission.status IN ('revision_requested', 'rejected')
                  THEN submission.revision_number + 1
              ELSE submission.revision_number
          END
    )
);

-- Restrict direct Storage reads as well as signed-URL creation.
-- Applicants may read their next draft's files; Admin sees the latest submitted version.
DROP POLICY IF EXISTS "applicants read own UMKM attachments"
    ON storage.objects;
DROP POLICY IF EXISTS "admins read UMKM attachments"
    ON storage.objects;

CREATE POLICY "applicants read own UMKM attachments"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'umkm-submission-attachments'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    AND EXISTS (
        SELECT 1
        FROM public.submission_attachments AS attachment
        INNER JOIN public.umkm_submissions AS submission
            ON submission.id = attachment.submission_id
        WHERE attachment.bucket_id = storage.objects.bucket_id
          AND attachment.storage_path = storage.objects.name
          AND submission.applicant_id = (SELECT auth.uid())
          AND attachment.submission_version = CASE
              WHEN submission.status IN ('revision_requested', 'rejected')
                  THEN submission.revision_number + 1
              ELSE submission.revision_number
          END
    )
);

CREATE POLICY "admins read UMKM attachments"
ON storage.objects FOR SELECT TO authenticated
USING (
    bucket_id = 'umkm-submission-attachments'
    AND public.is_admin()
    AND EXISTS (
        SELECT 1
        FROM public.submission_attachments AS attachment
        INNER JOIN public.umkm_submissions AS submission
            ON submission.id = attachment.submission_id
        WHERE attachment.bucket_id = storage.objects.bucket_id
          AND attachment.storage_path = storage.objects.name
          AND attachment.submission_version = submission.revision_number
    )
);

DO $migration$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'umkm_submissions_correction_resolution_check'
          AND conrelid = 'public.umkm_submissions'::regclass
    ) THEN
        ALTER TABLE public.umkm_submissions
            ADD CONSTRAINT umkm_submissions_correction_resolution_check
            CHECK (
                correction_resolution IS NULL
                OR (
                    submission_type = 'correction'
                    AND correction_resolution IN ('automatic', 'manual')
                )
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_constraint
        WHERE conname = 'umkm_submissions_correction_applied_check'
          AND conrelid = 'public.umkm_submissions'::regclass
    ) THEN
        ALTER TABLE public.umkm_submissions
            ADD CONSTRAINT umkm_submissions_correction_applied_check
            CHECK (
                correction_applied_at IS NULL
                OR (
                    submission_type = 'correction'
                    AND status = 'approved'
                    AND correction_resolution = 'automatic'
                )
            );
    END IF;
END;
$migration$;

COMMENT ON COLUMN public.umkm_submissions.correction_resolution IS
    'Admin decision for an approved correction: automatic uses the P2 catalog service; manual leaves the catalog update to Admin.';
COMMENT ON COLUMN public.umkm_submissions.correction_applied_at IS
    'Timestamp when all supported automatic correction fields were applied through the P2 catalog service.';

-- The old single-argument RPC allowed a submission to be resubmitted without
-- atomically replacing the corrected details. The new RPC updates the latest
-- version and changes status in one database transaction.
REVOKE ALL ON FUNCTION public.resubmit_umkm_submission(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.resubmit_umkm_submission_with_details(
    p_submission_id UUID,
    p_details JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_submission public.umkm_submissions%ROWTYPE;
    v_item JSONB;
    v_sort_order INTEGER;
    v_item_count INTEGER := 0;
    v_starts_at TIMESTAMPTZ;
    v_resubmitted_at TIMESTAMPTZ := pg_catalog.now();
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    IF public.is_admin()
       OR NOT EXISTS (
            SELECT 1
            FROM public.user_roles AS user_role
            WHERE user_role.user_id = v_user_id
              AND user_role.role = 'user'
       ) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Applicant user role required';
    END IF;

    SELECT *
    INTO v_submission
    FROM public.umkm_submissions AS submission
    WHERE submission.id = p_submission_id
      AND submission.applicant_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Submission not found';
    END IF;

    IF v_submission.status NOT IN ('revision_requested', 'rejected') THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Submission cannot be resubmitted in its current status';
    END IF;

    IF pg_catalog.jsonb_typeof(p_details) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Submission details must be an object';
    END IF;

    IF v_submission.submission_type = 'claim' THEN
        IF pg_catalog.length(pg_catalog.btrim(COALESCE(p_details ->> 'applicantFullName', ''))) = 0
           OR pg_catalog.length(pg_catalog.btrim(COALESCE(p_details ->> 'applicantPhone', ''))) = 0
           OR pg_catalog.length(pg_catalog.btrim(COALESCE(p_details ->> 'businessRelationship', ''))) = 0 THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Required claim fields are missing';
        END IF;

        UPDATE public.claim_submission_details
        SET applicant_full_name = pg_catalog.btrim(p_details ->> 'applicantFullName'),
            applicant_phone = pg_catalog.btrim(p_details ->> 'applicantPhone'),
            business_relationship = pg_catalog.btrim(p_details ->> 'businessRelationship'),
            social_media_url = NULLIF(pg_catalog.btrim(COALESCE(p_details ->> 'socialMediaUrl', '')), ''),
            official_contact = NULLIF(pg_catalog.btrim(COALESCE(p_details ->> 'officialContact', '')), ''),
            additional_information = NULLIF(pg_catalog.btrim(COALESCE(p_details ->> 'additionalInformation', '')), ''),
            updated_at = v_resubmitted_at
        WHERE submission_id = p_submission_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Claim details are missing';
        END IF;

    ELSIF v_submission.submission_type = 'correction' THEN
        IF pg_catalog.jsonb_typeof(p_details -> 'items') IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Correction items must be an array';
        END IF;

        IF pg_catalog.jsonb_array_length(p_details -> 'items') = 0 THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'At least one correction item is required';
        END IF;

        UPDATE public.correction_submission_details
        SET additional_information = NULLIF(pg_catalog.btrim(COALESCE(p_details ->> 'additionalInformation', '')), ''),
            updated_at = v_resubmitted_at
        WHERE submission_id = p_submission_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Correction details are missing';
        END IF;

        DELETE FROM public.correction_submission_items
        WHERE correction_submission_id = p_submission_id;

        FOR v_item IN
            SELECT item.value
            FROM pg_catalog.jsonb_array_elements(p_details -> 'items') AS item(value)
        LOOP
            IF pg_catalog.jsonb_typeof(v_item) IS DISTINCT FROM 'object'
               OR pg_catalog.length(pg_catalog.btrim(COALESCE(v_item ->> 'fieldKey', ''))) = 0
               OR pg_catalog.length(pg_catalog.btrim(COALESCE(v_item ->> 'fieldLabel', ''))) = 0
               OR pg_catalog.length(pg_catalog.btrim(COALESCE(v_item ->> 'proposedValue', ''))) = 0
               OR pg_catalog.length(pg_catalog.btrim(COALESCE(v_item ->> 'reason', ''))) = 0 THEN
                RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Correction item is missing a required field';
            END IF;

            IF NULLIF(v_item ->> 'sortOrder', '') IS NOT NULL
               AND (v_item ->> 'sortOrder') !~ '^[0-9]+$' THEN
                RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Correction sortOrder must be a non-negative integer';
            END IF;

            v_sort_order := COALESCE(
                NULLIF(v_item ->> 'sortOrder', '')::INTEGER,
                v_item_count
            );

            INSERT INTO public.correction_submission_items (
                correction_submission_id,
                field_key,
                field_label,
                current_value,
                proposed_value,
                reason,
                sort_order
            )
            VALUES (
                p_submission_id,
                pg_catalog.btrim(v_item ->> 'fieldKey'),
                pg_catalog.btrim(v_item ->> 'fieldLabel'),
                NULLIF(pg_catalog.btrim(COALESCE(v_item ->> 'currentValue', '')), ''),
                pg_catalog.btrim(v_item ->> 'proposedValue'),
                pg_catalog.btrim(v_item ->> 'reason'),
                v_sort_order
            );

            v_item_count := v_item_count + 1;
        END LOOP;

    ELSIF v_submission.submission_type = 'promotion' THEN
        IF pg_catalog.length(pg_catalog.btrim(COALESCE(p_details ->> 'promotionTitle', ''))) = 0
           OR pg_catalog.length(pg_catalog.btrim(COALESCE(p_details ->> 'startsAt', ''))) = 0 THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Required promotion fields are missing';
        END IF;

        BEGIN
            v_starts_at := (p_details ->> 'startsAt')::TIMESTAMPTZ;
        EXCEPTION
            WHEN invalid_datetime_format OR datetime_field_overflow THEN
                RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Promotion startsAt must be a valid timestamp';
        END;

        UPDATE public.promotion_submission_details
        SET promotion_title = pg_catalog.btrim(p_details ->> 'promotionTitle'),
            promotion_description = NULLIF(pg_catalog.btrim(COALESCE(p_details ->> 'promotionDescription', '')), ''),
            starts_at = v_starts_at,
            updated_at = v_resubmitted_at
        WHERE submission_id = p_submission_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = '23503', MESSAGE = 'Promotion details are missing';
        END IF;
    END IF;

    UPDATE public.umkm_submissions
    SET status = 'pending_approval',
        revision_number = revision_number + 1,
        submitted_at = v_resubmitted_at,
        resubmitted_at = v_resubmitted_at,
        updated_at = v_resubmitted_at
    WHERE id = p_submission_id
    RETURNING * INTO v_submission;

    RETURN pg_catalog.jsonb_build_object(
        'id', v_submission.id,
        'type', v_submission.submission_type,
        'status', v_submission.status,
        'revisionNumber', v_submission.revision_number,
        'submittedAt', v_submission.submitted_at,
        'resubmittedAt', v_submission.resubmitted_at
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.resubmit_umkm_submission_with_details(UUID, JSONB)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resubmit_umkm_submission_with_details(UUID, JSONB)
    TO authenticated;

-- Cancellation is allowed for any applicant-owned promotion submission that
-- has not yet been approved, including Ditunda/Rejected submissions.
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

    IF public.is_admin()
       OR NOT EXISTS (
            SELECT 1
            FROM public.user_roles AS user_role
            WHERE user_role.user_id = v_user_id
              AND user_role.role = 'user'
       ) THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Applicant user role required';
    END IF;

    IF pg_catalog.length(pg_catalog.btrim(COALESCE(p_cancel_reason, ''))) = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cancellation reason is required';
    END IF;

    IF pg_catalog.length(pg_catalog.btrim(p_cancel_reason)) > 1000 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Cancellation reason must not exceed 1000 characters';
    END IF;

    UPDATE public.umkm_submissions AS submission
    SET status = 'cancelled',
        cancelled_at = pg_catalog.now(),
        cancel_reason = pg_catalog.btrim(p_cancel_reason),
        updated_at = pg_catalog.now()
    WHERE submission.id = p_submission_id
      AND submission.applicant_id = v_user_id
      AND submission.submission_type = 'promotion'
      AND submission.status IN ('pending_approval', 'revision_requested', 'rejected')
    RETURNING submission.* INTO v_submission;

    IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Promotion submission not found or already approved';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
        'id', v_submission.id,
        'status', v_submission.status,
        'cancelledAt', v_submission.cancelled_at,
        'cancelReason', v_submission.cancel_reason
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_umkm_promotion_submission(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_umkm_promotion_submission(UUID, TEXT) TO authenticated;

-- Admin review is atomic: transition, correction mode, and review history are
-- stored together. The notification trigger on submission_reviews emits the
-- applicant in-app event exactly once per review row.
DROP FUNCTION IF EXISTS public.review_umkm_submission(UUID, TEXT, TEXT, BOOLEAN);

CREATE OR REPLACE FUNCTION public.review_umkm_submission(
    p_submission_id UUID,
    p_action TEXT,
    p_note TEXT DEFAULT NULL,
    p_visible_to_applicant BOOLEAN DEFAULT TRUE,
    p_correction_resolution TEXT DEFAULT NULL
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
    v_reviewed_at TIMESTAMPTZ := pg_catalog.now();
BEGIN
    IF v_admin_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Admin role required';
    END IF;

    IF p_action IS NULL OR p_action NOT IN ('approve', 'reject', 'request_revision') THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid review action';
    END IF;

    IF p_action IN ('reject', 'request_revision')
       AND pg_catalog.length(pg_catalog.btrim(COALESCE(p_note, ''))) = 0 THEN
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

    IF v_submission.submission_type = 'correction' AND p_action = 'approve' THEN
        IF p_correction_resolution IS NULL OR p_correction_resolution NOT IN ('automatic', 'manual') THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Correction approval requires an application mode';
        END IF;
    ELSIF p_correction_resolution IS NOT NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Correction application mode is only valid for approved corrections';
    END IF;

    v_next_status := CASE p_action
        WHEN 'approve' THEN 'approved'
        WHEN 'reject' THEN 'rejected'
        WHEN 'request_revision' THEN 'revision_requested'
    END;

    UPDATE public.umkm_submissions AS submission
    SET status = v_next_status,
        correction_resolution = CASE
            WHEN submission.submission_type = 'correction' AND p_action = 'approve'
                THEN p_correction_resolution
            ELSE NULL
        END,
        correction_applied_at = NULL,
        updated_at = v_reviewed_at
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
        NULLIF(pg_catalog.btrim(COALESCE(p_note, '')), ''),
        v_admin_id,
        COALESCE(p_visible_to_applicant, TRUE),
        v_reviewed_at
    )
    RETURNING id INTO v_review_id;

    RETURN pg_catalog.jsonb_build_object(
        'submissionId', p_submission_id,
        'status', v_next_status,
        'reviewId', v_review_id,
        'reviewedAt', v_reviewed_at,
        'correctionResolution', CASE
            WHEN v_submission.submission_type = 'correction' AND p_action = 'approve'
                THEN p_correction_resolution
            ELSE NULL
        END
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.review_umkm_submission(UUID, TEXT, TEXT, BOOLEAN, TEXT)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_umkm_submission(UUID, TEXT, TEXT, BOOLEAN, TEXT)
    TO authenticated;

-- Marking is deliberately separate from catalog mutation. If a request fails
-- after P2's idempotent update succeeds, Admin can safely retry the same patch.
CREATE OR REPLACE FUNCTION public.mark_umkm_correction_submission_applied(
    p_submission_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_admin_id UUID := auth.uid();
    v_submission public.umkm_submissions%ROWTYPE;
    v_applied_at TIMESTAMPTZ;
BEGIN
    IF v_admin_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'Authentication required';
    END IF;

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Admin role required';
    END IF;

    SELECT *
    INTO v_submission
    FROM public.umkm_submissions AS submission
    WHERE submission.id = p_submission_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_submission.submission_type <> 'correction'
       OR v_submission.status <> 'approved'
       OR v_submission.correction_resolution <> 'automatic' THEN
        RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'Submission is not awaiting automatic correction completion';
    END IF;

    v_applied_at := COALESCE(v_submission.correction_applied_at, pg_catalog.now());

    UPDATE public.umkm_submissions
    SET correction_applied_at = v_applied_at,
        updated_at = pg_catalog.now()
    WHERE id = p_submission_id
      AND correction_applied_at IS NULL;

    RETURN pg_catalog.jsonb_build_object(
        'submissionId', p_submission_id,
        'correctionAppliedAt', v_applied_at
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_umkm_correction_submission_applied(UUID)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_umkm_correction_submission_applied(UUID) TO authenticated;

-- Enforce the same attachment constraints in Supabase Storage itself, not
-- only in the multipart API handler.
UPDATE storage.buckets
SET public = FALSE,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['application/pdf', 'image/jpeg', 'image/png']::TEXT[]
WHERE id = 'umkm-submission-attachments';

COMMIT;

-- ================================================================
-- END MIGRATION
-- ================================================================
