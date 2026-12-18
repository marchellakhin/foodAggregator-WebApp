-- =====================================================
-- BITE N BYTE WEB APP
-- SPRINT 1 - DEVELOPMENT SEED DATA (DEMO ONLY)
-- PostgreSQL / Supabase
-- =====================================================
-- IMPORTANT
-- - ALL rows in this file are FICTIONAL demo data.
-- - These are not real partners, real menus, or real prices.
-- - Platform product URLs remain intentionally NULL.
-- - Catalog and promotion visuals use curated Pexels photo URLs.
-- - Dataset target: 10 restaurants, 6 categories, 40 products,
--   15 variant groups, 35 variant options, 80 offers/prices/
--   availability, and 2 demo platform vouchers (each product
--   linked to GoFood and GrabFood).
-- - Existing demo UUIDs (product 01-04) are preserved; new rows are additive.
-- - This file is idempotent: it uses stable UUIDs and
--   INSERT ... ON CONFLICT (id) DO UPDATE / DO NOTHING.
-- - It does NOT create Auth users or Admin accounts.
-- - Apply only after all migrations through 025 have been applied.
--   Never run db reset/db push for this seed.
-- =====================================================

BEGIN;

-- =====================================================
-- 1. PLATFORMS
-- The base migration already inserts GoFood/GrabFood.
-- Re-assert idempotently so this seed can reference them by code.
-- =====================================================

INSERT INTO public.platforms (
    code,
    name,
    shipping_fee,
    service_fee,
    default_voucher_code
)
VALUES
    ('gofood', 'GoFood', 10000.00, 2000.00, 'DEMO10'),
    ('grabfood', 'GrabFood', 12000.00, 3000.00, 'GRAB15')
ON CONFLICT (code) DO UPDATE
SET
    name = EXCLUDED.name,
    shipping_fee = EXCLUDED.shipping_fee,
    service_fee = EXCLUDED.service_fee,
    default_voucher_code = EXCLUDED.default_voucher_code;

-- =====================================================
-- 2. CATEGORIES (3)
-- Category names stay stable; descriptions describe each menu group.
-- =====================================================

INSERT INTO public.categories (id, name, description)
VALUES
    (
        '22222222-2222-4222-8222-222222222201',
        'Makanan Utama',
        'Aneka nasi, mie, sate, gado-gado, tahu gimbal, dan lauk pilihan yang mengenyangkan.'
    ),
    (
        '22222222-2222-4222-8222-222222222202',
        'Minuman & Kopi',
        'Pilihan es, wedang hangat, dan racikan kopi seperti es teh, es dawet, kopi susu gula aren, dan matcha latte.'
    ),
    (
        '22222222-2222-4222-8222-222222222203',
        'Camilan & Gorengan',
        'Aneka camilan gurih dan manis seperti tempe mendoan, tahu bakso, perkedel, lumpia, dan pisang goreng.'
    )
ON CONFLICT (id) DO UPDATE
SET
    name = EXCLUDED.name,
    description = EXCLUDED.description;

-- =====================================================
-- 3. RESTAURANTS (2, fictional, Semarang)
-- =====================================================

INSERT INTO public.restaurants (id, slug, name, description, address, image_url, rating, opening_hours, is_active)
VALUES
    (
        '11111111-1111-4111-8111-111111111101',
        'demo-dapur-pandan-semarang',
        'Dapur Pandan Semarang',
        'Masakan rumahan dengan nasi dan lauk panggang berbumbu, lengkap dengan pilihan minuman segar untuk makan siang maupun malam.',
        'Semarang',
        'https://images.pexels.com/photos/29775269/pexels-photo-29775269.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.8,
        '{"monday":[{"open":"10:00","close":"21:30"}],"tuesday":[{"open":"10:00","close":"21:30"}],"wednesday":[{"open":"10:00","close":"21:30"}],"thursday":[{"open":"10:00","close":"21:30"}],"friday":[{"open":"10:00","close":"21:30"}],"saturday":[{"open":"10:00","close":"21:30"}],"sunday":[{"open":"10:00","close":"20:00"}]}'::JSONB,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111102',
        'demo-warung-melati-semarang',
        'Warung Melati Semarang',
        'Warung sederhana yang menyajikan mie goreng, bakmi, dan camilan hangat dengan cita rasa rumahan.',
        'Semarang',
        'https://images.pexels.com/photos/27617913/pexels-photo-27617913.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.6,
        '{"monday":[{"open":"08:00","close":"22:00"}],"tuesday":[{"open":"08:00","close":"22:00"}],"wednesday":[{"open":"08:00","close":"22:00"}],"thursday":[{"open":"08:00","close":"22:00"}],"friday":[{"open":"08:00","close":"22:00"}],"saturday":[{"open":"08:00","close":"22:00"}],"sunday":[{"open":"08:00","close":"21:00"}]}'::JSONB,
        TRUE
    )
ON CONFLICT (id) DO UPDATE
SET
    slug = EXCLUDED.slug,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    address = EXCLUDED.address,
    image_url = EXCLUDED.image_url,
    rating = EXCLUDED.rating,
    opening_hours = EXCLUDED.opening_hours,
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
        'Nasi Ayam Panggang Sambal',
        'Nasi hangat dengan ayam panggang berbumbu dan sambal pedas yang menggugah selera.',
        'https://images.pexels.com/photos/38561110/pexels-photo-38561110.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        TRUE
    ),
    (
        '33333333-3333-4333-8333-333333333302',
        '11111111-1111-4111-8111-111111111101',
        '22222222-2222-4222-8222-222222222202',
        'Es Teh Manis',
        'Teh seduh dingin dengan manis yang pas, cocok menemani hidangan berbumbu.',
        'https://images.pexels.com/photos/12337260/pexels-photo-12337260.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        TRUE
    ),
    (
        '33333333-3333-4333-8333-333333333303',
        '11111111-1111-4111-8111-111111111102',
        '22222222-2222-4222-8222-222222222201',
        'Mie Goreng Jawa',
        'Mie goreng bumbu kecap khas Jawa dengan sayuran dan aroma bawang yang harum.',
        'https://images.pexels.com/photos/37105809/pexels-photo-37105809.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        TRUE
    ),
    (
        '33333333-3333-4333-8333-333333333304',
        '11111111-1111-4111-8111-111111111102',
        '22222222-2222-4222-8222-222222222203',
        'Tempe Mendoan',
        'Irisan tempe tipis berselimut adonan gurih, digoreng setengah matang dengan sambal kecap.',
        'https://images.pexels.com/photos/37079586/pexels-photo-37079586.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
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
        'Pilihan Ukuran Porsi',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444402',
        '33333333-3333-4333-8333-333333333301',
        'Tingkat Kepedasan',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444403',
        '33333333-3333-4333-8333-333333333302',
        'Pilihan Ukuran Gelas',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444404',
        '33333333-3333-4333-8333-333333333303',
        'Tambahan Topping',
        FALSE,
        0,
        2
    ),
    (
        '44444444-4444-4444-8444-444444444405',
        '33333333-3333-4333-8333-333333333304',
        'Pilihan Sambal Pendamping',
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
        'Regular',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555502',
        '44444444-4444-4444-8444-444444444401',
        'Large',
        5000
    ),
    (
        '55555555-5555-4555-8555-555555555503',
        '44444444-4444-4444-8444-444444444402',
        'Tidak Pedas',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555504',
        '44444444-4444-4444-8444-444444444402',
        'Sedang',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555505',
        '44444444-4444-4444-8444-444444444402',
        'Pedas',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555506',
        '44444444-4444-4444-8444-444444444403',
        'Regular',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555507',
        '44444444-4444-4444-8444-444444444403',
        'Large',
        3000
    ),
    (
        '55555555-5555-4555-8555-555555555508',
        '44444444-4444-4444-8444-444444444404',
        'Telur Mata Sapi',
        6000
    ),
    (
        '55555555-5555-4555-8555-555555555509',
        '44444444-4444-4444-8444-444444444404',
        'Ayam Suwir Tambahan',
        8000
    ),
    (
        '55555555-5555-4555-8555-555555555510',
        '44444444-4444-4444-8444-444444444405',
        'Sambal Kecap',
        0
    ),
    (
        '55555555-5555-4555-8555-555555555511',
        '44444444-4444-4444-8444-444444444405',
        'Sambal Bawang',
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
-- Both demo platforms are consistently available for comparison.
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
        'available',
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
        'available',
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
        'Roti & Dessert',
        'Pilihan croissant, cinnamon roll, roti bakar, dan pancake untuk teman minum kopi atau penutup makan.'
    ),
    (
        '22222222-2222-4222-8222-222222222205',
        'Burger & Pasta',
        'Burger sayur dan spaghetti tomat bergaya barat dengan bahan yang akrab di lidah.'
    ),
    (
        '22222222-2222-4222-8222-222222222206',
        'Sup & Berkuah',
        'Sajian berkuah hangat seperti soto ayam, sup tahu bakso, dan rawon dengan kaldu gurih.'
    )
ON CONFLICT (id) DO UPDATE
SET
    name = EXCLUDED.name,
    description = EXCLUDED.description;

-- =====================================================
-- 11. ADDITIONAL RESTAURANTS (8 more; total 10)
-- Fictional restaurants across Semarang areas.
-- =====================================================

INSERT INTO public.restaurants (id, slug, name, description, address, image_url, rating, opening_hours, is_active)
VALUES
    (
        '11111111-1111-4111-8111-111111111103',
        'demo-kedai-banyumanik',
        'Sate & Gado-Gado Bu Lastri',
        'Sate ayam bakar dan gado-gado dengan bumbu kacang khas, lengkap dengan camilan goreng dan wedang jahe hangat.',
        'Banyumanik, Semarang',
        'https://images.pexels.com/photos/5039042/pexels-photo-5039042.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.7,
        '{"monday":[],"tuesday":[{"open":"10:00","close":"21:00"}],"wednesday":[{"open":"10:00","close":"21:00"}],"thursday":[{"open":"10:00","close":"21:00"}],"friday":[{"open":"10:00","close":"21:00"}],"saturday":[{"open":"10:00","close":"21:00"}],"sunday":[{"open":"10:00","close":"21:00"}]}'::JSONB,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111104',
        'demo-warung-tembalang',
        'Soto & Nasi Campur Bu Rini',
        'Soto ayam bening dan nasi campur Semarang dengan lauk rumahan, ditemani perkedel dan es dawet.',
        'Tembalang, Semarang',
        'https://images.pexels.com/photos/16716576/pexels-photo-16716576.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.8,
        '{"monday":[{"open":"06:30","close":"21:00"}],"tuesday":[{"open":"06:30","close":"21:00"}],"wednesday":[{"open":"06:30","close":"21:00"}],"thursday":[{"open":"06:30","close":"21:00"}],"friday":[{"open":"06:30","close":"11:30"},{"open":"13:00","close":"21:00"}],"saturday":[{"open":"06:30","close":"21:00"}],"sunday":[{"open":"06:30","close":"21:00"}]}'::JSONB,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111105',
        'demo-dapur-simpang-lima',
        'Lumpia Semarang Mbak Rina',
        'Lumpia Semarang renyah dengan isian rebung dan ayam, tersedia juga nasi ayam kecap, sup tahu bakso, dan es campur.',
        'Simpang Lima, Semarang',
        'https://images.pexels.com/photos/36092422/pexels-photo-36092422.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.9,
        '{"monday":[{"open":"09:00","close":"20:30"}],"tuesday":[{"open":"09:00","close":"20:30"}],"wednesday":[{"open":"09:00","close":"20:30"}],"thursday":[{"open":"09:00","close":"20:30"}],"friday":[{"open":"09:00","close":"20:30"}],"saturday":[{"open":"09:00","close":"20:30"}],"sunday":[{"open":"09:00","close":"18:00"}]}'::JSONB,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111106',
        'demo-kantin-pedurungan',
        'Mie Ayam Bakso Mas Anto',
        'Mie ayam bakso dengan kuah kaldu gurih, nasi rames komplit, tahu gimbal, dan teh tarik.',
        'Pedurungan, Semarang',
        'https://images.pexels.com/photos/27365287/pexels-photo-27365287.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.5,
        '{"monday":[{"open":"07:00","close":"22:00"}],"tuesday":[{"open":"07:00","close":"22:00"}],"wednesday":[{"open":"07:00","close":"22:00"}],"thursday":[{"open":"07:00","close":"22:00"}],"friday":[{"open":"07:00","close":"22:00"}],"saturday":[{"open":"07:00","close":"22:00"}],"sunday":[{"open":"07:00","close":"20:00"}]}'::JSONB,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111107',
        'demo-rumah-makan-candisari',
        'Ayam Bakar & Nila Bu Yanti',
        'Ayam bakar madu dan ikan nila goreng dengan sambal tomat, tumis kangkung, dan es kelapa muda.',
        'Candisari, Semarang',
        'https://images.pexels.com/photos/34692790/pexels-photo-34692790.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.7,
        '{"monday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"tuesday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"wednesday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"thursday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"friday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"saturday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"22:00"}],"sunday":[{"open":"10:00","close":"14:00"},{"open":"16:00","close":"21:00"}]}'::JSONB,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111108',
        'demo-warung-gajahmungkur',
        'Rawon & Nasi Uduk Mas Bambang',
        'Rawon daging sapi berkuah kluwek, nasi uduk ayam, tempe mendoan pedas, dan kopi susu gula aren.',
        'Gajahmungkur, Semarang',
        'https://images.pexels.com/photos/930402/pexels-photo-930402.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.8,
        '{"monday":[{"open":"06:00","close":"21:00"}],"tuesday":[{"open":"06:00","close":"21:00"}],"wednesday":[{"open":"06:00","close":"21:00"}],"thursday":[{"open":"06:00","close":"21:00"}],"friday":[{"open":"06:00","close":"21:00"}],"saturday":[{"open":"06:00","close":"21:00"}],"sunday":[{"open":"06:00","close":"15:00"}]}'::JSONB,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111109',
        'demo-coffee-ngaliyan',
        'Kedai Kopi Senja',
        'Kedai kopi dengan kopi tubruk, matcha latte, croissant butter, dan cinnamon roll untuk teman bersantai.',
        'Ngaliyan, Semarang',
        'https://images.pexels.com/photos/8971633/pexels-photo-8971633.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.9,
        '{"monday":[{"open":"08:00","close":"22:00"}],"tuesday":[{"open":"08:00","close":"22:00"}],"wednesday":[{"open":"08:00","close":"22:00"}],"thursday":[{"open":"08:00","close":"22:00"}],"friday":[{"open":"08:00","close":"23:00"}],"saturday":[{"open":"08:00","close":"23:00"}],"sunday":[{"open":"09:00","close":"21:00"}]}'::JSONB,
        TRUE
    ),
    (
        '11111111-1111-4111-8111-111111111110',
        'demo-bakery-gunungpati',
        'Kafe & Roti Bukit Hijau',
        'Kafe dan toko roti dengan roti bakar cokelat, pancake pisang, burger sayur, dan spaghetti tomat.',
        'Gunungpati, Semarang',
        'https://images.pexels.com/photos/39240992/pexels-photo-39240992.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
        4.6,
        '{"monday":[],"tuesday":[{"open":"07:30","close":"20:00"}],"wednesday":[{"open":"07:30","close":"20:00"}],"thursday":[{"open":"07:30","close":"20:00"}],"friday":[{"open":"07:30","close":"20:00"}],"saturday":[{"open":"07:00","close":"21:00"}],"sunday":[{"open":"07:00","close":"21:00"}]}'::JSONB,
        TRUE
    )
ON CONFLICT (id) DO UPDATE
SET
    slug = EXCLUDED.slug,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    address = EXCLUDED.address,
    image_url = EXCLUDED.image_url,
    rating = EXCLUDED.rating,
    opening_hours = EXCLUDED.opening_hours,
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
    image_url TEXT NOT NULL,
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
    image_url,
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
    image_data.description,
    image_data.image_url,
    demo_data.base_price,
    demo_data.delta,
    demo_data.gofood_status,
    demo_data.grabfood_status
FROM (
    VALUES
        (5,  '11111111-1111-4111-8111-111111111101'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Nasi Goreng Kampung'::TEXT, 27000.00::NUMERIC, 1500.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (6,  '11111111-1111-4111-8111-111111111101'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'Jeruk Peras Dingin'::TEXT, 10000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (7,  '11111111-1111-4111-8111-111111111102'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Bakmi Ayam Jamur'::TEXT, 26000.00::NUMERIC, 1500.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (8,  '11111111-1111-4111-8111-111111111102'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'Tahu Bakso Goreng'::TEXT, 18000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (9,  '11111111-1111-4111-8111-111111111103'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Sate Ayam Bumbu Kacang'::TEXT, 32000.00::NUMERIC, 1500.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (10, '11111111-1111-4111-8111-111111111103'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Gado-Gado Sayur'::TEXT, 24000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (11, '11111111-1111-4111-8111-111111111103'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'Pisang Goreng Keju'::TEXT, 15000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (12, '11111111-1111-4111-8111-111111111103'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'Wedang Jahe'::TEXT, 12000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (13, '11111111-1111-4111-8111-111111111104'::UUID, '22222222-2222-4222-8222-222222222206'::UUID, 'Soto Ayam Bening'::TEXT, 25000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (14, '11111111-1111-4111-8111-111111111104'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Nasi Campur Semarang'::TEXT, 30000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (15, '11111111-1111-4111-8111-111111111104'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'Perkedel Kentang'::TEXT, 8000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (16, '11111111-1111-4111-8111-111111111104'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'Es Dawet Semarang'::TEXT, 14000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (17, '11111111-1111-4111-8111-111111111105'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'Lumpia Semarang'::TEXT, 20000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (18, '11111111-1111-4111-8111-111111111105'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Nasi Ayam Kecap'::TEXT, 28000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (19, '11111111-1111-4111-8111-111111111105'::UUID, '22222222-2222-4222-8222-222222222206'::UUID, 'Sup Tahu Bakso'::TEXT, 22000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (20, '11111111-1111-4111-8111-111111111105'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'Es Campur'::TEXT, 16000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (21, '11111111-1111-4111-8111-111111111106'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Mie Ayam Bakso'::TEXT, 27000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (22, '11111111-1111-4111-8111-111111111106'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Nasi Rames Komplit'::TEXT, 23000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (23, '11111111-1111-4111-8111-111111111106'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Tahu Gimbal'::TEXT, 21000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (24, '11111111-1111-4111-8111-111111111106'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'Teh Tarik'::TEXT, 13000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (25, '11111111-1111-4111-8111-111111111107'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Ayam Bakar Madu'::TEXT, 33000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (26, '11111111-1111-4111-8111-111111111107'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Ikan Nila Goreng'::TEXT, 35000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (27, '11111111-1111-4111-8111-111111111107'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Cah Kangkung Bawang'::TEXT, 19000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (28, '11111111-1111-4111-8111-111111111107'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'Es Kelapa Muda'::TEXT, 17000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (29, '11111111-1111-4111-8111-111111111108'::UUID, '22222222-2222-4222-8222-222222222206'::UUID, 'Rawon Daging Sapi'::TEXT, 34000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (30, '11111111-1111-4111-8111-111111111108'::UUID, '22222222-2222-4222-8222-222222222201'::UUID, 'Nasi Uduk Ayam'::TEXT, 29000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (31, '11111111-1111-4111-8111-111111111108'::UUID, '22222222-2222-4222-8222-222222222203'::UUID, 'Tempe Mendoan Pedas'::TEXT, 14000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (32, '11111111-1111-4111-8111-111111111108'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'Kopi Susu Gula Aren'::TEXT, 22000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (33, '11111111-1111-4111-8111-111111111109'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'Kopi Tubruk Ngaliyan'::TEXT, 12000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (34, '11111111-1111-4111-8111-111111111109'::UUID, '22222222-2222-4222-8222-222222222202'::UUID, 'Matcha Latte'::TEXT, 26000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (35, '11111111-1111-4111-8111-111111111109'::UUID, '22222222-2222-4222-8222-222222222204'::UUID, 'Croissant Butter'::TEXT, 24000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (36, '11111111-1111-4111-8111-111111111109'::UUID, '22222222-2222-4222-8222-222222222204'::UUID, 'Cinnamon Roll'::TEXT, 23000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (37, '11111111-1111-4111-8111-111111111110'::UUID, '22222222-2222-4222-8222-222222222204'::UUID, 'Roti Bakar Cokelat'::TEXT, 18000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (38, '11111111-1111-4111-8111-111111111110'::UUID, '22222222-2222-4222-8222-222222222204'::UUID, 'Pancake Pisang'::TEXT, 21000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (39, '11111111-1111-4111-8111-111111111110'::UUID, '22222222-2222-4222-8222-222222222205'::UUID, 'Burger Sayur'::TEXT, 30000.00::NUMERIC, -1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT),
        (40, '11111111-1111-4111-8111-111111111110'::UUID, '22222222-2222-4222-8222-222222222205'::UUID, 'Spaghetti Tomat'::TEXT, 32000.00::NUMERIC, 1000.00::NUMERIC, 'available'::TEXT, 'available'::TEXT)
) AS demo_data (
    n,
    restaurant_id,
    category_id,
    name,
    base_price,
    delta,
    gofood_status,
    grabfood_status
)
JOIN (
    VALUES
        (5,  'https://images.pexels.com/photos/37171028/pexels-photo-37171028.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Nasi goreng berbumbu terasi dan kecap dengan suwiran ayam serta telur.'::TEXT),
        (6,  'https://images.pexels.com/photos/18679302/pexels-photo-18679302.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Perasan jeruk segar dengan es batu, rasa manis asam yang menyegarkan.'::TEXT),
        (7,  'https://images.pexels.com/photos/30392957/pexels-photo-30392957.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Bakmi kenyal dengan ayam kecap, jamur, dan kuah kaldu gurih.'::TEXT),
        (8,  'https://images.pexels.com/photos/36010457/pexels-photo-36010457.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Tahu isi bakso yang digoreng renyah, disajikan dengan sambal kecap.'::TEXT),
        (9,  'https://images.pexels.com/photos/33434049/pexels-photo-33434049.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Tusuk sate ayam bakar dengan bumbu kacang manis gurih dan acar segar.'::TEXT),
        (10, 'https://images.pexels.com/photos/31336123/pexels-photo-31336123.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Sayuran rebus, tahu, tempe, dan telur dengan siraman bumbu kacang.'::TEXT),
        (11, 'https://images.pexels.com/photos/37048319/pexels-photo-37048319.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Pisang goreng hangat bertabur keju parut dan sedikit susu kental manis.'::TEXT),
        (12, 'https://images.pexels.com/photos/9399395/pexels-photo-9399395.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Minuman jahe hangat dengan gula aren dan serai, pas untuk cuaca dingin.'::TEXT),
        (13, 'https://images.pexels.com/photos/37081083/pexels-photo-37081083.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Soto berkuah bening dengan ayam suwir, tauge, dan taburan bawang goreng.'::TEXT),
        (14, 'https://images.pexels.com/photos/37107004/pexels-photo-37107004.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Nasi dengan aneka lauk khas Semarang, sayuran, dan sambal dalam satu piring.'::TEXT),
        (15, 'https://images.pexels.com/photos/14734398/pexels-photo-14734398.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Perkedel kentang goreng berbalut tepung dengan isian lembut dan gurih.'::TEXT),
        (16, 'https://images.pexels.com/photos/37106997/pexels-photo-37106997.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Es dawet dengan cendol kenyal, santan, dan gula merah yang manis segar.'::TEXT),
        (17, 'https://images.pexels.com/photos/5347054/pexels-photo-5347054.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Lumpia renyah berisi rebung, ayam, dan telur, disajikan dengan saus kental.'::TEXT),
        (18, 'https://images.pexels.com/photos/36853609/pexels-photo-36853609.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Nasi dengan ayam kecap manis gurih dan irisan sayuran segar.'::TEXT),
        (19, 'https://images.pexels.com/photos/40430563/pexels-photo-40430563.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Kuah kaldu hangat berisi tahu, bakso sapi, dan sayuran hijau.'::TEXT),
        (20, 'https://images.pexels.com/photos/37105588/pexels-photo-37105588.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Es serut dengan aneka buah, jeli, dan siraman sirup manis.'::TEXT),
        (21, 'https://images.pexels.com/photos/15862938/pexels-photo-15862938.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Mie kuning dengan ayam kecap, bakso sapi, dan kuah kaldu yang harum.'::TEXT),
        (22, 'https://images.pexels.com/photos/37320402/pexels-photo-37320402.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Nasi dengan pilihan lauk harian, sayur, dan sambal khas warung.'::TEXT),
        (23, 'https://images.pexels.com/photos/37113568/pexels-photo-37113568.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Tahu goreng, lontong, dan taoge dengan bumbu kacang pedas manis.'::TEXT),
        (24, 'https://images.pexels.com/photos/13377433/pexels-photo-13377433.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Teh susu kental yang ditarik hingga berbusa, hangat dan manis.'::TEXT),
        (25, 'https://images.pexels.com/photos/37179941/pexels-photo-37179941.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Ayam bakar dengan olesan madu dan bumbu rempah, manis gurih meresap.'::TEXT),
        (26, 'https://images.pexels.com/photos/37179947/pexels-photo-37179947.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Ikan nila goreng renyah dengan sambal tomat dan lalapan segar.'::TEXT),
        (27, 'https://images.pexels.com/photos/7361029/pexels-photo-7361029.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Tumis kangkung renyah dengan bawang putih dan cabai, gurih dan segar.'::TEXT),
        (28, 'https://images.pexels.com/photos/7303429/pexels-photo-7303429.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Air kelapa muda segar dengan es, disajikan langsung dalam tempurung.'::TEXT),
        (29, 'https://images.pexels.com/photos/29060680/pexels-photo-29060680.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Sup daging sapi berkuah kluwek khas Jawa Timur dengan taoge dan sambal.'::TEXT),
        (30, 'https://images.pexels.com/photos/32909265/pexels-photo-32909265.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Nasi uduk gurih dengan ayam goreng, sambal terasi, dan lalapan.'::TEXT),
        (31, 'https://images.pexels.com/photos/37090664/pexels-photo-37090664.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Tempe mendoan goreng dengan bumbu pedas dan sambal kecap.'::TEXT),
        (32, 'https://images.pexels.com/photos/5914523/pexels-photo-5914523.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Espresso dengan susu segar dan gula aren, manis karamel yang lembut.'::TEXT),
        (33, 'https://images.pexels.com/photos/19873647/pexels-photo-19873647.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Kopi robusta seduh tubruk dengan aroma kuat dan rasa pahit bersih.'::TEXT),
        (34, 'https://images.pexels.com/photos/8634757/pexels-photo-8634757.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Matcha dengan susu segar yang lembut dan sedikit manis.'::TEXT),
        (35, 'https://images.pexels.com/photos/36558499/pexels-photo-36558499.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Croissant berlapis mentega yang renyah di luar dan lembut di dalam.'::TEXT),
        (36, 'https://images.pexels.com/photos/9443532/pexels-photo-9443532.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Roti gulung kayu manis dengan lapisan gula lembut yang harum.'::TEXT),
        (37, 'https://images.pexels.com/photos/6966407/pexels-photo-6966407.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Roti bakar hangat dengan olesan cokelat lumer dan sedikit mentega.'::TEXT),
        (38, 'https://images.pexels.com/photos/6896535/pexels-photo-6896535.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Pancake lembut dengan irisan pisang dan siraman madu.'::TEXT),
        (39, 'https://images.pexels.com/photos/20722055/pexels-photo-20722055.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Burger dengan patty sayur, selada, tomat, dan saus spesial.'::TEXT),
        (40, 'https://images.pexels.com/photos/7094344/pexels-photo-7094344.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT, 'Spaghetti dengan saus tomat segar, bawang putih, dan taburan rempah.'::TEXT)
) AS image_data (n, image_url, description) ON image_data.n = demo_data.n;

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
    image_url,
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
        'Pilihan Ukuran Porsi',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444407',
        '33333333-3333-4333-8333-333333333309',
        'Tingkat Kepedasan',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444408',
        '33333333-3333-4333-8333-333333333313',
        'Tambahan Nasi',
        FALSE,
        0,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444409',
        '33333333-3333-4333-8333-333333333317',
        'Tambahan Saus',
        FALSE,
        0,
        2
    ),
    (
        '44444444-4444-4444-8444-444444444410',
        '33333333-3333-4333-8333-333333333321',
        'Tambahan Topping Mie',
        FALSE,
        0,
        2
    ),
    (
        '44444444-4444-4444-8444-444444444411',
        '33333333-3333-4333-8333-333333333325',
        'Pilihan Sambal',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444412',
        '33333333-3333-4333-8333-333333333329',
        'Pilihan Daging',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444413',
        '33333333-3333-4333-8333-333333333333',
        'Pilihan Ukuran Gelas',
        TRUE,
        1,
        1
    ),
    (
        '44444444-4444-4444-8444-444444444414',
        '33333333-3333-4333-8333-333333333337',
        'Pilihan Topping Roti',
        FALSE,
        0,
        2
    ),
    (
        '44444444-4444-4444-8444-444444444415',
        '33333333-3333-4333-8333-333333333339',
        'Pilihan Patty',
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
    ('55555555-5555-4555-8555-555555555512', '44444444-4444-4444-8444-444444444406', 'Regular', 0),
    ('55555555-5555-4555-8555-555555555513', '44444444-4444-4444-8444-444444444406', 'Large', 4000),
    ('55555555-5555-4555-8555-555555555514', '44444444-4444-4444-8444-444444444407', 'Tidak Pedas', 0),
    ('55555555-5555-4555-8555-555555555515', '44444444-4444-4444-8444-444444444407', 'Sedang', 0),
    ('55555555-5555-4555-8555-555555555516', '44444444-4444-4444-8444-444444444407', 'Pedas', 0),
    ('55555555-5555-4555-8555-555555555517', '44444444-4444-4444-8444-444444444408', 'Nasi Putih', 3000),
    ('55555555-5555-4555-8555-555555555518', '44444444-4444-4444-8444-444444444408', 'Nasi Merah', 4000),
    ('55555555-5555-4555-8555-555555555519', '44444444-4444-4444-8444-444444444409', 'Saus Bawang', 1000),
    ('55555555-5555-4555-8555-555555555520', '44444444-4444-4444-8444-444444444409', 'Saus Pedas', 1000),
    ('55555555-5555-4555-8555-555555555521', '44444444-4444-4444-8444-444444444410', 'Bakso Sapi', 6000),
    ('55555555-5555-4555-8555-555555555522', '44444444-4444-4444-8444-444444444410', 'Pangsit Goreng', 4000),
    ('55555555-5555-4555-8555-555555555523', '44444444-4444-4444-8444-444444444410', 'Telur Rebus', 3000),
    ('55555555-5555-4555-8555-555555555524', '44444444-4444-4444-8444-444444444411', 'Sambal Kecap', 0),
    ('55555555-5555-4555-8555-555555555525', '44444444-4444-4444-8444-444444444411', 'Sambal Bawang', 0),
    ('55555555-5555-4555-8555-555555555526', '44444444-4444-4444-8444-444444444412', 'Daging Sapi', 0),
    ('55555555-5555-4555-8555-555555555527', '44444444-4444-4444-8444-444444444412', 'Daging Ayam', 0),
    ('55555555-5555-4555-8555-555555555528', '44444444-4444-4444-8444-444444444413', 'Regular', 0),
    ('55555555-5555-4555-8555-555555555529', '44444444-4444-4444-8444-444444444413', 'Large', 3000),
    ('55555555-5555-4555-8555-555555555530', '44444444-4444-4444-8444-444444444414', 'Keju', 3000),
    ('55555555-5555-4555-8555-555555555531', '44444444-4444-4444-8444-444444444414', 'Cokelat', 2000),
    ('55555555-5555-4555-8555-555555555532', '44444444-4444-4444-8444-444444444414', 'Kacang', 2000),
    ('55555555-5555-4555-8555-555555555533', '44444444-4444-4444-8444-444444444415', 'Patty Sayur', 0),
    ('55555555-5555-4555-8555-555555555534', '44444444-4444-4444-8444-444444444415', 'Patty Tempe', 0),
    ('55555555-5555-4555-8555-555555555535', '44444444-4444-4444-8444-444444444415', 'Patty Ayam', 4000)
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
-- Both demo platforms are consistently available for comparison.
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

-- =====================================================
-- 18. DEMO PLATFORM VOUCHERS (2)
-- Backend-managed default vouchers for price comparison.
-- These are fictional demo vouchers, not official campaigns.
-- =====================================================

INSERT INTO public.platform_vouchers (
    id,
    platform_id,
    code,
    title,
    description,
    discount_type,
    discount_value,
    max_discount,
    min_transaction,
    currency,
    starts_at,
    ends_at,
    terms,
    verification_status,
    source_type,
    external_voucher_id,
    is_active
)
SELECT
    voucher_data.id,
    platform.id,
    voucher_data.code,
    voucher_data.title,
    voucher_data.description,
    voucher_data.discount_type,
    voucher_data.discount_value,
    voucher_data.max_discount,
    voucher_data.min_transaction,
    voucher_data.currency,
    voucher_data.starts_at,
    voucher_data.ends_at,
    voucher_data.terms,
    'unverified',
    'demo',
    NULL,
    TRUE
FROM (
    VALUES
        (
            '99999999-9999-4999-8999-999999999901'::UUID,
            'gofood'::TEXT,
            'DEMO10'::TEXT,
            'Diskon Demo GoFood 10%'::TEXT,
            'Voucher simulasi demo untuk perbandingan harga, bukan voucher resmi platform.'::TEXT,
            'percentage'::TEXT,
            10.00::NUMERIC(12, 2),
            15000.00::NUMERIC(12, 2),
            0.00::NUMERIC(12, 2),
            'IDR'::TEXT,
            '2026-01-01T00:00:00+07:00'::TIMESTAMPTZ,
            '2099-12-31T23:59:59+07:00'::TIMESTAMPTZ,
            'Voucher dummy tanpa minimum transaksi untuk data demo.'::TEXT
        ),
        (
            '99999999-9999-4999-8999-999999999902'::UUID,
            'grabfood'::TEXT,
            'GRAB15'::TEXT,
            'Diskon Demo GrabFood 15%'::TEXT,
            'Voucher simulasi demo untuk perbandingan harga, bukan voucher resmi platform.'::TEXT,
            'percentage'::TEXT,
            15.00::NUMERIC(12, 2),
            20000.00::NUMERIC(12, 2),
            0.00::NUMERIC(12, 2),
            'IDR'::TEXT,
            '2026-01-01T00:00:00+07:00'::TIMESTAMPTZ,
            '2099-12-31T23:59:59+07:00'::TIMESTAMPTZ,
            'Voucher dummy tanpa minimum transaksi untuk data demo.'::TEXT
        )
) AS voucher_data (
    id,
    platform_code,
    code,
    title,
    description,
    discount_type,
    discount_value,
    max_discount,
    min_transaction,
    currency,
    starts_at,
    ends_at,
    terms
)
JOIN public.platforms AS platform
    ON platform.code = voucher_data.platform_code
ON CONFLICT (platform_id, code) DO UPDATE
SET
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    discount_type = EXCLUDED.discount_type,
    discount_value = EXCLUDED.discount_value,
    max_discount = EXCLUDED.max_discount,
    min_transaction = EXCLUDED.min_transaction,
    currency = EXCLUDED.currency,
    starts_at = EXCLUDED.starts_at,
    ends_at = EXCLUDED.ends_at,
    terms = EXCLUDED.terms,
    verification_status = EXCLUDED.verification_status,
    source_type = EXCLUDED.source_type,
    external_voucher_id = EXCLUDED.external_voucher_id,
    is_active = EXCLUDED.is_active,
    updated_at = NOW();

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

-- 5) Catalog images and platform URL placeholders.
--    Expected: restaurants_without_images = 0,
--              products_without_images = 0,
--              offers_without_url = 80.
-- SELECT
--     count(*) FILTER (WHERE image_url IS NULL) AS restaurants_without_images
-- FROM public.restaurants
-- WHERE id::TEXT LIKE '11111111-1111-4111-8111-%';
-- SELECT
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
