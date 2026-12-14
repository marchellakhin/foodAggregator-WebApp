-- =====================================================
-- BITE N BYTE WEB APP
-- SPRINT 1 - DEVELOPMENT SEED DATA (DEMO ONLY)
-- PostgreSQL / Supabase
-- =====================================================
-- IMPORTANT
-- - ALL rows in this file are FICTIONAL demo data.
-- - These are not real partners, real menus, or real prices.
-- - No real platform URLs, logos, or product photos are used.
-- - platform product URLs and image URLs are intentionally NULL.
-- - Dataset target: 10 restaurants, 6 categories, 40 products,
--   15 variant groups, 35 variant options, and 80 offers/prices/
--   availability (each product linked to GoFood and GrabFood).
-- - Existing demo UUIDs (product 01-04) are preserved; new rows are additive.
-- - This file is idempotent: it uses stable UUIDs and
--   INSERT ... ON CONFLICT (id) DO UPDATE / DO NOTHING.
-- - It does NOT create Auth users or Admin accounts.
-- - Apply only after 001_initial_schema.sql (and P3 migrations
--   if present) have been applied. Never run db reset/db push for
--   this seed.
-- =====================================================

BEGIN;

-- =====================================================
-- 1. PLATFORMS
-- The base migration already inserts GoFood/GrabFood.
-- Re-assert idempotently so this seed can reference them by code.
-- =====================================================

INSERT INTO public.platforms (code, name)
VALUES
    ('gofood', 'GoFood'),
    ('grabfood', 'GrabFood')
ON CONFLICT (code) DO NOTHING;

-- =====================================================
-- 2. CATEGORIES (3)
-- Generic category names; descriptions mark them as demo.
-- =====================================================

INSERT INTO public.categories (id, name, description)
VALUES
    (
        '22222222-2222-4222-8222-222222222201',
        'Makanan Utama',
        'Kategori contoh Bite N Byte untuk data DEMO. Bukan data katalog aktual.'
    ),
    (
        '22222222-2222-4222-8222-222222222202',
        'Minuman',
        'Kategori contoh Bite N Byte untuk data DEMO. Bukan data katalog aktual.'
    ),
    (
        '22222222-2222-4222-8222-222222222203',
        'Camilan',
        'Kategori contoh Bite N Byte untuk data DEMO. Bukan data katalog aktual.'
    )
ON CONFLICT (id) DO UPDATE
SET
    name = EXCLUDED.name,
    description = EXCLUDED.description;

-- =====================================================
-- 3. RESTAURANTS (2, fictional, Semarang)
-- =====================================================

INSERT INTO public.restaurants (id, slug, name, description, address, image_url, is_active)
VALUES
    (
        '11111111-1111-4111-8111-111111111101',
        'demo-dapur-pandan-semarang',
        'DEMO Dapur Pandan Semarang',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 1, Semarang (alamat fiktif)',
        NULL,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111102',
        'demo-warung-melati-semarang',
        'DEMO Warung Melati Semarang',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 2, Semarang (alamat fiktif)',
        NULL,
        TRUE
    )
ON CONFLICT (id) DO UPDATE
SET
    slug = EXCLUDED.slug,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    address = EXCLUDED.address,
    image_url = EXCLUDED.image_url,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

-- =====================================================
-- 4. PRODUCTS (4)
-- One Bite N Byte product identity per menu item. Each product is
-- linked to both GoFood and GrabFood via platform_offers below;
-- no duplicate product rows are created per platform.
-- =====================================================

INSERT INTO public.products (
    id,
    restaurant_id,
    category_id,
    name,
    description,
    image_url,
    is_active
)
VALUES
    (
        '33333333-3333-4333-8333-333333333301',
        '11111111-1111-4111-8111-111111111101',
        '22222222-2222-4222-8222-222222222201',
        'DEMO Nasi Ayam Panggang Sambal',
        'Menu fiktif untuk data DEMO Bite N Byte. Bukan menu atau harga aktual.',
        NULL,
        TRUE
    ),
    (
        '33333333-3333-4333-8333-333333333302',
        '11111111-1111-4111-8111-111111111101',
        '22222222-2222-4222-8222-222222222202',
        'DEMO Es Teh Manis',
        'Menu fiktif untuk data DEMO Bite N Byte. Bukan menu atau harga aktual.',
        NULL,
        TRUE
    ),
    (
        '33333333-3333-4333-8333-333333333303',
        '11111111-1111-4111-8111-111111111102',
        '22222222-2222-4222-8222-222222222201',
        'DEMO Mie Goreng Jawa',
        'Menu fiktif untuk data DEMO Bite N Byte. Bukan menu atau harga aktual.',
        NULL,
        TRUE
    ),
    (
        '33333333-3333-4333-8333-333333333304',
        '11111111-1111-4111-8111-111111111102',
        '22222222-2222-4222-8222-222222222203',
        'DEMO Tempe Mendoan',
        'Menu fiktif untuk data DEMO Bite N Byte. Bukan menu atau harga aktual.',
        NULL,
        TRUE
    )
ON CONFLICT (id) DO UPDATE
SET
    restaurant_id = EXCLUDED.restaurant_id,
    category_id = EXCLUDED.category_id,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    image_url = EXCLUDED.image_url,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

-- =====================================================
-- 5. VARIANT GROUPS (5)
-- =====================================================

INSERT INTO public.variant_groups (
    id,
    product_id,
    name,
    is_required,
    min_select,
    max_select
)
VALUES
    (
        '44444444-4444-4444-8444-444444444401',
        '33333333-3333-4333-8333-333333333301',
        'Ukuran Porsi (DEMO)',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444402',
        '33333333-3333-4333-8333-333333333301',
        'Level Pedas (DEMO)',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444403',
        '33333333-3333-4333-8333-333333333302',
        'Ukuran Gelas (DEMO)',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444404',
        '33333333-3333-4333-8333-333333333303',
        'Topping Tambahan (DEMO)',
        FALSE,
        0,
        2
    ),
    (
        '44444444-4444-4444-8444-444444444405',
        '33333333-3333-4333-8333-333333333304',
        'Sambal Pendamping (DEMO)',
        FALSE,
        0,
        1
    )
ON CONFLICT (id) DO UPDATE
SET
    product_id = EXCLUDED.product_id,
    name = EXCLUDED.name,
    is_required = EXCLUDED.is_required,
    min_select = EXCLUDED.min_select,
    max_select = EXCLUDED.max_select;

-- =====================================================
-- 6. VARIANT OPTIONS (11)
-- =====================================================

INSERT INTO public.variant_options (
    id,
    variant_group_id,
    name,
    additional_price
)
VALUES
    (
        '55555555-5555-4555-8555-555555555501',
        '44444444-4444-4444-8444-444444444401',
        'Regular (DEMO)',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555502',
        '44444444-4444-4444-8444-444444444401',
        'Large (DEMO)',
        5000
    ),
    (
        '55555555-5555-4555-8555-555555555503',
        '44444444-4444-4444-8444-444444444402',
        'Tidak Pedas (DEMO)',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555504',
        '44444444-4444-4444-8444-444444444402',
        'Sedang (DEMO)',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555505',
        '44444444-4444-4444-8444-444444444402',
        'Pedas (DEMO)',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555506',
        '44444444-4444-4444-8444-444444444403',
        'Regular (DEMO)',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555507',
        '44444444-4444-4444-8444-444444444403',
        'Large (DEMO)',
        3000
    ),
    (
        '55555555-5555-4555-8555-555555555508',
        '44444444-4444-4444-8444-444444444404',
        'Telur Mata Sapi (DEMO)',
        6000
    ),
    (
        '55555555-5555-4555-8555-555555555509',
        '44444444-4444-4444-8444-444444444404',
        'Ayam Suwir Tambahan (DEMO)',
        8000
    ),
    (
        '55555555-5555-4555-8555-555555555510',
        '44444444-4444-4444-8444-444444444405',
        'Sambal Kecap (DEMO)',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555511',
        '44444444-4444-4444-8444-444444444405',
        'Sambal Bawang (DEMO)',
        0
    )
ON CONFLICT (id) DO UPDATE
SET
    variant_group_id = EXCLUDED.variant_group_id,
    name = EXCLUDED.name,
    additional_price = EXCLUDED.additional_price;

-- =====================================================
-- 7. PLATFORM OFFERS (8 = 4 products x 2 platforms)
-- Each product identity is connected to both platforms here.
-- external_product_id is a fictional demo identifier, not a URL
-- and not a real platform product ID.
-- =====================================================

WITH platform_ids AS (
    SELECT code, id
    FROM public.platforms
    WHERE code IN ('gofood', 'grabfood')
)
INSERT INTO public.platform_offers (
    id,
    product_id,
    platform_id,
    external_product_id,
    product_url,
    is_active
)
SELECT
    offer_data.id,
    offer_data.product_id,
    platform_ids.id,
    offer_data.external_product_id,
    NULL,
    TRUE
FROM (
    VALUES
        (
            '66666666-6666-4666-8666-666666666601'::UUID,
            '33333333-3333-4333-8333-333333333301'::UUID,
            'gofood'::TEXT,
            'demo-gofood-nasi-ayam-001'::TEXT
        ),
        (
            '66666666-6666-4666-8666-666666666602'::UUID,
            '33333333-3333-4333-8333-333333333301'::UUID,
            'grabfood'::TEXT,
            'demo-grabfood-nasi-ayam-001'::TEXT
        ),
        (
            '66666666-6666-4666-8666-666666666603'::UUID,
            '33333333-3333-4333-8333-333333333302'::UUID,
            'gofood'::TEXT,
            'demo-gofood-es-teh-002'::TEXT
        ),
        (
            '66666666-6666-4666-8666-666666666604'::UUID,
            '33333333-3333-4333-8333-333333333302'::UUID,
            'grabfood'::TEXT,
            'demo-grabfood-es-teh-002'::TEXT
        ),
        (
            '66666666-6666-4666-8666-666666666605'::UUID,
            '33333333-3333-4333-8333-333333333303'::UUID,
            'gofood'::TEXT,
            'demo-gofood-mie-goreng-003'::TEXT
        ),
        (
            '66666666-6666-4666-8666-666666666606'::UUID,
            '33333333-3333-4333-8333-333333333303'::UUID,
            'grabfood'::TEXT,
            'demo-grabfood-mie-goreng-003'::TEXT
        ),
        (
            '66666666-6666-4666-8666-666666666607'::UUID,
            '33333333-3333-4333-8333-333333333304'::UUID,
            'gofood'::TEXT,
            'demo-gofood-tempe-mendoan-004'::TEXT
        ),
        (
            '66666666-6666-4666-8666-666666666608'::UUID,
            '33333333-3333-4333-8333-333333333304'::UUID,
            'grabfood'::TEXT,
            'demo-grabfood-tempe-mendoan-004'::TEXT
        )
) AS offer_data (id, product_id, platform_code, external_product_id)
JOIN platform_ids ON platform_ids.code = offer_data.platform_code
ON CONFLICT (id) DO UPDATE
SET
    product_id = EXCLUDED.product_id,
    platform_id = EXCLUDED.platform_id,
    external_product_id = EXCLUDED.external_product_id,
    product_url = EXCLUDED.product_url,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

-- =====================================================
-- 8. PLATFORM OFFER PRICES (8, one demo price per offer)
-- Prices are fictional and exist only to exercise comparison.
-- =====================================================

INSERT INTO public.platform_offer_prices (
    id,
    offer_id,
    price,
    currency,
    source_type,
    source_reference
)
VALUES
    (
        '77777777-7777-4777-8777-777777777701',
        '66666666-6666-4666-8666-666666666601',
        28000.00,
        'IDR',
        'demo',
        'bite-n-byte-sprint1-seed'
    ),
    (
        '77777777-7777-4777-8777-777777777702',
        '66666666-6666-4666-8666-666666666602',
        29500.00,
        'IDR',
        'demo',
        'bite-n-byte-sprint1-seed'
    ),
    (
        '77777777-7777-4777-8777-777777777703',
        '66666666-6666-4666-8666-666666666603',
        8000.00,
        'IDR',
        'demo',
        'bite-n-byte-sprint1-seed'
    ),
    (
        '77777777-7777-4777-8777-777777777704',
        '66666666-6666-4666-8666-666666666604',
        9000.00,
        'IDR',
        'demo',
        'bite-n-byte-sprint1-seed'
    ),
    (
        '77777777-7777-4777-8777-777777777705',
        '66666666-6666-4666-8666-666666666605',
        25000.00,
        'IDR',
        'demo',
        'bite-n-byte-sprint1-seed'
    ),
    (
        '77777777-7777-4777-8777-777777777706',
        '66666666-6666-4666-8666-666666666606',
        26500.00,
        'IDR',
        'demo',
        'bite-n-byte-sprint1-seed'
    ),
    (
        '77777777-7777-4777-8777-777777777707',
        '66666666-6666-4666-8666-666666666607',
        15000.00,
        'IDR',
        'demo',
        'bite-n-byte-sprint1-seed'
    ),
    (
        '77777777-7777-4777-8777-777777777708',
        '66666666-6666-4666-8666-666666666608',
        16000.00,
        'IDR',
        'demo',
        'bite-n-byte-sprint1-seed'
    )
ON CONFLICT (id) DO UPDATE
SET
    offer_id = EXCLUDED.offer_id,
    price = EXCLUDED.price,
    currency = EXCLUDED.currency,
    source_type = EXCLUDED.source_type,
    source_reference = EXCLUDED.source_reference;

-- =====================================================
-- 9. PLATFORM OFFER AVAILABILITY (8)
-- Mixed statuses demonstrate single-platform and unknown states.
-- =====================================================

INSERT INTO public.platform_offer_availability (
    id,
    offer_id,
    status,
    source_type
)
VALUES
    (
        '88888888-8888-4888-8888-888888888801',
        '66666666-6666-4666-8666-666666666601',
        'available',
        'demo'
    ),
    (
        '88888888-8888-4888-8888-888888888802',
        '66666666-6666-4666-8666-666666666602',
        'available',
        'demo'
    ),
    (
        '88888888-8888-4888-8888-888888888803',
        '66666666-6666-4666-8666-666666666603',
        'available',
        'demo'
    ),
    (
        '88888888-8888-4888-8888-888888888804',
        '66666666-6666-4666-8666-666666666604',
        'unavailable',
        'demo'
    ),
    (
        '88888888-8888-4888-8888-888888888805',
        '66666666-6666-4666-8666-666666666605',
        'available',
        'demo'
    ),
    (
        '88888888-8888-4888-8888-888888888806',
        '66666666-6666-4666-8666-666666666606',
        'available',
        'demo'
    ),
    (
        '88888888-8888-4888-8888-888888888807',
        '66666666-6666-4666-8666-666666666607',
        'available',
        'demo'
    ),
    (
        '88888888-8888-4888-8888-888888888808',
        '66666666-6666-4666-8666-666666666608',
        'unknown',
        'demo'
    )
ON CONFLICT (id) DO UPDATE
SET
    offer_id = EXCLUDED.offer_id,
    status = EXCLUDED.status,
    source_type = EXCLUDED.source_type;

-- =====================================================
-- 10. ADDITIONAL CATEGORIES (3 more; total 6)
-- =====================================================

INSERT INTO public.categories (id, name, description)
VALUES
    (
        '22222222-2222-4222-8222-222222222204',
        'Dessert',
        'Kategori contoh Bite N Byte untuk data DEMO. Bukan data katalog aktual.'
    ),
    (
        '22222222-2222-4222-8222-222222222205',
        'Western',
        'Kategori contoh Bite N Byte untuk data DEMO. Bukan data katalog aktual.'
    ),
    (
        '22222222-2222-4222-8222-222222222206',
        'Sup & Berkuah',
        'Kategori contoh Bite N Byte untuk data DEMO. Bukan data katalog aktual.'
    )
ON CONFLICT (id) DO UPDATE
SET
    name = EXCLUDED.name,
    description = EXCLUDED.description;

-- =====================================================
-- 11. ADDITIONAL RESTAURANTS (8 more; total 10)
-- Fictional restaurants across Semarang areas.
-- =====================================================

INSERT INTO public.restaurants (id, slug, name, description, address, image_url, is_active)
VALUES
    (
        '11111111-1111-4111-8111-111111111103',
        'demo-kedai-banyumanik',
        'DEMO Kedai Banyumanik',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 3, Banyumanik, Semarang (alamat fiktif)',
        NULL,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111104',
        'demo-warung-tembalang',
        'DEMO Warung Tembalang',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 4, Tembalang, Semarang (alamat fiktif)',
        NULL,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111105',
        'demo-dapur-simpang-lima',
        'DEMO Dapur Simpang Lima',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 5, Simpang Lima, Semarang (alamat fiktif)',
        NULL,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111106',
        'demo-kantin-pedurungan',
        'DEMO Kantin Pedurungan',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 6, Pedurungan, Semarang (alamat fiktif)',
        NULL,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111107',
        'demo-rumah-makan-candisari',
        'DEMO Rumah Makan Candisari',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 7, Candisari, Semarang (alamat fiktif)',
        NULL,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111108',
        'demo-warung-gajahmungkur',
        'DEMO Warung Gajahmungkur',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 8, Gajahmungkur, Semarang (alamat fiktif)',
        NULL,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111109',
        'demo-coffee-ngaliyan',
        'DEMO Coffee Ngaliyan',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 9, Ngaliyan, Semarang (alamat fiktif)',
        NULL,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111110',
        'demo-bakery-gunungpati',
        'DEMO Bakery Gunungpati',
        'Restoran fiktif untuk data DEMO Bite N Byte. Bukan mitra resmi GoFood atau GrabFood.',
        'Jl. Contoh Demo No. 10, Gunungpati, Semarang (alamat fiktif)',
        NULL,
        TRUE
    )
ON CONFLICT (id) DO UPDATE
SET
    slug = EXCLUDED.slug,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    address = EXCLUDED.address,
    image_url = EXCLUDED.image_url,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

-- =====================================================
-- 12. ADDITIONAL PRODUCTS (36 more; total 40)
-- Exactly 4 products per restaurant across 10 restaurants.
-- A temporary mapping keeps product, offer, price, and availability
-- IDs deterministic and stable without duplicating VALUES blocks.
-- =====================================================

CREATE TEMP TABLE tmp_bite_n_byte_demo_products (
    n INTEGER PRIMARY KEY,
    product_id UUID NOT NULL,
    restaurant_id UUID NOT NULL,
    category_id UUID NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    base_price NUMERIC(12, 2) NOT NULL CHECK (base_price >= 0),
    delta NUMERIC(12, 2) NOT NULL,
    gofood_status TEXT NOT NULL
        CHECK (gofood_status IN ('available', 'unavailable', 'unknown')),
    grabfood_status TEXT NOT NULL
        CHECK (grabfood_status IN ('available', 'unavailable', 'unknown'))
) ON COMMIT DROP;

INSERT INTO tmp_bite_n_byte_demo_products (
    n,
    product_id,
    restaurant_id,
    category_id,
    name,
    description,
    base_price,
    delta,
    gofood_status,
    grabfood_status
)
SELECT
    demo_data.n,
    (
        '33333333-3333-4333-8333-'
        || lpad((333333333300 + demo_data.n)::TEXT, 12, '0')
    )::UUID,
    demo_data.restaurant_id,
    demo_data.category_id,
    demo_data.name,
    'Menu fiktif untuk data DEMO Bite N Byte. Bukan menu atau harga aktual.',
    demo_data.base_price,
    demo_data.delta,
    demo_data.gofood_status,
    demo_data.grabfood_status
FROM (
    VALUES
        (5,  '11111111-1111-4111-8111-111111111101'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Nasi Goreng Kampung'::TEXT, 27000.00::NUMERIC, 1500.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (6,  '11111111-1111-4111-8111-111111111101'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'DEMO Jeruk Peras Dingin'::TEXT, 10000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (7,  '11111111-1111-4111-8111-111111111102'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Bakmi Ayam Jamur'::TEXT, 26000.00::NUMERIC, 1500.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (8,  '11111111-1111-4111-8111-111111111102'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'DEMO Tahu Bakso Goreng'::TEXT, 18000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (9,  '11111111-1111-4111-8111-111111111103'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Sate Ayam Bumbu Kacang'::TEXT, 32000.00::NUMERIC, 1500.00::NUMERIC, 'available'::TEXT, 'unavailable'::TEXT),
        (10, '11111111-1111-4111-8111-111111111103'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Gado-Gado Sayur'::TEXT, 24000.00::NUMERIC, -1000.00::NUMERIC, 'unavailable'::TEXT, 'available'::TEXT),
        (11, '11111111-1111-4111-8111-111111111103'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'DEMO Pisang Goreng Keju'::TEXT, 15000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (12, '11111111-1111-4111-8111-111111111103'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'DEMO Wedang Jahe'::TEXT, 12000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'unknown'::TEXT),
        (13, '11111111-1111-4111-8111-111111111104'::UUID, '22222222-2222-4222-8222-222222222206'::UUID, 'DEMO Soto Ayam Bening'::TEXT, 25000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'unavailable'::TEXT),
        (14, '11111111-1111-4111-8111-111111111104'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Nasi Campur Semarang'::TEXT, 30000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (15, '11111111-1111-4111-8111-111111111104'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'DEMO Perkedel Kentang'::TEXT, 8000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (16, '11111111-1111-4111-8111-111111111104'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'DEMO Es Dawet Semarang'::TEXT, 14000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (17, '11111111-1111-4111-8111-111111111105'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'DEMO Lumpia Semarang'::TEXT, 20000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'unknown'::TEXT),
        (18, '11111111-1111-4111-8111-111111111105'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Nasi Ayam Kecap'::TEXT, 28000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (19, '11111111-1111-4111-8111-111111111105'::UUID, '22222222-2222-4222-8222-222222222206'::UUID, 'DEMO Sup Tahu Bakso'::TEXT, 22000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (20, '11111111-1111-4111-8111-111111111105'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'DEMO Es Campur'::TEXT, 16000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (21, '11111111-1111-4111-8111-111111111106'::UUID, '22222222-2222-4222-8222-222222222206'::UUID, 'DEMO Mie Ayam Bakso'::TEXT, 27000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'unavailable'::TEXT),
        (22, '11111111-1111-4111-8111-111111111106'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Nasi Rames Pedurungan'::TEXT, 23000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (23, '11111111-1111-4111-8111-111111111106'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'DEMO Tahu Gimbal'::TEXT, 21000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (24, '11111111-1111-4111-8111-111111111106'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'DEMO Teh Tarik'::TEXT, 13000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (25, '11111111-1111-4111-8111-111111111107'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Ayam Bakar Madu'::TEXT, 33000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'unknown'::TEXT),
        (26, '11111111-1111-4111-8111-111111111107'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Ikan Nila Goreng'::TEXT, 35000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (27, '11111111-1111-4111-8111-111111111107'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Cah Kangkung Bawang'::TEXT, 19000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (28, '11111111-1111-4111-8111-111111111107'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'DEMO Es Kelapa Muda'::TEXT, 17000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (29, '11111111-1111-4111-8111-111111111108'::UUID, '22222222-2222-4222-8222-222222222206'::UUID, 'DEMO Rawon Daging Sapi'::TEXT, 34000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'unavailable'::TEXT),
        (30, '11111111-1111-4111-8111-111111111108'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'DEMO Nasi Uduk Ayam'::TEXT, 29000.00::NUMERIC, 1000.00::NUMERIC, 'unknown'::TEXT, 'available'::TEXT),
        (31, '11111111-1111-4111-8111-111111111108'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'DEMO Tempe Mendoan Pedas'::TEXT, 14000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (32, '11111111-1111-4111-8111-111111111108'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'DEMO Kopi Susu Gula Aren'::TEXT, 22000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (33, '11111111-1111-4111-8111-111111111109'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'DEMO Kopi Tubruk Ngaliyan'::TEXT, 12000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (34, '11111111-1111-4111-8111-111111111109'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'DEMO Matcha Latte Demo'::TEXT, 26000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (35, '11111111-1111-4111-8111-111111111109'::UUID, '22222222-2222-4222-8222-222222222204'::UUID, 'DEMO Croissant Butter'::TEXT, 24000.00::NUMERIC, 1000.00::NUMERIC, 'unknown'::TEXT, 'available'::TEXT),
        (36, '11111111-1111-4111-8111-111111111109'::UUID, '22222222-2222-4222-8222-222222222204'::UUID, 'DEMO Cinnamon Roll'::TEXT, 23000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (37, '11111111-1111-4111-8111-111111111110'::UUID, '22222222-2222-4222-8222-222222222204'::UUID, 'DEMO Roti Bakar Cokelat'::TEXT, 18000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'unavailable'::TEXT),
        (38, '11111111-1111-4111-8111-111111111110'::UUID, '22222222-2222-4222-8222-222222222204'::UUID, 'DEMO Pancake Pisang'::TEXT, 21000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (39, '11111111-1111-4111-8111-111111111110'::UUID, '22222222-2222-4222-8222-222222222205'::UUID, 'DEMO Burger Sayur Demo'::TEXT, 30000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'unknown'::TEXT),
        (40, '11111111-1111-4111-8111-111111111110'::UUID, '22222222-2222-4222-8222-222222222205'::UUID, 'DEMO Spaghetti Tomat Demo'::TEXT, 32000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT)
) AS demo_data (
    n,
    restaurant_id,
    category_id,
    name,
    base_price,
    delta,
    gofood_status,
    grabfood_status
);

INSERT INTO public.products (
    id,
    restaurant_id,
    category_id,
    name,
    description,
    image_url,
    is_active
)
SELECT
    product_id,
    restaurant_id,
    category_id,
    name,
    description,
    NULL,
    TRUE
FROM tmp_bite_n_byte_demo_products
ON CONFLICT (id) DO UPDATE
SET
    restaurant_id = EXCLUDED.restaurant_id,
    category_id = EXCLUDED.category_id,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    image_url = EXCLUDED.image_url,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

-- =====================================================
-- 13. ADDITIONAL VARIANT GROUPS (10 more; total 15)
-- =====================================================

INSERT INTO public.variant_groups (
    id,
    product_id,
    name,
    is_required,
    min_select,
    max_select
)
VALUES
    (
        '44444444-4444-4444-8444-444444444406',
        '33333333-3333-4333-8333-333333333305',
        'Ukuran Porsi (DEMO)',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444407',
        '33333333-3333-4333-8333-333333333309',
        'Level Pedas (DEMO)',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444408',
        '33333333-3333-4333-8333-333333333313',
        'Tambahan Nasi (DEMO)',
        FALSE,
        0,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444409',
        '33333333-3333-4333-8333-333333333317',
        'Saus Tambahan (DEMO)',
        FALSE,
        0,
        2
    ),
    (
        '44444444-4444-4444-8444-444444444410',
        '33333333-3333-4333-8333-333333333321',
        'Topping Mie (DEMO)',
        FALSE,
        0,
        2
    ),
    (
        '44444444-4444-4444-8444-444444444411',
        '33333333-3333-4333-8333-333333333325',
        'Pilihan Sambal (DEMO)',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444412',
        '33333333-3333-4333-8333-333333333329',
        'Pilihan Daging (DEMO)',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444413',
        '33333333-3333-4333-8333-333333333333',
        'Ukuran Gelas (DEMO)',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444414',
        '33333333-3333-4333-8333-333333333337',
        'Topping Roti (DEMO)',
        FALSE,
        0,
        2
    ),
    (
        '44444444-4444-4444-8444-444444444415',
        '33333333-3333-4333-8333-333333333339',
        'Pilihan Patty (DEMO)',
        TRUE,
        1,
        1
    )
ON CONFLICT (id) DO UPDATE
SET
    product_id = EXCLUDED.product_id,
    name = EXCLUDED.name,
    is_required = EXCLUDED.is_required,
    min_select = EXCLUDED.min_select,
    max_select = EXCLUDED.max_select;

-- =====================================================
-- 14. ADDITIONAL VARIANT OPTIONS (24 more; total 35)
-- =====================================================

INSERT INTO public.variant_options (
    id,
    variant_group_id,
    name,
    additional_price
)
VALUES
    ('55555555-5555-4555-8555-555555555512', '44444444-4444-4444-8444-444444444406', 'Regular (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555513', '44444444-4444-4444-8444-444444444406', 'Large (DEMO)', 4000),
    ('55555555-5555-4555-8555-555555555514', '44444444-4444-4444-8444-444444444407', 'Tidak Pedas (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555515', '44444444-4444-4444-8444-444444444407', 'Sedang (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555516', '44444444-4444-4444-8444-444444444407', 'Pedas (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555517', '44444444-4444-4444-8444-444444444408', 'Nasi Putih (DEMO)', 3000),
    ('55555555-5555-4555-8555-555555555518', '44444444-4444-4444-8444-444444444408', 'Nasi Merah (DEMO)', 4000),
    ('55555555-5555-4555-8555-555555555519', '44444444-4444-4444-8444-444444444409', 'Saus Bawang (DEMO)', 1000),
    ('55555555-5555-4555-8555-555555555520', '44444444-4444-4444-8444-444444444409', 'Saus Pedas (DEMO)', 1000),
    ('55555555-5555-4555-8555-555555555521', '44444444-4444-4444-8444-444444444410', 'Bakso Sapi (DEMO)', 6000),
    ('55555555-5555-4555-8555-555555555522', '44444444-4444-4444-8444-444444444410', 'Pangsit Goreng (DEMO)', 4000),
    ('55555555-5555-4555-8555-555555555523', '44444444-4444-4444-8444-444444444410', 'Telur Rebus (DEMO)', 3000),
    ('55555555-5555-4555-8555-555555555524', '44444444-4444-4444-8444-444444444411', 'Sambal Kecap (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555525', '44444444-4444-4444-8444-444444444411', 'Sambal Bawang (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555526', '44444444-4444-4444-8444-444444444412', 'Daging Sapi (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555527', '44444444-4444-4444-8444-444444444412', 'Daging Ayam (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555528', '44444444-4444-4444-8444-444444444413', 'Regular (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555529', '44444444-4444-4444-8444-444444444413', 'Large (DEMO)', 3000),
    ('55555555-5555-4555-8555-555555555530', '44444444-4444-4444-8444-444444444414', 'Keju (DEMO)', 3000),
    ('55555555-5555-4555-8555-555555555531', '44444444-4444-4444-8444-444444444414', 'Cokelat (DEMO)', 2000),
    ('55555555-5555-4555-8555-555555555532', '44444444-4444-4444-8444-444444444414', 'Kacang (DEMO)', 2000),
    ('55555555-5555-4555-8555-555555555533', '44444444-4444-4444-8444-444444444415', 'Patty Sayur (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555534', '44444444-4444-4444-8444-444444444415', 'Patty Tempe (DEMO)', 0),
    ('55555555-5555-4555-8555-555555555535', '44444444-4444-4444-8444-444444444415', 'Patty Ayam (DEMO)', 4000)
ON CONFLICT (id) DO UPDATE
SET
    variant_group_id = EXCLUDED.variant_group_id,
    name = EXCLUDED.name,
    additional_price = EXCLUDED.additional_price;

-- =====================================================
-- 15. ADDITIONAL PLATFORM OFFERS (72 more; total 80)
-- Each new product gets exactly one GoFood and one GrabFood offer.
-- Stable ID suffix: 666666666600 + (2n - 1) for GoFood and
-- 666666666600 + 2n for GrabFood, where n is the product number.
-- =====================================================

WITH platform_ids AS (
    SELECT code, id
    FROM public.platforms
    WHERE code IN ('gofood', 'grabfood')
)
INSERT INTO public.platform_offers (
    id,
    product_id,
    platform_id,
    external_product_id,
    product_url,
    is_active
)
SELECT
    (
        '66666666-6666-4666-8666-'
        || lpad(
            (
                666666666600
                + CASE WHEN platform_ids.code = 'gofood' THEN 2 * products.n - 1 ELSE 2 * products.n END
            )::TEXT,
            12,
            '0'
        )
    )::UUID,
    products.product_id,
    platform_ids.id,
    'demo-' || platform_ids.code || '-product-' || lpad(products.n::TEXT, 3, '0'),
    NULL,
    TRUE
FROM tmp_bite_n_byte_demo_products AS products
CROSS JOIN platform_ids
ON CONFLICT (id) DO UPDATE
SET
    product_id = EXCLUDED.product_id,
    platform_id = EXCLUDED.platform_id,
    external_product_id = EXCLUDED.external_product_id,
    product_url = EXCLUDED.product_url,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

-- =====================================================
-- 16. ADDITIONAL PLATFORM OFFER PRICES (72 more; total 80)
-- GoFood uses base_price; GrabFood uses base_price + delta.
-- ID suffix: 777777777700 + (2n - 1) / 777777777700 + 2n.
-- =====================================================

WITH platform_ids AS (
    SELECT code, id
    FROM public.platforms
    WHERE code IN ('gofood', 'grabfood')
)
INSERT INTO public.platform_offer_prices (
    id,
    offer_id,
    price,
    currency,
    source_type,
    source_reference
)
SELECT
    (
        '77777777-7777-4777-8777-'
        || lpad(
            (
                777777777700
                + CASE WHEN platform_ids.code = 'gofood' THEN 2 * products.n - 1 ELSE 2 * products.n END
            )::TEXT,
            12,
            '0'
        )
    )::UUID,
    (
        '66666666-6666-4666-8666-'
        || lpad(
            (
                666666666600
                + CASE WHEN platform_ids.code = 'gofood' THEN 2 * products.n - 1 ELSE 2 * products.n END
            )::TEXT,
            12,
            '0'
        )
    )::UUID,
    products.base_price
        + CASE WHEN platform_ids.code = 'gofood' THEN 0 ELSE products.delta END,
    'IDR',
    'demo',
    'bite-n-byte-sprint1-seed'
FROM tmp_bite_n_byte_demo_products AS products
CROSS JOIN platform_ids
ON CONFLICT (id) DO UPDATE
SET
    offer_id = EXCLUDED.offer_id,
    price = EXCLUDED.price,
    currency = EXCLUDED.currency,
    source_type = EXCLUDED.source_type,
    source_reference = EXCLUDED.source_reference;

-- =====================================================
-- 17. ADDITIONAL PLATFORM OFFER AVAILABILITY (72 more; total 80)
-- Mixed statuses per platform exercise comparison/visibility states.
-- ID suffix: 888888888800 + (2n - 1) / 888888888800 + 2n.
-- =====================================================

WITH platform_ids AS (
    SELECT code, id
    FROM public.platforms
    WHERE code IN ('gofood', 'grabfood')
)
INSERT INTO public.platform_offer_availability (
    id,
    offer_id,
    status,
    source_type
)
SELECT
    (
        '88888888-8888-4888-8888-'
        || lpad(
            (
                888888888800
                + CASE WHEN platform_ids.code = 'gofood' THEN 2 * products.n - 1 ELSE 2 * products.n END
            )::TEXT,
            12,
            '0'
        )
    )::UUID,
    (
        '66666666-6666-4666-8666-'
        || lpad(
            (
                666666666600
                + CASE WHEN platform_ids.code = 'gofood' THEN 2 * products.n - 1 ELSE 2 * products.n END
            )::TEXT,
            12,
            '0'
        )
    )::UUID,
    CASE
        WHEN platform_ids.code = 'gofood' THEN products.gofood_status
        ELSE products.grabfood_status
    END,
    'demo'
FROM tmp_bite_n_byte_demo_products AS products
CROSS JOIN platform_ids
ON CONFLICT (id) DO UPDATE
SET
    offer_id = EXCLUDED.offer_id,
    status = EXCLUDED.status,
    source_type = EXCLUDED.source_type;

COMMIT;

-- =====================================================
-- VERIFICATION (optional, run manually)
-- Queries are scoped to seed UUID prefixes so they remain correct
-- even if the development database contains other rows.
-- =====================================================

-- 1) Expected demo totals: 10, 6, 40, 15, 35, 80, 80, 80.
-- SELECT 'restaurants' AS entity, count(*) AS demo_rows
-- FROM public.restaurants WHERE id::TEXT LIKE '11111111-1111-4111-8111-%'
-- UNION ALL
-- SELECT 'categories', count(*) FROM public.categories
-- WHERE id::TEXT LIKE '22222222-2222-4222-8222-%'
-- UNION ALL
-- SELECT 'products', count(*) FROM public.products
-- WHERE id::TEXT LIKE '33333333-3333-4333-8333-%'
-- UNION ALL
-- SELECT 'variant_groups', count(*) FROM public.variant_groups
-- WHERE id::TEXT LIKE '44444444-4444-4444-8444-%'
-- UNION ALL
-- SELECT 'variant_options', count(*) FROM public.variant_options
-- WHERE id::TEXT LIKE '55555555-5555-4555-8555-%'
-- UNION ALL
-- SELECT 'platform_offers', count(*) FROM public.platform_offers
-- WHERE id::TEXT LIKE '66666666-6666-4666-8666-%'
-- UNION ALL
-- SELECT 'platform_offer_prices', count(*) FROM public.platform_offer_prices
-- WHERE id::TEXT LIKE '77777777-7777-4777-8777-%'
-- UNION ALL
-- SELECT 'platform_offer_availability', count(*) FROM public.platform_offer_availability
-- WHERE id::TEXT LIKE '88888888-8888-4888-8888-%';

-- 2) Product distribution per restaurant (expected 4 products each).
-- SELECT r.name AS restaurant, count(p.id) AS product_count
-- FROM public.restaurants AS r
-- LEFT JOIN public.products AS p ON p.restaurant_id = r.id
-- WHERE r.id::TEXT LIKE '11111111-1111-4111-8111-%'
-- GROUP BY r.id, r.name
-- ORDER BY r.name;

-- 3) Every product must have exactly 2 offers: GoFood and GrabFood.
--    Expected result: 0 rows.
-- SELECT p.name, count(po.id) AS offer_count, count(DISTINCT pl.code) AS platform_count
-- FROM public.products AS p
-- JOIN public.platform_offers AS po ON po.product_id = p.id
-- JOIN public.platforms AS pl ON pl.id = po.platform_id
-- WHERE p.id::TEXT LIKE '33333333-3333-4333-8333-%'
-- GROUP BY p.id, p.name
-- HAVING count(po.id) <> 2 OR count(DISTINCT pl.code) <> 2;

-- 4) Every offer must have a price and an availability row.
--    Expected result: 0 rows.
-- SELECT po.id AS offer_id, po.external_product_id
-- FROM public.platform_offers AS po
-- LEFT JOIN public.platform_offer_prices AS pp ON pp.offer_id = po.id
-- LEFT JOIN public.platform_offer_availability AS pa ON pa.offer_id = po.id
-- WHERE po.id::TEXT LIKE '66666666-6666-4666-8666-%'
-- GROUP BY po.id, po.external_product_id
-- HAVING count(DISTINCT pp.id) = 0 OR count(DISTINCT pa.id) = 0;

-- 5) DEMO labels and absence of fake images/URLs.
--    Expected: demo_restaurants = 10, restaurants_without_images = 10,
--              demo_products = 40, products_without_images = 40,
--              offers_without_url = 80.
-- SELECT
--     count(*) FILTER (WHERE name LIKE 'DEMO %') AS demo_restaurants,
--     count(*) FILTER (WHERE image_url IS NULL) AS restaurants_without_images
-- FROM public.restaurants
-- WHERE id::TEXT LIKE '11111111-1111-4111-8111-%';
-- SELECT
--     count(*) FILTER (WHERE name LIKE 'DEMO %') AS demo_products,
--     count(*) FILTER (WHERE image_url IS NULL) AS products_without_images
-- FROM public.products
-- WHERE id::TEXT LIKE '33333333-3333-4333-8333-%';
-- SELECT count(*) FILTER (WHERE product_url IS NULL) AS offers_without_url
-- FROM public.platform_offers
-- WHERE id::TEXT LIKE '66666666-6666-4666-8666-%';

-- 6) One product identity linked to GoFood and GrabFood.
-- SELECT
--     p.name AS product,
--     pl.code AS platform,
--     po.external_product_id,
--     pop.price,
--     poa.status
-- FROM public.products AS p
-- JOIN public.platform_offers AS po ON po.product_id = p.id
-- JOIN public.platforms AS pl ON pl.id = po.platform_id
-- LEFT JOIN public.platform_offer_prices AS pop ON pop.offer_id = po.id
-- LEFT JOIN public.platform_offer_availability AS poa ON poa.offer_id = po.id
-- WHERE p.id = '33333333-3333-4333-8333-333333333301'
-- ORDER BY pl.code;
