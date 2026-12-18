# Bite N Byte — Development Seed Data (DEMO)

File: `supabase/seed.sql`

> **Semua data di seed ini fiktif dan hanya untuk development/demo.**
> Tidak ada restoran, menu, harga, atau mitra resmi GoFood/GrabFood di sini.
> Tidak ada URL, logo, atau foto platform. `image_url` dan `product_url`
> sengaja `NULL`.

Seed tidak membuat akun Auth maupun Admin, dan tidak mengubah schema.
Seed mengikuti schema `supabase/migrations/001_initial_schema.sql` (plus
migration P3 dan Sprint 2) dan bersifat **idempotent** karena memakai UUID
stabil dengan `INSERT ... ON CONFLICT`.

Urutan manual yang disarankan: terapkan migration `001` sampai `006`, lalu
jalankan `supabase/seed.sql`. Migration `005_catalog_sprint2.sql` membuat
kolom `restaurants.slug` wajib dan unik, sehingga seed sudah mengisi `slug`
untuk 10 restoran demo. Migration `006_catalog_import_and_soft_delete.sql`
menambahkan soft delete kategori/varian dan RPC commit import.

Data baru ditambahkan tanpa menghapus atau mengubah UUID data demo lama
(`01`–`04`). Bagian produk tambahan memakai temporary table yang otomatis
dihapus saat `COMMIT`.

## 1. Jumlah data demo

| Data | Jumlah |
|---|---|
| Restoran | 10 |
| Kategori | 6 |
| Produk | 40 |
| Variant group | 15 |
| Variant option | 35 |
| Platform offer | 80 (40 produk × GoFood + GrabFood) |
| Harga offer | 80 |
| Availability offer | 80 |

Platform `gofood` dan `grabfood` sudah dibuat oleh migration; seed hanya
memastikan keduanya ada (`ON CONFLICT (code) DO NOTHING`).

## 2. Restoran (10, fiktif, berbagai area Semarang)

| UUID | Slug | Nama | Area (fiktif) |
|---|---|---|---|
| `11111111-1111-4111-8111-111111111101` | `demo-dapur-pandan-semarang` | DEMO Dapur Pandan Semarang | Semarang (data lama) |
| `11111111-1111-4111-8111-111111111102` | `demo-warung-melati-semarang` | DEMO Warung Melati Semarang | Semarang (data lama) |
| `11111111-1111-4111-8111-111111111103` | `demo-kedai-banyumanik` | DEMO Kedai Banyumanik | Banyumanik |
| `11111111-1111-4111-8111-111111111104` | `demo-warung-tembalang` | DEMO Warung Tembalang | Tembalang |
| `11111111-1111-4111-8111-111111111105` | `demo-dapur-simpang-lima` | DEMO Dapur Simpang Lima | Simpang Lima |
| `11111111-1111-4111-8111-111111111106` | `demo-kantin-pedurungan` | DEMO Kantin Pedurungan | Pedurungan |
| `11111111-1111-4111-8111-111111111107` | `demo-rumah-makan-candisari` | DEMO Rumah Makan Candisari | Candisari |
| `11111111-1111-4111-8111-111111111108` | `demo-warung-gajahmungkur` | DEMO Warung Gajahmungkur | Gajahmungkur |
| `11111111-1111-4111-8111-111111111109` | `demo-coffee-ngaliyan` | DEMO Coffee Ngaliyan | Ngaliyan |
| `11111111-1111-4111-8111-111111111110` | `demo-bakery-gunungpati` | DEMO Bakery Gunungpati | Gunungpati |

## 3. Kategori (6)

| UUID | Nama |
|---|---|
| `22222222-2222-4222-8222-222222222201` | Makanan Utama |
| `22222222-2222-4222-8222-222222222202` | Minuman |
| `22222222-2222-4222-8222-222222222203` | Camilan |
| `22222222-2222-4222-8222-222222222204` | Dessert |
| `22222222-2222-4222-8222-222222222205` | Western |
| `22222222-2222-4222-8222-222222222206` | Sup & Berkuah |

## 4. Produk (40) dan distribusi per restoran

Setiap restoran memiliki tepat **4 produk**. Nomor `n` dipakai untuk pola UUID
offer/harga/availability di bagian 6.

| n | UUID produk | Nama | Restoran | Kategori | GoFood | GrabFood | GF avail | Grab avail |
|---|---|---|---|---|---|---|---|---|
| 01 | `33333333-3333-4333-8333-333333333301` | DEMO Nasi Ayam Panggang Sambal | Dapur Pandan | Makanan Utama | 28000 | 29500 | available | available |
| 02 | `33333333-3333-4333-8333-333333333302` | DEMO Es Teh Manis | Dapur Pandan | Minuman | 8000 | 9000 | available | unavailable |
| 03 | `33333333-3333-4333-8333-333333333303` | DEMO Mie Goreng Jawa | Warung Melati | Makanan Utama | 25000 | 26500 | available | available |
| 04 | `33333333-3333-4333-8333-333333333304` | DEMO Tempe Mendoan | Warung Melati | Camilan | 15000 | 16000 | available | unknown |
| 05 | `33333333-3333-4333-8333-333333333305` | DEMO Nasi Goreng Kampung | Dapur Pandan | Makanan Utama | 27000 | 28500 | available | available |
| 06 | `33333333-3333-4333-8333-333333333306` | DEMO Jeruk Peras Dingin | Dapur Pandan | Minuman | 10000 | 11000 | available | available |
| 07 | `33333333-3333-4333-8333-333333333307` | DEMO Bakmi Ayam Jamur | Warung Melati | Makanan Utama | 26000 | 27500 | available | available |
| 08 | `33333333-3333-4333-8333-333333333308` | DEMO Tahu Bakso Goreng | Warung Melati | Camilan | 18000 | 17000 | available | available |
| 09 | `33333333-3333-4333-8333-333333333309` | DEMO Sate Ayam Bumbu Kacang | Kedai Banyumanik | Makanan Utama | 32000 | 33500 | available | unavailable |
| 10 | `33333333-3333-4333-8333-333333333310` | DEMO Gado-Gado Sayur | Kedai Banyumanik | Makanan Utama | 24000 | 23000 | unavailable | available |
| 11 | `33333333-3333-4333-8333-333333333311` | DEMO Pisang Goreng Keju | Kedai Banyumanik | Camilan | 15000 | 16000 | available | available |
| 12 | `33333333-3333-4333-8333-333333333312` | DEMO Wedang Jahe | Kedai Banyumanik | Minuman | 12000 | 13000 | available | unknown |
| 13 | `33333333-3333-4333-8333-333333333313` | DEMO Soto Ayam Bening | Warung Tembalang | Sup & Berkuah | 25000 | 24000 | available | unavailable |
| 14 | `33333333-3333-4333-8333-333333333314` | DEMO Nasi Campur Semarang | Warung Tembalang | Makanan Utama | 30000 | 31000 | available | available |
| 15 | `33333333-3333-4333-8333-333333333315` | DEMO Perkedel Kentang | Warung Tembalang | Camilan | 8000 | 9000 | available | available |
| 16 | `33333333-3333-4333-8333-333333333316` | DEMO Es Dawet Semarang | Warung Tembalang | Minuman | 14000 | 15000 | available | available |
| 17 | `33333333-3333-4333-8333-333333333317` | DEMO Lumpia Semarang | Dapur Simpang Lima | Camilan | 20000 | 19000 | available | unknown |
| 18 | `33333333-3333-4333-8333-333333333318` | DEMO Nasi Ayam Kecap | Dapur Simpang Lima | Makanan Utama | 28000 | 29000 | available | available |
| 19 | `33333333-3333-4333-8333-333333333319` | DEMO Sup Tahu Bakso | Dapur Simpang Lima | Sup & Berkuah | 22000 | 23000 | available | available |
| 20 | `33333333-3333-4333-8333-333333333320` | DEMO Es Campur | Dapur Simpang Lima | Minuman | 16000 | 17000 | available | available |
| 21 | `33333333-3333-4333-8333-333333333321` | DEMO Mie Ayam Bakso | Kantin Pedurungan | Sup & Berkuah | 27000 | 26000 | available | unavailable |
| 22 | `33333333-3333-4333-8333-333333333322` | DEMO Nasi Rames Pedurungan | Kantin Pedurungan | Makanan Utama | 23000 | 24000 | available | available |
| 23 | `33333333-3333-4333-8333-333333333323` | DEMO Tahu Gimbal | Kantin Pedurungan | Camilan | 21000 | 22000 | available | available |
| 24 | `33333333-3333-4333-8333-333333333324` | DEMO Teh Tarik | Kantin Pedurungan | Minuman | 13000 | 14000 | available | available |
| 25 | `33333333-3333-4333-8333-333333333325` | DEMO Ayam Bakar Madu | Rumah Makan Candisari | Makanan Utama | 33000 | 32000 | available | unknown |
| 26 | `33333333-3333-4333-8333-333333333326` | DEMO Ikan Nila Goreng | Rumah Makan Candisari | Makanan Utama | 35000 | 36000 | available | available |
| 27 | `33333333-3333-4333-8333-333333333327` | DEMO Cah Kangkung Bawang | Rumah Makan Candisari | Makanan Utama | 19000 | 20000 | available | available |
| 28 | `33333333-3333-4333-8333-333333333328` | DEMO Es Kelapa Muda | Rumah Makan Candisari | Minuman | 17000 | 18000 | available | available |
| 29 | `33333333-3333-4333-8333-333333333329` | DEMO Rawon Daging Sapi | Warung Gajahmungkur | Sup & Berkuah | 34000 | 33000 | available | unavailable |
| 30 | `33333333-3333-4333-8333-333333333330` | DEMO Nasi Uduk Ayam | Warung Gajahmungkur | Makanan Utama | 29000 | 30000 | unknown | available |
| 31 | `33333333-3333-4333-8333-333333333331` | DEMO Tempe Mendoan Pedas | Warung Gajahmungkur | Camilan | 14000 | 15000 | available | available |
| 32 | `33333333-3333-4333-8333-333333333332` | DEMO Kopi Susu Gula Aren | Warung Gajahmungkur | Minuman | 22000 | 21000 | available | available |
| 33 | `33333333-3333-4333-8333-333333333333` | DEMO Kopi Tubruk Ngaliyan | Coffee Ngaliyan | Minuman | 12000 | 13000 | available | available |
| 34 | `33333333-3333-4333-8333-333333333334` | DEMO Matcha Latte Demo | Coffee Ngaliyan | Minuman | 26000 | 27000 | available | available |
| 35 | `33333333-3333-4333-8333-333333333335` | DEMO Croissant Butter | Coffee Ngaliyan | Dessert | 24000 | 25000 | unknown | available |
| 36 | `33333333-3333-4333-8333-333333333336` | DEMO Cinnamon Roll | Coffee Ngaliyan | Dessert | 23000 | 22000 | available | available |
| 37 | `33333333-3333-4333-8333-333333333337` | DEMO Roti Bakar Cokelat | Bakery Gunungpati | Dessert | 18000 | 19000 | available | unavailable |
| 38 | `33333333-3333-4333-8333-333333333338` | DEMO Pancake Pisang | Bakery Gunungpati | Dessert | 21000 | 22000 | available | available |
| 39 | `33333333-3333-4333-8333-333333333339` | DEMO Burger Sayur Demo | Bakery Gunungpati | Western | 30000 | 29000 | available | unknown |
| 40 | `33333333-3333-4333-8333-333333333340` | DEMO Spaghetti Tomat Demo | Bakery Gunungpati | Western | 32000 | 33000 | available | available |

Distribusi produk per restoran: 4 produk untuk masing-masing dari 10 restoran.

## 5. Variant group (15) dan variant option (35)

### Variant group

| UUID | Produk n | Nama | Required | Min | Max |
|---|---|---|---|---|---|
| `44444444-4444-4444-8444-444444444401` | 01 | Ukuran Porsi (DEMO) | ya | 1 | 1 |
| `44444444-4444-4444-8444-444444444402` | 01 | Level Pedas (DEMO) | ya | 1 | 1 |
| `44444444-4444-4444-8444-444444444403` | 02 | Ukuran Gelas (DEMO) | ya | 1 | 1 |
| `44444444-4444-4444-8444-444444444404` | 03 | Topping Tambahan (DEMO) | tidak | 0 | 2 |
| `44444444-4444-4444-8444-444444444405` | 04 | Sambal Pendamping (DEMO) | tidak | 0 | 1 |
| `44444444-4444-4444-8444-444444444406` | 05 | Ukuran Porsi (DEMO) | ya | 1 | 1 |
| `44444444-4444-4444-8444-444444444407` | 09 | Level Pedas (DEMO) | ya | 1 | 1 |
| `44444444-4444-4444-8444-444444444408` | 13 | Tambahan Nasi (DEMO) | tidak | 0 | 1 |
| `44444444-4444-4444-8444-444444444409` | 17 | Saus Tambahan (DEMO) | tidak | 0 | 2 |
| `44444444-4444-4444-8444-444444444410` | 21 | Topping Mie (DEMO) | tidak | 0 | 2 |
| `44444444-4444-4444-8444-444444444411` | 25 | Pilihan Sambal (DEMO) | ya | 1 | 1 |
| `44444444-4444-4444-8444-444444444412` | 29 | Pilihan Daging (DEMO) | ya | 1 | 1 |
| `44444444-4444-4444-8444-444444444413` | 33 | Ukuran Gelas (DEMO) | ya | 1 | 1 |
| `44444444-4444-4444-8444-444444444414` | 37 | Topping Roti (DEMO) | tidak | 0 | 2 |
| `44444444-4444-4444-8444-444444444415` | 39 | Pilihan Patty (DEMO) | ya | 1 | 1 |

### Variant option

| UUID | Group | Nama | Tambahan harga |
|---|---|---|---|
| `55555555-5555-4555-8555-555555555501` | 4401 | Regular (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555502` | 4401 | Large (DEMO) | 5000 |
| `55555555-5555-4555-8555-555555555503` | 4402 | Tidak Pedas (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555504` | 4402 | Sedang (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555505` | 4402 | Pedas (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555506` | 4403 | Regular (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555507` | 4403 | Large (DEMO) | 3000 |
| `55555555-5555-4555-8555-555555555508` | 4404 | Telur Mata Sapi (DEMO) | 6000 |
| `55555555-5555-4555-8555-555555555509` | 4404 | Ayam Suwir Tambahan (DEMO) | 8000 |
| `55555555-5555-4555-8555-555555555510` | 4405 | Sambal Kecap (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555511` | 4405 | Sambal Bawang (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555512` | 4406 | Regular (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555513` | 4406 | Large (DEMO) | 4000 |
| `55555555-5555-4555-8555-555555555514` | 4407 | Tidak Pedas (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555515` | 4407 | Sedang (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555516` | 4407 | Pedas (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555517` | 4408 | Nasi Putih (DEMO) | 3000 |
| `55555555-5555-4555-8555-555555555518` | 4408 | Nasi Merah (DEMO) | 4000 |
| `55555555-5555-4555-8555-555555555519` | 4409 | Saus Bawang (DEMO) | 1000 |
| `55555555-5555-4555-8555-555555555520` | 4409 | Saus Pedas (DEMO) | 1000 |
| `55555555-5555-4555-8555-555555555521` | 4410 | Bakso Sapi (DEMO) | 6000 |
| `55555555-5555-4555-8555-555555555522` | 4410 | Pangsit Goreng (DEMO) | 4000 |
| `55555555-5555-4555-8555-555555555523` | 4410 | Telur Rebus (DEMO) | 3000 |
| `55555555-5555-4555-8555-555555555524` | 4411 | Sambal Kecap (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555525` | 4411 | Sambal Bawang (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555526` | 4412 | Daging Sapi (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555527` | 4412 | Daging Ayam (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555528` | 4413 | Regular (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555529` | 4413 | Large (DEMO) | 3000 |
| `55555555-5555-4555-8555-555555555530` | 4414 | Keju (DEMO) | 3000 |
| `55555555-5555-4555-8555-555555555531` | 4414 | Cokelat (DEMO) | 2000 |
| `55555555-5555-4555-8555-555555555532` | 4414 | Kacang (DEMO) | 2000 |
| `55555555-5555-4555-8555-555555555533` | 4415 | Patty Sayur (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555534` | 4415 | Patty Tempe (DEMO) | 0 |
| `55555555-5555-4555-8555-555555555535` | 4415 | Patty Ayam (DEMO) | 4000 |

## 6. Pola UUID offer, harga, dan availability

Semua produk `n = 1..40` memiliki dua offer: GoFood dan GrabFood. ID baru
mengikuti pola deterministik berikut (12 digit terakhir di-zero-pad).

| Entitas | Prefix | Suffix GoFood | Suffix GrabFood |
|---|---|---|---|
| Platform offer | `66666666-6666-4666-8666-` | `666666666600 + 2n - 1` | `666666666600 + 2n` |
| Harga offer | `77777777-7777-4777-8777-` | `777777777700 + 2n - 1` | `777777777700 + 2n` |
| Availability | `88888888-8888-4888-8888-` | `888888888800 + 2n - 1` | `888888888800 + 2n` |

Contoh untuk produk `n = 05`:

| Entitas | GoFood | GrabFood |
|---|---|---|
| Offer | `66666666-6666-4666-8666-666666666609` | `66666666-6666-4666-8666-666666666610` |
| Harga | `77777777-7777-4777-8777-777777777709` | `77777777-7777-4777-8777-777777777710` |
| Availability | `88888888-8888-4888-8888-888888888809` | `88888888-8888-4888-8888-888888888810` |

`external_product_id` baru berbentuk `demo-gofood-product-005` dan
`demo-grabfood-product-005` (bukan URL dan bukan ID platform asli).

## 7. Contoh relasi satu produk ke dua platform

Produk `33333333-3333-4333-8333-333333333301` terhubung ke GoFood **dan**
GrabFood melalui dua baris `platform_offers`. Tidak ada produk duplikat per
platform.

```sql
SELECT
    p.name AS product,
    pl.code AS platform,
    po.external_product_id,
    pop.price,
    poa.status
FROM public.products AS p
JOIN public.platform_offers AS po ON po.product_id = p.id
JOIN public.platforms AS pl ON pl.id = po.platform_id
LEFT JOIN public.platform_offer_prices AS pop ON pop.offer_id = po.id
LEFT JOIN public.platform_offer_availability AS poa ON poa.offer_id = po.id
WHERE p.id = '33333333-3333-4333-8333-333333333301'
ORDER BY pl.code;
```

Hasil:

| product | platform | external_product_id | price | status |
|---|---|---|---|---|
| DEMO Nasi Ayam Panggang Sambal | gofood | demo-gofood-nasi-ayam-001 | 28000.00 | available |
| DEMO Nasi Ayam Panggang Sambal | grabfood | demo-grabfood-nasi-ayam-001 | 29500.00 | available |

## 8. Query verifikasi lengkap

Jalankan setelah seed. Query dibatasi dengan prefix UUID seed agar tetap benar
walau database development berisi data lain.

### 8.1 Jumlah data demo

```sql
SELECT 'restaurants' AS entity, count(*) AS demo_rows
FROM public.restaurants WHERE id::TEXT LIKE '11111111-1111-4111-8111-%'
UNION ALL
SELECT 'categories', count(*) FROM public.categories
WHERE id::TEXT LIKE '22222222-2222-4222-8222-%'
UNION ALL
SELECT 'products', count(*) FROM public.products
WHERE id::TEXT LIKE '33333333-3333-4333-8333-%'
UNION ALL
SELECT 'variant_groups', count(*) FROM public.variant_groups
WHERE id::TEXT LIKE '44444444-4444-4444-8444-%'
UNION ALL
SELECT 'variant_options', count(*) FROM public.variant_options
WHERE id::TEXT LIKE '55555555-5555-4555-8555-%'
UNION ALL
SELECT 'platform_offers', count(*) FROM public.platform_offers
WHERE id::TEXT LIKE '66666666-6666-4666-8666-%'
UNION ALL
SELECT 'platform_offer_prices', count(*) FROM public.platform_offer_prices
WHERE id::TEXT LIKE '77777777-7777-4777-8777-%'
UNION ALL
SELECT 'platform_offer_availability', count(*) FROM public.platform_offer_availability
WHERE id::TEXT LIKE '88888888-8888-4888-8888-%';
```

Hasil yang diharapkan: `10, 6, 40, 15, 35, 80, 80, 80`.

### 8.2 Distribusi produk per restoran

```sql
SELECT r.name AS restaurant, count(p.id) AS product_count
FROM public.restaurants AS r
LEFT JOIN public.products AS p ON p.restaurant_id = r.id
WHERE r.id::TEXT LIKE '11111111-1111-4111-8111-%'
GROUP BY r.id, r.name
ORDER BY r.name;
```

Hasil yang diharapkan: 10 baris, masing-masing `product_count = 4`.

### 8.3 Setiap produk punya GoFood dan GrabFood

```sql
SELECT p.name, count(po.id) AS offer_count, count(DISTINCT pl.code) AS platform_count
FROM public.products AS p
JOIN public.platform_offers AS po ON po.product_id = p.id
JOIN public.platforms AS pl ON pl.id = po.platform_id
WHERE p.id::TEXT LIKE '33333333-3333-4333-8333-%'
GROUP BY p.id, p.name
HAVING count(po.id) <> 2 OR count(DISTINCT pl.code) <> 2;
```

Hasil yang diharapkan: **0 baris**.

### 8.4 Setiap offer punya harga dan availability

```sql
SELECT po.id AS offer_id, po.external_product_id
FROM public.platform_offers AS po
LEFT JOIN public.platform_offer_prices AS pp ON pp.offer_id = po.id
LEFT JOIN public.platform_offer_availability AS pa ON pa.offer_id = po.id
WHERE po.id::TEXT LIKE '66666666-6666-4666-8666-%'
GROUP BY po.id, po.external_product_id
HAVING count(DISTINCT pp.id) = 0 OR count(DISTINCT pa.id) = 0;
```

Hasil yang diharapkan: **0 baris**.

### 8.5 Label DEMO dan tidak ada URL/gambar palsu

```sql
SELECT
    count(*) FILTER (WHERE name LIKE 'DEMO %') AS demo_restaurants,
    count(*) FILTER (WHERE image_url IS NULL) AS restaurants_without_images
FROM public.restaurants
WHERE id::TEXT LIKE '11111111-1111-4111-8111-%';

SELECT
    count(*) FILTER (WHERE name LIKE 'DEMO %') AS demo_products,
    count(*) FILTER (WHERE image_url IS NULL) AS products_without_images
FROM public.products
WHERE id::TEXT LIKE '33333333-3333-4333-8333-%';

SELECT count(*) FILTER (WHERE product_url IS NULL) AS offers_without_url
FROM public.platform_offers
WHERE id::TEXT LIKE '66666666-6666-4666-8666-%';
```

Hasil yang diharapkan:
- `demo_restaurants = 10`, `restaurants_without_images = 10`
- `demo_products = 40`, `products_without_images = 40`
- `offers_without_url = 80`

## 9. Cara menjalankan seed secara manual (aman)

Prasyarat: migration `001` sudah dijalankan (dan `002`/`003` bila memakai
domain P3). Jalankan hanya pada database **development**.

**Jangan** menjalankan `supabase db reset` atau `supabase db push` untuk seed.

### Opsi A — Supabase SQL Editor (disarankan)

1. Buka Supabase Dashboard → SQL Editor untuk project development.
2. Copy seluruh isi `supabase/seed.sql`.
3. Paste dan jalankan. File dibungkus `BEGIN ... COMMIT`, jadi gagal di tengah
   akan rollback; temporary table otomatis dihapus saat commit.
4. Jalankan query verifikasi bagian 8.

### Opsi B — psql dengan connection string development

```bash
psql "postgresql://postgres:<password>@<host>:5432/postgres" -f supabase/seed.sql
```

Gunakan koneksi database langsung (bukan anon/publishable key). Jangan
menyimpan password atau service-role key di repository.

Seed idempotent: aman dijalankan berulang. Baris dengan UUID yang sama akan
di-update ke nilai demo terbaru, sedangkan UUID data lama tidak berubah.

### Membersihkan data demo (opsional)

Hapus hanya baris ber-prefix UUID demo, jangan truncate tabel:

```sql
DELETE FROM public.products
WHERE id::TEXT LIKE '33333333-3333-4333-8333-%';
DELETE FROM public.categories
WHERE id::TEXT LIKE '22222222-2222-4222-8222-%';
DELETE FROM public.restaurants
WHERE id::TEXT LIKE '11111111-1111-4111-8111-%';
```

`variant_groups`, `variant_options`, `platform_offers`,
`platform_offer_prices`, dan `platform_offer_availability` ikut terhapus lewat
`ON DELETE CASCADE`.

## 10. Untuk P1 (frontend)

- Gunakan UUID di atas pada mock/fixture agar sama dengan backend.
- Jangan menampilkan data demo sebagai data aktual. Pertahankan label `DEMO`.
- Bentuk response contoh ada di `docs/CATALOG_API_CONTRACT.md`.
- Harga adalah number IDR; jangan menganggapnya string berformat.
- Variasikan tampilan dengan status availability campuran (available,
  unavailable, unknown) yang sudah disediakan.

## 11. Untuk P3 (backend operations)

- Pakai `restaurant_id` dan `product_id` demo di atas saat menguji submission,
  bukan membuat tabel/data katalog duplikat.
- Jangan menulis tabel katalog langsung untuk menerapkan koreksi; gunakan
  service/API katalog P2.
- Seed tidak membuat user/Admin, jadi pengajuan tetap memerlukan user Auth
  yang sah dengan role `user`.

## 12. Health check

Endpoint Sprint 1: `GET /api/health`

Contoh sukses:

```json
{
  "data": {
    "status": "ok",
    "service": "bite-n-byte-backend",
    "database": "ok",
    "timestamp": "2026-12-12T00:00:00.000Z"
  }
}
```

Jika database tidak dapat diakses, endpoint mengembalikan status `503` dengan
format error standar.
