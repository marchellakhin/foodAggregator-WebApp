-- Allow an applicant to clean up an uploaded Storage object only when
-- metadata insertion failed and no submission_attachments row exists.
-- Registered attachment objects cannot be deleted by this policy.

DROP POLICY IF EXISTS "P3 applicants delete unregistered UMKM attachment uploads"
ON storage.objects;

CREATE POLICY "P3 applicants delete unregistered UMKM attachment uploads"
ON storage.objects FOR DELETE TO authenticated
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
        WHERE attachment.bucket_id = storage.objects.bucket_id
          AND attachment.storage_path = storage.objects.name
          AND attachment.uploaded_by = (SELECT auth.uid())
    )
);
