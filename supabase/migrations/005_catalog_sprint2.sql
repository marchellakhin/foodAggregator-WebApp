-- =====================================================
-- Bite N Byte WEB APP
-- SPRINT 2 - CATALOG FOUNDATION
-- P2: RESTAURANT SLUG
-- =====================================================

BEGIN;

-- 1. Add slug column without removing existing data.
ALTER TABLE public.restaurants
ADD COLUMN IF NOT EXISTS slug TEXT;

-- 2. Generate slugs for existing restaurants.
-- Duplicate names receive a numeric suffix.
DO $$
DECLARE
    restaurant_record RECORD;
    base_slug TEXT;
    candidate_slug TEXT;
    suffix INTEGER;
BEGIN
    FOR restaurant_record IN
        SELECT id, name
        FROM public.restaurants
        WHERE slug IS NULL
        ORDER BY created_at, id
    LOOP
        base_slug := regexp_replace(
            lower(btrim(restaurant_record.name)),
            '[^a-z0-9]+',
            '-',
            'g'
        );

        base_slug := trim(both '-' FROM base_slug);

        IF base_slug = '' THEN
            base_slug := 'restaurant';
        END IF;

        candidate_slug := base_slug;
        suffix := 2;

        WHILE EXISTS (
            SELECT 1
            FROM public.restaurants
            WHERE slug = candidate_slug
        )
        LOOP
            candidate_slug := base_slug || '-' || suffix;
            suffix := suffix + 1;
        END LOOP;

        UPDATE public.restaurants
        SET slug = candidate_slug
        WHERE id = restaurant_record.id;
    END LOOP;
END;
$$;

-- 3. Make slug mandatory.
ALTER TABLE public.restaurants
ALTER COLUMN slug SET NOT NULL;

-- 4. Ensure every restaurant has a unique slug.
CREATE UNIQUE INDEX IF NOT EXISTS idx_restaurants_slug_unique
ON public.restaurants (slug);

COMMENT ON COLUMN public.restaurants.slug IS
'Unique URL-friendly identifier for restaurant detail pages.';

COMMIT;
