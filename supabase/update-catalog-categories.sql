-- =====================================================
-- BITE N BYTE - CATEGORY FINAL UPDATE
-- Jalankan manual di Supabase SQL Editor.
-- Tidak dijalankan otomatis oleh aplikasi.
--
-- Isi update:
--   1. Nama dan deskripsi final 6 kategori sesuai menu aktual.
--   2. Memindahkan Mie Ayam Bakso dan Tahu Gimbal ke Makanan Utama.
--   3. Tidak menghapus kategori: seluruh 6 kategori aktif dan memiliki menu.
--
-- Tidak mengubah UUID, slug, harga, ketersediaan, gambar, atau
-- data teknis lain.
-- =====================================================

BEGIN;

-- -----------------------------------------------------
-- PREVIEW KONDISI SAAT INI
-- -----------------------------------------------------
SELECT
    c.id,
    c.name AS nama_sekarang,
    c.description AS deskripsi_sekarang,
    c.is_active,
    COUNT(p.id) FILTER (WHERE p.is_active) AS menu_aktif
FROM public.categories AS c
LEFT JOIN public.products AS p ON p.category_id = c.id
GROUP BY c.id, c.name, c.description, c.is_active
ORDER BY c.id;

SELECT
    p.id,
    p.name AS nama_menu,
    p.category_id AS kategori_sekarang,
    c.name AS nama_kategori_sekarang
FROM public.products AS p
LEFT JOIN public.categories AS c ON c.id = p.category_id
WHERE p.id IN (
    '33333333-3333-4333-8333-333333333321'::UUID,
    '33333333-3333-4333-8333-333333333323'::UUID
)
ORDER BY p.id;

-- -----------------------------------------------------
-- 1. 6 KATEGORI FINAL - nama dan deskripsi
-- -----------------------------------------------------
CREATE TEMP TABLE tmp_final_demo_categories (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO tmp_final_demo_categories (id, name, description)
VALUES
    ('22222222-2222-4222-8222-222222222201'::UUID, 'Makanan Utama', 'Aneka nasi, mie, sate, gado-gado, tahu gimbal, dan lauk pilihan yang mengenyangkan.'),
    ('22222222-2222-4222-8222-222222222202'::UUID, 'Minuman & Kopi', 'Pilihan es, wedang hangat, dan racikan kopi seperti es teh, es dawet, kopi susu gula aren, dan matcha latte.'),
    ('22222222-2222-4222-8222-222222222203'::UUID, 'Camilan & Gorengan', 'Aneka camilan gurih dan manis seperti tempe mendoan, tahu bakso, perkedel, lumpia, dan pisang goreng.'),
    ('22222222-2222-4222-8222-222222222204'::UUID, 'Roti & Dessert', 'Pilihan croissant, cinnamon roll, roti bakar, dan pancake untuk teman minum kopi atau penutup makan.'),
    ('22222222-2222-4222-8222-222222222205'::UUID, 'Burger & Pasta', 'Burger sayur dan spaghetti tomat bergaya barat dengan bahan yang akrab di lidah.'),
    ('22222222-2222-4222-8222-222222222206'::UUID, 'Sup & Berkuah', 'Sajian berkuah hangat seperti soto ayam, sup tahu bakso, dan rawon dengan kaldu gurih.');

SELECT
    t.id,
    c.name AS nama_sekarang,
    t.name AS nama_baru,
    c.description AS deskripsi_sekarang,
    t.description AS deskripsi_baru
FROM tmp_final_demo_categories AS t
LEFT JOIN public.categories AS c ON c.id = t.id
ORDER BY t.id;

UPDATE public.categories AS c
SET
    name = t.name,
    description = t.description
FROM tmp_final_demo_categories AS t
WHERE c.id = t.id;

-- -----------------------------------------------------
-- 2. PEMETAAN MENU YANG DISELARASKAN
--    Mie Ayam Bakso: Sup & Berkuah -> Makanan Utama
--    Tahu Gimbal: Camilan -> Makanan Utama
-- -----------------------------------------------------
UPDATE public.products AS p
SET
    category_id = '22222222-2222-4222-8222-222222222201'::UUID,
    updated_at = NOW()
WHERE p.id IN (
    '33333333-3333-4333-8333-333333333321'::UUID,
    '33333333-3333-4333-8333-333333333323'::UUID
);

-- -----------------------------------------------------
-- VERIFIKASI HASIL
-- Target: Makanan Utama 15, Minuman & Kopi 10,
-- Camilan & Gorengan 6, Roti & Dessert 4,
-- Burger & Pasta 2, Sup & Berkuah 3.
-- -----------------------------------------------------
SELECT
    c.id,
    c.name,
    COUNT(p.id) FILTER (WHERE p.is_active) AS menu_aktif,
    STRING_AGG(p.name, ', ' ORDER BY p.name)
        FILTER (WHERE p.is_active) AS daftar_menu
FROM public.categories AS c
LEFT JOIN public.products AS p ON p.category_id = c.id
GROUP BY c.id, c.name
ORDER BY c.id;

COMMIT;
