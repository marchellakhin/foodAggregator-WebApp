-- P4 catalog image storage.
-- The existing restaurants.image_url and products.image_url fields are reused.
-- This migration only provisions the public catalog image bucket and Admin
-- write policies. It does not alter catalog table schema.

INSERT INTO storage.buckets (id, name, public)
VALUES (
    'catalog-images',
    'catalog-images',
    TRUE
)
ON CONFLICT (id) DO UPDATE
SET public = TRUE;

DROP POLICY IF EXISTS "P4 admins upload catalog images"
ON storage.objects;

CREATE POLICY "P4 admins upload catalog images"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
    bucket_id = 'catalog-images'
    AND public.is_admin()
);

DROP POLICY IF EXISTS "P4 admins update catalog images"
ON storage.objects;

CREATE POLICY "P4 admins update catalog images"
ON storage.objects FOR UPDATE TO authenticated
USING (
    bucket_id = 'catalog-images'
    AND public.is_admin()
)
WITH CHECK (
    bucket_id = 'catalog-images'
    AND public.is_admin()
);

DROP POLICY IF EXISTS "P4 admins delete catalog images"
ON storage.objects;

CREATE POLICY "P4 admins delete catalog images"
ON storage.objects FOR DELETE TO authenticated
USING (
    bucket_id = 'catalog-images'
    AND public.is_admin()
);
