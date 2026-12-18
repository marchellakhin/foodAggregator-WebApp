-- Normalize existing promotion package copy to English without changing
-- package count, prices, durations, benefits, or active state.

BEGIN;

UPDATE public.promotion_packages
SET
    name = CASE name
        WHEN 'Paket Starter' THEN 'Starter'
        WHEN 'Paket Growth' THEN 'Growth'
        WHEN 'Paket Spotlight' THEN 'Spotlight'
        ELSE name
    END,
    description = CASE description
        WHEN 'Tampil di rekomendasi selama 7 hari.' THEN 'Featured in recommendations for 7 days.'
        WHEN 'Sorotan kategori selama 30 hari.' THEN 'Category spotlight for 30 days.'
        WHEN 'Banner pilihan selama 30 hari.' THEN 'Featured banner for 30 days.'
        ELSE description
    END,
    terms = CASE terms
        WHEN 'Durasi 7 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.'
            THEN '7-day duration for one restaurant. The schedule follows the start date selected when submitting.'
        WHEN 'Durasi 30 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.'
            THEN '30-day duration for one restaurant. The schedule follows the start date selected when submitting.'
        ELSE terms
    END,
    updated_at = NOW()
WHERE name IN ('Paket Starter', 'Paket Growth', 'Paket Spotlight')
   OR description IN (
       'Tampil di rekomendasi selama 7 hari.',
       'Sorotan kategori selama 30 hari.',
       'Banner pilihan selama 30 hari.'
   )
   OR terms IN (
       'Durasi 7 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.',
       'Durasi 30 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.'
   );

UPDATE public.promotion_submission_details
SET
    package_name_snapshot = CASE package_name_snapshot
        WHEN 'Paket Starter' THEN 'Starter'
        WHEN 'Paket Growth' THEN 'Growth'
        WHEN 'Paket Spotlight' THEN 'Spotlight'
        ELSE package_name_snapshot
    END,
    package_terms_snapshot = CASE package_terms_snapshot
        WHEN 'Durasi 7 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.'
            THEN '7-day duration for one restaurant. The schedule follows the start date selected when submitting.'
        WHEN 'Durasi 30 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.'
            THEN '30-day duration for one restaurant. The schedule follows the start date selected when submitting.'
        ELSE package_terms_snapshot
    END,
    updated_at = NOW()
WHERE package_name_snapshot IN ('Paket Starter', 'Paket Growth', 'Paket Spotlight')
   OR package_terms_snapshot IN (
       'Durasi 7 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.',
       'Durasi 30 hari untuk satu restoran. Jadwal mengikuti tanggal mulai yang dipilih saat pengajuan.'
   );

COMMIT;