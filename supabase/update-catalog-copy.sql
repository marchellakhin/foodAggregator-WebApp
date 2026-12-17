-- =====================================================
-- BITE N BYTE - CATALOG COPY UPDATES
-- Jalankan manual di Supabase SQL Editor.
-- Mengubah copy yang terlihat pengguna berdasarkan UUID exact:
--   6 kategori, 10 restoran, 40 produk, 15 variant group,
--   dan 35 variant option.
-- Tidak mengubah image_url, slug, harga, relasi, UUID, atau
-- data teknis. Setiap SELECT preview menampilkan nilai saat
-- ini dan nilai baru sebelum UPDATE dijalankan.
-- =====================================================

BEGIN;

-- -----------------------------------------------------
-- 1. KATEGORI (6) - name, description
-- -----------------------------------------------------
CREATE TEMP TABLE tmp_catalog_copy_categories (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO tmp_catalog_copy_categories (id, name, description)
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
FROM tmp_catalog_copy_categories AS t
LEFT JOIN public.categories AS c ON c.id = t.id
ORDER BY t.id;

UPDATE public.categories AS c
SET
    name = t.name,
    description = t.description
FROM tmp_catalog_copy_categories AS t
WHERE c.id = t.id;

-- -----------------------------------------------------
-- 2. RESTORAN (10) - name, description, address
-- -----------------------------------------------------
CREATE TEMP TABLE tmp_catalog_copy_restaurants (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    address TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO tmp_catalog_copy_restaurants (id, name, description, address)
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

SELECT
    t.id,
    r.slug,
    r.name AS nama_sekarang,
    t.name AS nama_baru,
    r.description AS deskripsi_sekarang,
    t.description AS deskripsi_baru,
    r.address AS alamat_sekarang,
    t.address AS alamat_baru
FROM tmp_catalog_copy_restaurants AS t
LEFT JOIN public.restaurants AS r ON r.id = t.id
ORDER BY t.id;

UPDATE public.restaurants AS r
SET
    name = t.name,
    description = t.description,
    address = t.address
FROM tmp_catalog_copy_restaurants AS t
WHERE r.id = t.id;

-- -----------------------------------------------------
-- 3. PRODUK (40) - name, description
-- -----------------------------------------------------
CREATE TEMP TABLE tmp_catalog_copy_products (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO tmp_catalog_copy_products (id, name, description)
VALUES
    ('33333333-3333-4333-8333-333333333301'::UUID, 'Nasi Ayam Panggang Sambal', 'Nasi hangat dengan ayam panggang berbumbu dan sambal pedas yang menggugah selera.'),
    ('33333333-3333-4333-8333-333333333302'::UUID, 'Es Teh Manis', 'Teh seduh dingin dengan manis yang pas, cocok menemani hidangan berbumbu.'),
    ('33333333-3333-4333-8333-333333333303'::UUID, 'Mie Goreng Jawa', 'Mie goreng bumbu kecap khas Jawa dengan sayuran dan aroma bawang yang harum.'),
    ('33333333-3333-4333-8333-333333333304'::UUID, 'Tempe Mendoan', 'Irisan tempe tipis berselimut adonan gurih, digoreng setengah matang dengan sambal kecap.'),
    ('33333333-3333-4333-8333-333333333305'::UUID, 'Nasi Goreng Kampung', 'Nasi goreng berbumbu terasi dan kecap dengan suwiran ayam serta telur.'),
    ('33333333-3333-4333-8333-333333333306'::UUID, 'Jeruk Peras Dingin', 'Perasan jeruk segar dengan es batu, rasa manis asam yang menyegarkan.'),
    ('33333333-3333-4333-8333-333333333307'::UUID, 'Bakmi Ayam Jamur', 'Bakmi kenyal dengan ayam kecap, jamur, dan kuah kaldu gurih.'),
    ('33333333-3333-4333-8333-333333333308'::UUID, 'Tahu Bakso Goreng', 'Tahu isi bakso yang digoreng renyah, disajikan dengan sambal kecap.'),
    ('33333333-3333-4333-8333-333333333309'::UUID, 'Sate Ayam Bumbu Kacang', 'Tusuk sate ayam bakar dengan bumbu kacang manis gurih dan acar segar.'),
    ('33333333-3333-4333-8333-333333333310'::UUID, 'Gado-Gado Sayur', 'Sayuran rebus, tahu, tempe, dan telur dengan siraman bumbu kacang.'),
    ('33333333-3333-4333-8333-333333333311'::UUID, 'Pisang Goreng Keju', 'Pisang goreng hangat bertabur keju parut dan sedikit susu kental manis.'),
    ('33333333-3333-4333-8333-333333333312'::UUID, 'Wedang Jahe', 'Minuman jahe hangat dengan gula aren dan serai, pas untuk cuaca dingin.'),
    ('33333333-3333-4333-8333-333333333313'::UUID, 'Soto Ayam Bening', 'Soto berkuah bening dengan ayam suwir, tauge, dan taburan bawang goreng.'),
    ('33333333-3333-4333-8333-333333333314'::UUID, 'Nasi Campur Semarang', 'Nasi dengan aneka lauk khas Semarang, sayuran, dan sambal dalam satu piring.'),
    ('33333333-3333-4333-8333-333333333315'::UUID, 'Perkedel Kentang', 'Perkedel kentang goreng berbalut tepung dengan isian lembut dan gurih.'),
    ('33333333-3333-4333-8333-333333333316'::UUID, 'Es Dawet Semarang', 'Es dawet dengan cendol kenyal, santan, dan gula merah yang manis segar.'),
    ('33333333-3333-4333-8333-333333333317'::UUID, 'Lumpia Semarang', 'Lumpia renyah berisi rebung, ayam, dan telur, disajikan dengan saus kental.'),
    ('33333333-3333-4333-8333-333333333318'::UUID, 'Nasi Ayam Kecap', 'Nasi dengan ayam kecap manis gurih dan irisan sayuran segar.'),
    ('33333333-3333-4333-8333-333333333319'::UUID, 'Sup Tahu Bakso', 'Kuah kaldu hangat berisi tahu, bakso sapi, dan sayuran hijau.'),
    ('33333333-3333-4333-8333-333333333320'::UUID, 'Es Campur', 'Es serut dengan aneka buah, jeli, dan siraman sirup manis.'),
    ('33333333-3333-4333-8333-333333333321'::UUID, 'Mie Ayam Bakso', 'Mie kuning dengan ayam kecap, bakso sapi, dan kuah kaldu yang harum.'),
    ('33333333-3333-4333-8333-333333333322'::UUID, 'Nasi Rames Komplit', 'Nasi dengan pilihan lauk harian, sayur, dan sambal khas warung.'),
    ('33333333-3333-4333-8333-333333333323'::UUID, 'Tahu Gimbal', 'Tahu goreng, lontong, dan taoge dengan bumbu kacang pedas manis.'),
    ('33333333-3333-4333-8333-333333333324'::UUID, 'Teh Tarik', 'Teh susu kental yang ditarik hingga berbusa, hangat dan manis.'),
    ('33333333-3333-4333-8333-333333333325'::UUID, 'Ayam Bakar Madu', 'Ayam bakar dengan olesan madu dan bumbu rempah, manis gurih meresap.'),
    ('33333333-3333-4333-8333-333333333326'::UUID, 'Ikan Nila Goreng', 'Ikan nila goreng renyah dengan sambal tomat dan lalapan segar.'),
    ('33333333-3333-4333-8333-333333333327'::UUID, 'Cah Kangkung Bawang', 'Tumis kangkung renyah dengan bawang putih dan cabai, gurih dan segar.'),
    ('33333333-3333-4333-8333-333333333328'::UUID, 'Es Kelapa Muda', 'Air kelapa muda segar dengan es, disajikan langsung dalam tempurung.'),
    ('33333333-3333-4333-8333-333333333329'::UUID, 'Rawon Daging Sapi', 'Sup daging sapi berkuah kluwek khas Jawa Timur dengan taoge dan sambal.'),
    ('33333333-3333-4333-8333-333333333330'::UUID, 'Nasi Uduk Ayam', 'Nasi uduk gurih dengan ayam goreng, sambal terasi, dan lalapan.'),
    ('33333333-3333-4333-8333-333333333331'::UUID, 'Tempe Mendoan Pedas', 'Tempe mendoan goreng dengan bumbu pedas dan sambal kecap.'),
    ('33333333-3333-4333-8333-333333333332'::UUID, 'Kopi Susu Gula Aren', 'Espresso dengan susu segar dan gula aren, manis karamel yang lembut.'),
    ('33333333-3333-4333-8333-333333333333'::UUID, 'Kopi Tubruk Ngaliyan', 'Kopi robusta seduh tubruk dengan aroma kuat dan rasa pahit bersih.'),
    ('33333333-3333-4333-8333-333333333334'::UUID, 'Matcha Latte', 'Matcha dengan susu segar yang lembut dan sedikit manis.'),
    ('33333333-3333-4333-8333-333333333335'::UUID, 'Croissant Butter', 'Croissant berlapis mentega yang renyah di luar dan lembut di dalam.'),
    ('33333333-3333-4333-8333-333333333336'::UUID, 'Cinnamon Roll', 'Roti gulung kayu manis dengan lapisan gula lembut yang harum.'),
    ('33333333-3333-4333-8333-333333333337'::UUID, 'Roti Bakar Cokelat', 'Roti bakar hangat dengan olesan cokelat lumer dan sedikit mentega.'),
    ('33333333-3333-4333-8333-333333333338'::UUID, 'Pancake Pisang', 'Pancake lembut dengan irisan pisang dan siraman madu.'),
    ('33333333-3333-4333-8333-333333333339'::UUID, 'Burger Sayur', 'Burger dengan patty sayur, selada, tomat, dan saus spesial.'),
    ('33333333-3333-4333-8333-333333333340'::UUID, 'Spaghetti Tomat', 'Spaghetti dengan saus tomat segar, bawang putih, dan taburan rempah.');

SELECT
    t.id,
    p.name AS nama_sekarang,
    t.name AS nama_baru,
    p.description AS deskripsi_sekarang,
    t.description AS deskripsi_baru
FROM tmp_catalog_copy_products AS t
LEFT JOIN public.products AS p ON p.id = t.id
ORDER BY t.id;

UPDATE public.products AS p
SET
    name = t.name,
    description = t.description
FROM tmp_catalog_copy_products AS t
WHERE p.id = t.id;

-- -----------------------------------------------------
-- 4. VARIANT GROUPS (15) - hanya name
-- -----------------------------------------------------
CREATE TEMP TABLE tmp_catalog_copy_variant_groups (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO tmp_catalog_copy_variant_groups (id, name)
VALUES
    ('44444444-4444-4444-8444-444444444401'::UUID, 'Pilihan Ukuran Porsi'),
    ('44444444-4444-4444-8444-444444444402'::UUID, 'Tingkat Kepedasan'),
    ('44444444-4444-4444-8444-444444444403'::UUID, 'Pilihan Ukuran Gelas'),
    ('44444444-4444-4444-8444-444444444404'::UUID, 'Tambahan Topping'),
    ('44444444-4444-4444-8444-444444444405'::UUID, 'Pilihan Sambal Pendamping'),
    ('44444444-4444-4444-8444-444444444406'::UUID, 'Pilihan Ukuran Porsi'),
    ('44444444-4444-4444-8444-444444444407'::UUID, 'Tingkat Kepedasan'),
    ('44444444-4444-4444-8444-444444444408'::UUID, 'Tambahan Nasi'),
    ('44444444-4444-4444-8444-444444444409'::UUID, 'Tambahan Saus'),
    ('44444444-4444-4444-8444-444444444410'::UUID, 'Tambahan Topping Mie'),
    ('44444444-4444-4444-8444-444444444411'::UUID, 'Pilihan Sambal'),
    ('44444444-4444-4444-8444-444444444412'::UUID, 'Pilihan Daging'),
    ('44444444-4444-4444-8444-444444444413'::UUID, 'Pilihan Ukuran Gelas'),
    ('44444444-4444-4444-8444-444444444414'::UUID, 'Pilihan Topping Roti'),
    ('44444444-4444-4444-8444-444444444415'::UUID, 'Pilihan Patty');

SELECT
    t.id,
    g.name AS nama_sekarang,
    t.name AS nama_baru
FROM tmp_catalog_copy_variant_groups AS t
LEFT JOIN public.variant_groups AS g ON g.id = t.id
ORDER BY t.id;

UPDATE public.variant_groups AS g
SET name = t.name
FROM tmp_catalog_copy_variant_groups AS t
WHERE g.id = t.id;

-- -----------------------------------------------------
-- 5. VARIANT OPTIONS (35) - hanya name
-- -----------------------------------------------------
CREATE TEMP TABLE tmp_catalog_copy_variant_options (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO tmp_catalog_copy_variant_options (id, name)
VALUES
    ('55555555-5555-4555-8555-555555555501'::UUID, 'Regular'),
    ('55555555-5555-4555-8555-555555555502'::UUID, 'Large'),
    ('55555555-5555-4555-8555-555555555503'::UUID, 'Tidak Pedas'),
    ('55555555-5555-4555-8555-555555555504'::UUID, 'Sedang'),
    ('55555555-5555-4555-8555-555555555505'::UUID, 'Pedas'),
    ('55555555-5555-4555-8555-555555555506'::UUID, 'Regular'),
    ('55555555-5555-4555-8555-555555555507'::UUID, 'Large'),
    ('55555555-5555-4555-8555-555555555508'::UUID, 'Telur Mata Sapi'),
    ('55555555-5555-4555-8555-555555555509'::UUID, 'Ayam Suwir Tambahan'),
    ('55555555-5555-4555-8555-555555555510'::UUID, 'Sambal Kecap'),
    ('55555555-5555-4555-8555-555555555511'::UUID, 'Sambal Bawang'),
    ('55555555-5555-4555-8555-555555555512'::UUID, 'Regular'),
    ('55555555-5555-4555-8555-555555555513'::UUID, 'Large'),
    ('55555555-5555-4555-8555-555555555514'::UUID, 'Tidak Pedas'),
    ('55555555-5555-4555-8555-555555555515'::UUID, 'Sedang'),
    ('55555555-5555-4555-8555-555555555516'::UUID, 'Pedas'),
    ('55555555-5555-4555-8555-555555555517'::UUID, 'Nasi Putih'),
    ('55555555-5555-4555-8555-555555555518'::UUID, 'Nasi Merah'),
    ('55555555-5555-4555-8555-555555555519'::UUID, 'Saus Bawang'),
    ('55555555-5555-4555-8555-555555555520'::UUID, 'Saus Pedas'),
    ('55555555-5555-4555-8555-555555555521'::UUID, 'Bakso Sapi'),
    ('55555555-5555-4555-8555-555555555522'::UUID, 'Pangsit Goreng'),
    ('55555555-5555-4555-8555-555555555523'::UUID, 'Telur Rebus'),
    ('55555555-5555-4555-8555-555555555524'::UUID, 'Sambal Kecap'),
    ('55555555-5555-4555-8555-555555555525'::UUID, 'Sambal Bawang'),
    ('55555555-5555-4555-8555-555555555526'::UUID, 'Daging Sapi'),
    ('55555555-5555-4555-8555-555555555527'::UUID, 'Daging Ayam'),
    ('55555555-5555-4555-8555-555555555528'::UUID, 'Regular'),
    ('55555555-5555-4555-8555-555555555529'::UUID, 'Large'),
    ('55555555-5555-4555-8555-555555555530'::UUID, 'Keju'),
    ('55555555-5555-4555-8555-555555555531'::UUID, 'Cokelat'),
    ('55555555-5555-4555-8555-555555555532'::UUID, 'Kacang'),
    ('55555555-5555-4555-8555-555555555533'::UUID, 'Patty Sayur'),
    ('55555555-5555-4555-8555-555555555534'::UUID, 'Patty Tempe'),
    ('55555555-5555-4555-8555-555555555535'::UUID, 'Patty Ayam');

SELECT
    t.id,
    o.name AS nama_sekarang,
    t.name AS nama_baru
FROM tmp_catalog_copy_variant_options AS t
LEFT JOIN public.variant_options AS o ON o.id = t.id
ORDER BY t.id;

UPDATE public.variant_options AS o
SET name = t.name
FROM tmp_catalog_copy_variant_options AS t
WHERE o.id = t.id;

COMMIT;
