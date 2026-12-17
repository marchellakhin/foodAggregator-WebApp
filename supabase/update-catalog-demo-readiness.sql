-- =====================================================
-- BITE N BYTE - FINAL DEMO CATALOG UPDATE
-- Jalankan manual di Supabase SQL Editor.
-- Tidak dijalankan otomatis oleh aplikasi.
--
-- Isi update:
--   1. Nama, deskripsi, dan alamat final 10 restoran demo.
--   2. Nama menu "Nasi Rames Pedurungan" -> "Nasi Rames Komplit".
--   3. Merapikan nama, deskripsi, alamat, dan gambar row hasil
--      import test (DEMO Warung Import / DEMO Nasi Import Spesial),
--      lalu menonaktifkannya tanpa menghapus data.
--
-- Tidak mengubah UUID, slug, harga, riwayat harga, ketersediaan,
-- source_type, external ID, product_url, atau relasi.
-- =====================================================

BEGIN;

-- -----------------------------------------------------
-- PREVIEW DATA SAAT INI
-- -----------------------------------------------------
SELECT
    r.id,
    r.slug,
    r.name AS nama_sekarang,
    r.is_active,
    r.image_url
FROM public.restaurants AS r
WHERE r.id IN (
    '11111111-1111-4111-8111-111111111101'::UUID,
    '11111111-1111-4111-8111-111111111102'::UUID,
    '11111111-1111-4111-8111-111111111103'::UUID,
    '11111111-1111-4111-8111-111111111104'::UUID,
    '11111111-1111-4111-8111-111111111105'::UUID,
    '11111111-1111-4111-8111-111111111106'::UUID,
    '11111111-1111-4111-8111-111111111107'::UUID,
    '11111111-1111-4111-8111-111111111108'::UUID,
    '11111111-1111-4111-8111-111111111109'::UUID,
    '11111111-1111-4111-8111-111111111110'::UUID,
    'a288ab7b-fa3e-4d80-bcd5-c2ebd5a907f4'::UUID
)
ORDER BY r.id;

SELECT
    p.id,
    p.restaurant_id,
    p.name AS nama_sekarang,
    p.is_active,
    p.image_url
FROM public.products AS p
WHERE p.id IN (
    '33333333-3333-4333-8333-333333333322'::UUID,
    '10397ec5-1784-4fde-9556-7f04dc61fc51'::UUID
)
ORDER BY p.id;

-- -----------------------------------------------------
-- 1. 10 RESTORAN DEMO - nama, deskripsi, alamat final
-- -----------------------------------------------------
CREATE TEMP TABLE tmp_final_demo_restaurants (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    address TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO tmp_final_demo_restaurants (id, name, description, address)
VALUES
    ('11111111-1111-4111-8111-111111111101'::UUID, 'Dapur Pandan Semarang', 'Masakan rumahan dengan nasi dan lauk panggang berbumbu, lengkap dengan pilihan minuman segar untuk makan siang maupun malam.', 'Semarang'),
    ('11111111-1111-4111-8111-111111111102'::UUID, 'Warung Melati Semarang', 'Warung sederhana yang menyajikan mie goreng, bakmi, dan camilan hangat dengan cita rasa rumahan.', 'Semarang'),
    ('11111111-1111-4111-8111-111111111103'::UUID, 'Sate & Gado-Gado Bu Lastri', 'Sate ayam bakar dan gado-gado dengan bumbu kacang khas, lengkap dengan camilan goreng dan wedang jahe hangat.', 'Banyumanik, Semarang'),
    ('11111111-1111-4111-8111-111111111104'::UUID, 'Soto & Nasi Campur Bu Rini', 'Soto ayam bening dan nasi campur Semarang dengan lauk rumahan, ditemani perkedel dan es dawet.', 'Tembalang, Semarang'),
    ('11111111-1111-4111-8111-111111111105'::UUID, 'Lumpia Semarang Mbak Rina', 'Lumpia Semarang renyah dengan isian rebung dan ayam, tersedia juga nasi ayam kecap, sup tahu bakso, dan es campur.', 'Simpang Lima, Semarang'),
    ('11111111-1111-4111-8111-111111111106'::UUID, 'Mie Ayam Bakso Mas Anto', 'Mie ayam bakso dengan kuah kaldu gurih, nasi rames komplit, tahu gimbal, dan teh tarik.', 'Pedurungan, Semarang'),
    ('11111111-1111-4111-8111-111111111107'::UUID, 'Ayam Bakar & Nila Bu Yanti', 'Ayam bakar madu dan ikan nila goreng dengan sambal tomat, tumis kangkung, dan es kelapa muda.', 'Candisari, Semarang'),
    ('11111111-1111-4111-8111-111111111108'::UUID, 'Rawon & Nasi Uduk Mas Bambang', 'Rawon daging sapi berkuah kluwek, nasi uduk ayam, tempe mendoan pedas, dan kopi susu gula aren.', 'Gajahmungkur, Semarang'),
    ('11111111-1111-4111-8111-111111111109'::UUID, 'Kedai Kopi Senja', 'Kedai kopi dengan kopi tubruk, matcha latte, croissant butter, dan cinnamon roll untuk teman bersantai.', 'Ngaliyan, Semarang'),
    ('11111111-1111-4111-8111-111111111110'::UUID, 'Kafe & Roti Bukit Hijau', 'Kafe dan toko roti dengan roti bakar cokelat, pancake pisang, burger sayur, dan spaghetti tomat.', 'Gunungpati, Semarang');

UPDATE public.restaurants AS r
SET
    name = t.name,
    description = t.description,
    address = t.address,
    updated_at = NOW()
FROM tmp_final_demo_restaurants AS t
WHERE r.id = t.id;

-- -----------------------------------------------------
-- 2. MENU YANG DISELARASKAN
-- -----------------------------------------------------
UPDATE public.products AS p
SET
    name = 'Nasi Rames Komplit',
    updated_at = NOW()
WHERE p.id = '33333333-3333-4333-8333-333333333322'::UUID
  AND p.restaurant_id = '11111111-1111-4111-8111-111111111106'::UUID;

-- -----------------------------------------------------
-- 3. ROW HASIL IMPORT TEST - dirapikan lalu dinonaktifkan
--    Data tidak dihapus; harga dan riwayat tetap tersimpan.
-- -----------------------------------------------------
UPDATE public.restaurants AS r
SET
    name = 'Nasi Liwet Bu Sekar',
    description = 'Kedai nasi liwet rumahan dengan ayam kampung suwir, sambal terasi, dan lalapan segar.',
    address = 'Banyumanik, Semarang',
    image_url = 'https://images.pexels.com/photos/37065217/pexels-photo-37065217.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
    is_active = FALSE,
    updated_at = NOW()
WHERE r.id = 'a288ab7b-fa3e-4d80-bcd5-c2ebd5a907f4'::UUID
  AND r.slug = 'demo-warung-import';

UPDATE public.products AS p
SET
    name = 'Nasi Liwet Ayam Kampung',
    description = 'Nasi liwet gurih dengan ayam kampung suwir, sambal terasi, dan lalapan segar.',
    image_url = 'https://images.pexels.com/photos/37124132/pexels-photo-37124132.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800',
    is_active = FALSE,
    updated_at = NOW()
WHERE p.id = '10397ec5-1784-4fde-9556-7f04dc61fc51'::UUID
  AND p.restaurant_id = 'a288ab7b-fa3e-4d80-bcd5-c2ebd5a907f4'::UUID;

UPDATE public.platform_offers AS o
SET
    is_active = FALSE,
    updated_at = NOW()
WHERE o.product_id = '10397ec5-1784-4fde-9556-7f04dc61fc51'::UUID;

COMMIT;
