-- =====================================================
-- BITE N BYTE - CATALOG IMAGE URL UPDATES
-- Run manually in Supabase SQL Editor.
-- Updates only image_url by exact row ID for 10 restaurants
-- and 40 products. No schema changes and no other columns.
-- =====================================================

BEGIN;

UPDATE public.restaurants AS r
SET image_url = v.image_url
FROM (
    VALUES
        ('11111111-1111-4111-8111-111111111101'::UUID, 'https://images.pexels.com/photos/29775269/pexels-photo-29775269.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('11111111-1111-4111-8111-111111111102'::UUID, 'https://images.pexels.com/photos/27617913/pexels-photo-27617913.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('11111111-1111-4111-8111-111111111103'::UUID, 'https://images.pexels.com/photos/5039042/pexels-photo-5039042.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('11111111-1111-4111-8111-111111111104'::UUID, 'https://images.pexels.com/photos/16716576/pexels-photo-16716576.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('11111111-1111-4111-8111-111111111105'::UUID, 'https://images.pexels.com/photos/36092422/pexels-photo-36092422.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('11111111-1111-4111-8111-111111111106'::UUID, 'https://images.pexels.com/photos/27365287/pexels-photo-27365287.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('11111111-1111-4111-8111-111111111107'::UUID, 'https://images.pexels.com/photos/34692790/pexels-photo-34692790.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('11111111-1111-4111-8111-111111111108'::UUID, 'https://images.pexels.com/photos/930402/pexels-photo-930402.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('11111111-1111-4111-8111-111111111109'::UUID, 'https://images.pexels.com/photos/8971633/pexels-photo-8971633.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('11111111-1111-4111-8111-111111111110'::UUID, 'https://images.pexels.com/photos/39240992/pexels-photo-39240992.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT)
) AS v (id, image_url)
WHERE r.id = v.id;

UPDATE public.products AS p
SET image_url = v.image_url
FROM (
    VALUES
        ('33333333-3333-4333-8333-333333333301'::UUID, 'https://images.pexels.com/photos/38561110/pexels-photo-38561110.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333302'::UUID, 'https://images.pexels.com/photos/12337260/pexels-photo-12337260.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333303'::UUID, 'https://images.pexels.com/photos/37105809/pexels-photo-37105809.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333304'::UUID, 'https://images.pexels.com/photos/37079586/pexels-photo-37079586.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333305'::UUID, 'https://images.pexels.com/photos/37171028/pexels-photo-37171028.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333306'::UUID, 'https://images.pexels.com/photos/18679302/pexels-photo-18679302.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333307'::UUID, 'https://images.pexels.com/photos/30392957/pexels-photo-30392957.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333308'::UUID, 'https://images.pexels.com/photos/36010457/pexels-photo-36010457.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333309'::UUID, 'https://images.pexels.com/photos/33434049/pexels-photo-33434049.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333310'::UUID, 'https://images.pexels.com/photos/31336123/pexels-photo-31336123.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333311'::UUID, 'https://images.pexels.com/photos/37048319/pexels-photo-37048319.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333312'::UUID, 'https://images.pexels.com/photos/9399395/pexels-photo-9399395.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333313'::UUID, 'https://images.pexels.com/photos/37081083/pexels-photo-37081083.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333314'::UUID, 'https://images.pexels.com/photos/37107004/pexels-photo-37107004.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333315'::UUID, 'https://images.pexels.com/photos/14734398/pexels-photo-14734398.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333316'::UUID, 'https://images.pexels.com/photos/37106997/pexels-photo-37106997.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333317'::UUID, 'https://images.pexels.com/photos/5347054/pexels-photo-5347054.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333318'::UUID, 'https://images.pexels.com/photos/36853609/pexels-photo-36853609.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333319'::UUID, 'https://images.pexels.com/photos/40430563/pexels-photo-40430563.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333320'::UUID, 'https://images.pexels.com/photos/37105588/pexels-photo-37105588.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333321'::UUID, 'https://images.pexels.com/photos/15862938/pexels-photo-15862938.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333322'::UUID, 'https://images.pexels.com/photos/37320402/pexels-photo-37320402.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333323'::UUID, 'https://images.pexels.com/photos/37113568/pexels-photo-37113568.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333324'::UUID, 'https://images.pexels.com/photos/13377433/pexels-photo-13377433.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333325'::UUID, 'https://images.pexels.com/photos/37179941/pexels-photo-37179941.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333326'::UUID, 'https://images.pexels.com/photos/37179947/pexels-photo-37179947.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333327'::UUID, 'https://images.pexels.com/photos/7361029/pexels-photo-7361029.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333328'::UUID, 'https://images.pexels.com/photos/7303429/pexels-photo-7303429.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333329'::UUID, 'https://images.pexels.com/photos/29060680/pexels-photo-29060680.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333330'::UUID, 'https://images.pexels.com/photos/32909265/pexels-photo-32909265.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333331'::UUID, 'https://images.pexels.com/photos/37090664/pexels-photo-37090664.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333332'::UUID, 'https://images.pexels.com/photos/5914523/pexels-photo-5914523.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333333'::UUID, 'https://images.pexels.com/photos/19873647/pexels-photo-19873647.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333334'::UUID, 'https://images.pexels.com/photos/8634757/pexels-photo-8634757.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333335'::UUID, 'https://images.pexels.com/photos/36558499/pexels-photo-36558499.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333336'::UUID, 'https://images.pexels.com/photos/9443532/pexels-photo-9443532.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333337'::UUID, 'https://images.pexels.com/photos/6966407/pexels-photo-6966407.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333338'::UUID, 'https://images.pexels.com/photos/6896535/pexels-photo-6896535.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333339'::UUID, 'https://images.pexels.com/photos/20722055/pexels-photo-20722055.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT),
        ('33333333-3333-4333-8333-333333333340'::UUID, 'https://images.pexels.com/photos/7094344/pexels-photo-7094344.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800'::TEXT)
) AS v (id, image_url)
WHERE p.id = v.id;

COMMIT;
