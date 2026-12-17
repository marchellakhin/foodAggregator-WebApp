-- =====================================================
-- 024. RESTAURANT RATING AND OPENING HOURS
-- Adds public display metadata to restaurants and backfills the
-- seeded restaurants by their existing UUIDs. Safe to re-run.
-- =====================================================

BEGIN;

ALTER TABLE public.restaurants
    ADD COLUMN IF NOT EXISTS rating NUMERIC(2,1),
    ADD COLUMN IF NOT EXISTS opening_hours JSONB;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'restaurants_rating_check'
          AND conrelid = 'public.restaurants'::regclass
    ) THEN
        ALTER TABLE public.restaurants
            ADD CONSTRAINT restaurants_rating_check
            CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5));
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'restaurants_opening_hours_check'
          AND conrelid = 'public.restaurants'::regclass
    ) THEN
        ALTER TABLE public.restaurants
            ADD CONSTRAINT restaurants_opening_hours_check
            CHECK (
                opening_hours IS NULL
                OR jsonb_typeof(opening_hours) = 'object'
            );
    END IF;
END;
$$;

COMMENT ON COLUMN public.restaurants.rating IS
    'Public restaurant rating from 0.0 to 5.0. NULL means unavailable.';

COMMENT ON COLUMN public.restaurants.opening_hours IS
    'Weekly schedule keyed by lowercase English day (monday..sunday). Each day is an array of {"open":"HH:MM","close":"HH:MM"} intervals; an empty array means closed. NULL means unavailable.';

UPDATE public.restaurants AS restaurant
SET
    rating = seeded.rating,
    opening_hours = seeded.opening_hours
FROM (
    VALUES
        (
            '11111111-1111-4111-8111-111111111101'::UUID,
            4.8::NUMERIC(2,1),
            '{"monday":[{"open":"10:00","close":"21:30"}],"tuesday":[{"open":"10:00","close":"21:30"}],"wednesday":[{"open":"10:00","close":"21:30"}],"thursday":[{"open":"10:00","close":"21:30"}],"friday":[{"open":"10:00","close":"21:30"}],"saturday":[{"open":"10:00","close":"21:30"}],"sunday":[{"open":"10:00","close":"20:00"}]}'::JSONB
        ),
        (
            '11111111-1111-4111-8111-111111111102'::UUID,
            4.6::NUMERIC(2,1),
            '{"monday":[{"open":"08:00","close":"22:00"}],"tuesday":[{"open":"08:00","close":"22:00"}],"wednesday":[{"open":"08:00","close":"22:00"}],"thursday":[{"open":"08:00","close":"22:00"}],"friday":[{"open":"08:00","close":"22:00"}],"saturday":[{"open":"08:00","close":"22:00"}],"sunday":[{"open":"08:00","close":"21:00"}]}'::JSONB
        ),
        (
            '11111111-1111-4111-8111-111111111103'::UUID,
            4.7::NUMERIC(2,1),
            '{"monday":[],"tuesday":[{"open":"10:00","close":"21:00"}],"wednesday":[{"open":"10:00","close":"21:00"}],"thursday":[{"open":"10:00","close":"21:00"}],"friday":[{"open":"10:00","close":"21:00"}],"saturday":[{"open":"10:00","close":"21:00"}],"sunday":[{"open":"10:00","close":"21:00"}]}'::JSONB
        ),
        (
            '11111111-1111-4111-8111-111111111104'::UUID,
            4.8::NUMERIC(2,1),
            '{"monday":[{"open":"06:30","close":"21:00"}],"tuesday":[{"open":"06:30","close":"21:00"}],"wednesday":[{"open":"06:30","close":"21:00"}],"thursday":[{"open":"06:30","close":"21:00"}],"friday":[{"open":"06:30","close":"11:30"},{"open":"13:00","close":"21:00"}],"saturday":[{"open":"06:30","close":"21:00"}],"sunday":[{"open":"06:30","close":"21:00"}]}'::JSONB
        ),
        (
            '11111111-1111-4111-8111-111111111105'::UUID,
            4.9::NUMERIC(2,1),
            '{"monday":[{"open":"09:00","close":"20:30"}],"tuesday":[{"open":"09:00","close":"20:30"}],"wednesday":[{"open":"09:00","close":"20:30"}],"thursday":[{"open":"09:00","close":"20:30"}],"friday":[{"open":"09:00","close":"20:30"}],"saturday":[{"open":"09:00","close":"20:30"}],"sunday":[{"open":"09:00","close":"18:00"}]}'::JSONB
        ),
        (
            '11111111-1111-4111-8111-111111111106'::UUID,
            4.5::NUMERIC(2,1),
            '{"monday":[{"open":"07:00","close":"22:00"}],"tuesday":[{"open":"07:00","close":"22:00"}],"wednesday":[{"open":"07:00","close":"22:00"}],"thursday":[{"open":"07:00","close":"22:00"}],"friday":[{"open":"07:00","close":"22:00"}],"saturday":[{"open":"07:00","close":"22:00"}],"sunday":[{"open":"07:00","close":"20:00"}]}'::JSONB
        ),
        (
            '11111111-1111-4111-8111-111111111107'::UUID,
            4.7::NUMERIC(2,1),
            '{"monday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"tuesday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"wednesday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"thursday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"friday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"saturday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"sunday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"21:00"}]}'::JSONB
        ),
        (
            '11111111-1111-4111-8111-111111111108'::UUID,
            4.8::NUMERIC(2,1),
            '{"monday":[{"open":"06:00","close":"21:00"}],"tuesday":[{"open":"06:00","close":"21:00"}],"wednesday":[{"open":"06:00","close":"21:00"}],"thursday":[{"open":"06:00","close":"21:00"}],"friday":[{"open":"06:00","close":"21:00"}],"saturday":[{"open":"06:00","close":"21:00"}],"sunday":[{"open":"06:00","close":"15:00"}]}'::JSONB
        ),
        (
            '11111111-1111-4111-8111-111111111109'::UUID,
            4.9::NUMERIC(2,1),
            '{"monday":[{"open":"08:00","close":"22:00"}],"tuesday":[{"open":"08:00","close":"22:00"}],"wednesday":[{"open":"08:00","close":"22:00"}],"thursday":[{"open":"08:00","close":"22:00"}],"friday":[{"open":"08:00","close":"23:00"}],"saturday":[{"open":"08:00","close":"23:00"}],"sunday":[{"open":"09:00","close":"21:00"}]}'::JSONB
        ),
        (
            '11111111-1111-4111-8111-111111111110'::UUID,
            4.6::NUMERIC(2,1),
            '{"monday":[],"tuesday":[{"open":"07:30","close":"20:00"}],"wednesday":[{"open":"07:30","close":"20:00"}],"thursday":[{"open":"07:30","close":"20:00"}],"friday":[{"open":"07:30","close":"20:00"}],"saturday":[{"open":"07:00","close":"21:00"}],"sunday":[{"open":"07:00","close":"21:00"}]}'::JSONB
        )
) AS seeded(id, rating, opening_hours)
WHERE restaurant.id = seeded.id;

COMMIT;
