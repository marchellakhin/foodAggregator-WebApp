-- =====================================================
-- RASORA WEB APP
-- SPRINT 2 - CATALOG SOFT DELETE + ATOMIC IMPORT
-- P2: minimum schema additions for admin catalog
-- =====================================================
-- IMPORTANT
-- - Do not run automatically. Apply manually in Supabase SQL Editor.
-- - Safe to re-run (idempotent where possible).
-- - Does not delete data, tables, or P3 RPCs.
-- - Adds is_active to categories, variant_groups, and variant_options so
--   Admin delete can be a soft delete for entities with relations.
-- - Adds an atomic import commit RPC. If one row fails, the whole call is
--   rolled back by PostgreSQL.
-- =====================================================

BEGIN;

-- =====================================================
-- 1. SOFT DELETE COLUMNS
-- =====================================================

ALTER TABLE public.categories
ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.variant_groups
ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.variant_options
ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_categories_is_active
ON public.categories (is_active);

CREATE INDEX IF NOT EXISTS idx_variant_groups_is_active
ON public.variant_groups (is_active);

CREATE INDEX IF NOT EXISTS idx_variant_options_is_active
ON public.variant_options (is_active);

-- =====================================================
-- 2. RESTAURANT SLUG HELPER
-- Generates a unique slug for import-created restaurants.
-- =====================================================

CREATE OR REPLACE FUNCTION public.rasora_next_restaurant_slug(p_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_base TEXT;
    v_candidate TEXT;
    v_suffix INTEGER := 2;
BEGIN
    v_base := trim(
        both '-' FROM regexp_replace(
            lower(btrim(COALESCE(p_name, ''))),
            '[^a-z0-9]+',
            '-',
            'g'
        )
    );

    IF v_base = '' THEN
        v_base := 'restaurant';
    END IF;

    v_candidate := v_base;

    WHILE EXISTS (
        SELECT 1 FROM public.restaurants WHERE slug = v_candidate
    ) LOOP
        v_candidate := v_base || '-' || v_suffix;
        v_suffix := v_suffix + 1;
    END LOOP;

    RETURN v_candidate;
END;
$$;

REVOKE ALL ON FUNCTION public.rasora_next_restaurant_slug(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rasora_next_restaurant_slug(TEXT) TO authenticated;

-- =====================================================
-- 3. ATOMIC CATALOG IMPORT COMMIT
-- Input rows are produced by the P2 preview/commit builder:
--   [
--     {
--       "rowNumber": 2,
--       "restaurantKey": "new:...",
--       "restaurant": { "action": "create|update", "id": null,
--                       "name": "...", "address": "...",
--                       "description": "...", "imageUrl": "...",
--                       "isActive": true, "patch": {} },
--       "category": { "id": null, "name": "...", "description": "..." } | null,
--       "product": { "action": "create|update", "id": null,
--                    "name": "...", "description": "...",
--                    "imageUrl": "...", "isActive": true, "patch": {} },
--       "offers": [
--         { "platformCode": "gofood", "externalProductId": "...",
--           "productUrl": null, "isActive": true, "patch": {},
--           "price": 25000, "currency": "IDR",
--           "availability": "available", "sourceType": "import" }
--       ]
--     }
--   ]
--
-- Price and availability are always appended as new history rows. Existing
-- history is never overwritten or deleted.
-- =====================================================

CREATE OR REPLACE FUNCTION public.commit_catalog_import(
    p_rows JSONB,
    p_mode TEXT DEFAULT 'valid_only'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_row JSONB;
    v_restaurant JSONB;
    v_restaurant_patch JSONB;
    v_product JSONB;
    v_product_patch JSONB;
    v_category JSONB;
    v_offer JSONB;
    v_offer_patch JSONB;

    v_restaurant_key TEXT;
    v_restaurant_action TEXT;
    v_restaurant_id UUID;
    v_category_id UUID;
    v_category_name TEXT;
    v_product_id UUID;
    v_product_action TEXT;
    v_platform_id BIGINT;
    v_offer_id UUID;
    v_slug TEXT;

    v_created_restaurants INTEGER := 0;
    v_updated_restaurants INTEGER := 0;
    v_created_categories INTEGER := 0;
    v_created_products INTEGER := 0;
    v_updated_products INTEGER := 0;
    v_created_offers INTEGER := 0;
    v_updated_offers INTEGER := 0;
    v_price_records INTEGER := 0;
    v_availability_records INTEGER := 0;
BEGIN
    IF p_mode NOT IN ('valid_only', 'all_or_nothing') THEN
        RAISE EXCEPTION 'INVALID_IMPORT_MODE'
            USING ERRCODE = '22023';
    END IF;

    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'FORBIDDEN'
            USING ERRCODE = '42501';
    END IF;

    IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
        RAISE EXCEPTION 'p_rows must be a JSON array'
            USING ERRCODE = '22023';
    END IF;

    CREATE TEMP TABLE IF NOT EXISTS _rasora_import_restaurant_map (
        restaurant_key TEXT PRIMARY KEY,
        restaurant_id UUID NOT NULL
    ) ON COMMIT DROP;

    TRUNCATE _rasora_import_restaurant_map;

    FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
        v_restaurant := v_row -> 'restaurant';

        IF v_restaurant IS NULL OR jsonb_typeof(v_restaurant) <> 'object' THEN
            RAISE EXCEPTION 'restaurant payload is required'
                USING ERRCODE = '22023';
        END IF;

        v_restaurant_key := COALESCE(v_row ->> 'restaurantKey', v_restaurant ->> 'id');
        v_restaurant_action := COALESCE(v_restaurant ->> 'action', 'create');

        IF v_restaurant_key IS NULL OR v_restaurant_key = '' THEN
            RAISE EXCEPTION 'restaurantKey is required'
                USING ERRCODE = '22023';
        END IF;

        IF v_restaurant_action NOT IN ('create', 'update') THEN
            RAISE EXCEPTION 'invalid restaurant action'
                USING ERRCODE = '22023';
        END IF;

        v_restaurant_id := NULL;

        SELECT restaurant_id
        INTO v_restaurant_id
        FROM _rasora_import_restaurant_map
        WHERE restaurant_key = v_restaurant_key;

        IF v_restaurant_id IS NULL THEN
            IF v_restaurant_action = 'update' THEN
                v_restaurant_id := (v_restaurant ->> 'id')::UUID;

                IF v_restaurant_id IS NULL OR NOT EXISTS (
                    SELECT 1 FROM public.restaurants WHERE id = v_restaurant_id
                ) THEN
                    RAISE EXCEPTION 'restaurant not found'
                        USING ERRCODE = 'P0002';
                END IF;

                v_restaurant_patch := COALESCE(
                    v_restaurant -> 'patch',
                    '{}'::JSONB
                );

                UPDATE public.restaurants
                SET
                    name = CASE
                        WHEN v_restaurant_patch ? 'name'
                        THEN v_restaurant_patch ->> 'name'
                        ELSE name
                    END,
                    address = CASE
                        WHEN v_restaurant_patch ? 'address'
                        THEN v_restaurant_patch ->> 'address'
                        ELSE address
                    END,
                    description = CASE
                        WHEN v_restaurant_patch ? 'description'
                        THEN v_restaurant_patch ->> 'description'
                        ELSE description
                    END,
                    image_url = CASE
                        WHEN v_restaurant_patch ? 'imageUrl'
                        THEN v_restaurant_patch ->> 'imageUrl'
                        ELSE image_url
                    END,
                    is_active = CASE
                        WHEN v_restaurant_patch ? 'isActive'
                        THEN (v_restaurant_patch ->> 'isActive')::BOOLEAN
                        ELSE is_active
                    END,
                    updated_at = NOW()
                WHERE id = v_restaurant_id;

                v_updated_restaurants := v_updated_restaurants + 1;
            ELSE
                v_slug := public.rasora_next_restaurant_slug(
                    v_restaurant ->> 'name'
                );

                INSERT INTO public.restaurants (
                    name,
                    slug,
                    description,
                    address,
                    image_url,
                    is_active
                )
                VALUES (
                    v_restaurant ->> 'name',
                    v_slug,
                    v_restaurant ->> 'description',
                    v_restaurant ->> 'address',
                    v_restaurant ->> 'imageUrl',
                    COALESCE(
                        (v_restaurant ->> 'isActive')::BOOLEAN,
                        TRUE
                    )
                )
                RETURNING id INTO v_restaurant_id;

                v_created_restaurants := v_created_restaurants + 1;
            END IF;

            INSERT INTO _rasora_import_restaurant_map (
                restaurant_key,
                restaurant_id
            )
            VALUES (v_restaurant_key, v_restaurant_id);
        ELSIF v_restaurant_action = 'update' THEN
            -- Baris berikutnya untuk restoran yang sama tetap boleh membawa
            -- patch parsial yang berbeda.
            v_restaurant_patch := COALESCE(
                v_restaurant -> 'patch',
                '{}'::JSONB
            );

            IF v_restaurant_patch <> '{}'::JSONB THEN
                UPDATE public.restaurants
                SET
                    name = CASE
                        WHEN v_restaurant_patch ? 'name'
                        THEN v_restaurant_patch ->> 'name'
                        ELSE name
                    END,
                    address = CASE
                        WHEN v_restaurant_patch ? 'address'
                        THEN v_restaurant_patch ->> 'address'
                        ELSE address
                    END,
                    description = CASE
                        WHEN v_restaurant_patch ? 'description'
                        THEN v_restaurant_patch ->> 'description'
                        ELSE description
                    END,
                    image_url = CASE
                        WHEN v_restaurant_patch ? 'imageUrl'
                        THEN v_restaurant_patch ->> 'imageUrl'
                        ELSE image_url
                    END,
                    is_active = CASE
                        WHEN v_restaurant_patch ? 'isActive'
                        THEN (v_restaurant_patch ->> 'isActive')::BOOLEAN
                        ELSE is_active
                    END,
                    updated_at = NOW()
                WHERE id = v_restaurant_id;
            END IF;
        END IF;

        -- =================================================
        -- CATEGORY
        -- =================================================

        v_category := v_row -> 'category';
        v_category_id := NULL;

        IF v_category IS NOT NULL
           AND jsonb_typeof(v_category) = 'object'
           AND COALESCE(v_category ->> 'name', '') <> '' THEN
            v_category_name := v_category ->> 'name';

            SELECT id
            INTO v_category_id
            FROM public.categories
            WHERE lower(name) = lower(v_category_name)
            LIMIT 1;

            IF v_category_id IS NULL THEN
                INSERT INTO public.categories (name, description)
                VALUES (
                    v_category_name,
                    v_category ->> 'description'
                )
                RETURNING id INTO v_category_id;

                v_created_categories := v_created_categories + 1;
            END IF;
        END IF;

        -- =================================================
        -- PRODUCT
        -- =================================================

        v_product := v_row -> 'product';

        IF v_product IS NOT NULL AND jsonb_typeof(v_product) = 'object' THEN
            v_product_action := COALESCE(v_product ->> 'action', 'create');

            IF v_product_action = 'update' THEN
                v_product_id := (v_product ->> 'id')::UUID;

                IF v_product_id IS NULL OR NOT EXISTS (
                    SELECT 1
                    FROM public.products
                    WHERE id = v_product_id
                      AND restaurant_id = v_restaurant_id
                ) THEN
                    RAISE EXCEPTION 'product not found in restaurant'
                        USING ERRCODE = 'P0002';
                END IF;

                v_product_patch := COALESCE(
                    v_product -> 'patch',
                    '{}'::JSONB
                );

                UPDATE public.products
                SET
                    name = CASE
                        WHEN v_product_patch ? 'name'
                        THEN v_product_patch ->> 'name'
                        ELSE name
                    END,
                    description = CASE
                        WHEN v_product_patch ? 'description'
                        THEN v_product_patch ->> 'description'
                        ELSE description
                    END,
                    image_url = CASE
                        WHEN v_product_patch ? 'imageUrl'
                        THEN v_product_patch ->> 'imageUrl'
                        ELSE image_url
                    END,
                    is_active = CASE
                        WHEN v_product_patch ? 'isActive'
                        THEN (v_product_patch ->> 'isActive')::BOOLEAN
                        ELSE is_active
                    END,
                    category_id = CASE
                        WHEN v_category_id IS NOT NULL
                        THEN v_category_id
                        ELSE category_id
                    END,
                    updated_at = NOW()
                WHERE id = v_product_id;

                v_updated_products := v_updated_products + 1;
            ELSIF v_product_action = 'create' THEN
                INSERT INTO public.products (
                    restaurant_id,
                    category_id,
                    name,
                    description,
                    image_url,
                    is_active
                )
                VALUES (
                    v_restaurant_id,
                    v_category_id,
                    v_product ->> 'name',
                    v_product ->> 'description',
                    v_product ->> 'imageUrl',
                    COALESCE(
                        (v_product ->> 'isActive')::BOOLEAN,
                        TRUE
                    )
                )
                RETURNING id INTO v_product_id;

                v_created_products := v_created_products + 1;
            ELSE
                RAISE EXCEPTION 'invalid product action'
                    USING ERRCODE = '22023';
            END IF;

            -- =============================================
            -- PLATFORM OFFERS + APPEND-ONLY HISTORY
            -- =============================================

            FOR v_offer IN
                SELECT value
                FROM jsonb_array_elements(
                    COALESCE(v_row -> 'offers', '[]'::JSONB)
                )
            LOOP
                SELECT id
                INTO v_platform_id
                FROM public.platforms
                WHERE code = v_offer ->> 'platformCode';

                IF v_platform_id IS NULL THEN
                    RAISE EXCEPTION 'platform not found'
                        USING ERRCODE = 'P0002';
                END IF;

                SELECT id
                INTO v_offer_id
                FROM public.platform_offers
                WHERE product_id = v_product_id
                  AND platform_id = v_platform_id;

                IF v_offer_id IS NULL THEN
                    INSERT INTO public.platform_offers (
                        product_id,
                        platform_id,
                        external_product_id,
                        product_url,
                        is_active
                    )
                    VALUES (
                        v_product_id,
                        v_platform_id,
                        v_offer ->> 'externalProductId',
                        v_offer ->> 'productUrl',
                        COALESCE(
                            (v_offer ->> 'isActive')::BOOLEAN,
                            TRUE
                        )
                    )
                    RETURNING id INTO v_offer_id;

                    v_created_offers := v_created_offers + 1;
                ELSE
                    v_offer_patch := COALESCE(
                        v_offer -> 'patch',
                        '{}'::JSONB
                    );

                    IF v_offer_patch <> '{}'::JSONB THEN
                        UPDATE public.platform_offers
                        SET
                            external_product_id = CASE
                                WHEN v_offer_patch ? 'externalProductId'
                                THEN v_offer_patch ->> 'externalProductId'
                                ELSE external_product_id
                            END,
                            product_url = CASE
                                WHEN v_offer_patch ? 'productUrl'
                                THEN v_offer_patch ->> 'productUrl'
                                ELSE product_url
                            END,
                            is_active = CASE
                                WHEN v_offer_patch ? 'isActive'
                                THEN (v_offer_patch ->> 'isActive')::BOOLEAN
                                ELSE is_active
                            END,
                            updated_at = NOW()
                        WHERE id = v_offer_id;

                        v_updated_offers := v_updated_offers + 1;
                    END IF;
                END IF;

                IF NULLIF(v_offer ->> 'price', '') IS NOT NULL THEN
                    INSERT INTO public.platform_offer_prices (
                        offer_id,
                        price,
                        currency,
                        source_type,
                        recorded_at
                    )
                    VALUES (
                        v_offer_id,
                        (v_offer ->> 'price')::NUMERIC,
                        COALESCE(v_offer ->> 'currency', 'IDR'),
                        COALESCE(v_offer ->> 'sourceType', 'import'),
                        NOW()
                    );

                    v_price_records := v_price_records + 1;
                END IF;

                IF NULLIF(v_offer ->> 'availability', '') IS NOT NULL THEN
                    INSERT INTO public.platform_offer_availability (
                        offer_id,
                        status,
                        source_type,
                        recorded_at
                    )
                    VALUES (
                        v_offer_id,
                        v_offer ->> 'availability',
                        COALESCE(v_offer ->> 'sourceType', 'import'),
                        NOW()
                    );

                    v_availability_records :=
                        v_availability_records + 1;
                END IF;
            END LOOP;
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'createdRestaurants', v_created_restaurants,
        'updatedRestaurants', v_updated_restaurants,
        'createdCategories', v_created_categories,
        'createdProducts', v_created_products,
        'updatedProducts', v_updated_products,
        'createdOffers', v_created_offers,
        'updatedOffers', v_updated_offers,
        'priceRecords', v_price_records,
        'availabilityRecords', v_availability_records,
        'processedRows', jsonb_array_length(p_rows)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.commit_catalog_import(JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.commit_catalog_import(JSONB, TEXT)
TO authenticated;

COMMENT ON FUNCTION public.commit_catalog_import(JSONB, TEXT) IS
'Atomically commits validated Rasora catalog import rows. Admin only via is_admin().';

COMMIT;
