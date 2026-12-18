
-- ================================================================
-- BITE N BYTE WEB APP
-- ATTACHMENT POLICY CLEANUP
-- Depends on: 009_review_resubmission.sql
-- ================================================================

BEGIN;

-- Remove legacy metadata policies that do not enforce version access.
DROP POLICY IF EXISTS "P3 admins read attachment metadata"
    ON public.submission_attachments;

DROP POLICY IF EXISTS "P3 applicants read own attachment metadata"
    ON public.submission_attachments;

DROP POLICY IF EXISTS "P3 applicants add own attachment metadata"
    ON public.submission_attachments;


-- Remove legacy Storage SELECT policies that expose all versions.
DROP POLICY IF EXISTS "P3 admins read UMKM attachments"
    ON storage.objects;

DROP POLICY IF EXISTS "P3 applicants read own UMKM attachments"
    ON storage.objects;


-- Rename the remaining applicant upload policy.
-- Preserve its existing ownership, submission type and status checks.

DROP POLICY IF EXISTS "P3 applicants upload own UMKM attachments"
    ON storage.objects;

DROP POLICY IF EXISTS "applicants upload own UMKM attachments"
    ON storage.objects;

CREATE POLICY "applicants upload own UMKM attachments"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'umkm-submission-attachments'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    AND EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS submission
        WHERE submission.id::TEXT = (storage.foldername(name))[2]
          AND submission.applicant_id = (SELECT auth.uid())
          AND submission.submission_type IN ('claim', 'correction')
          AND submission.status IN (
              'pending_approval',
              'revision_requested',
              'rejected'
          )
    )
);


-- Rename the cleanup policy for unregistered uploads.
-- Only the applicant's own unregistered uploads can be deleted.

DROP POLICY IF EXISTS "P3 applicants delete unregistered UMKM attachment uploads"
    ON storage.objects;

DROP POLICY IF EXISTS "applicants delete unregistered UMKM attachment uploads"
    ON storage.objects;

CREATE POLICY "applicants delete unregistered UMKM attachment uploads"
ON storage.objects
FOR DELETE
TO authenticated
USING (
    bucket_id = 'umkm-submission-attachments'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    AND EXISTS (
        SELECT 1
        FROM public.umkm_submissions AS submission
        WHERE submission.id::TEXT = (storage.foldername(name))[2]
          AND submission.applicant_id = (SELECT auth.uid())
          AND submission.submission_type IN ('claim', 'correction')
    )
    AND NOT EXISTS (
        SELECT 1
        FROM public.submission_attachments AS attachment
        WHERE attachment.bucket_id = objects.bucket_id
          AND attachment.storage_path = objects.name
          AND attachment.uploaded_by = (SELECT auth.uid())
    )
);

COMMIT;

-- ================================================================
-- END ATTACHMENT POLICY CLEANUP
-- ================================================================
