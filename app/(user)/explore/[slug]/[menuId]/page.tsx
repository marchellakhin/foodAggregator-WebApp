import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Card from "@/components/ui/card";
import FoodPhoto from "@/components/ui/food-photo";
import PlatformPriceComparison from "@/components/ui/platform-price-comparison";
import { exploreService } from "@/features/explore/services";

interface MenuDetailPageProps {
  params: Promise<{ slug: string; menuId: string }>;
}

export default async function MenuDetailPage({ params }: MenuDetailPageProps) {
  const { slug, menuId } = await params;
  const restaurant = await exploreService.getRestaurantBySlug(slug);
  const menu = restaurant?.menus.find((item) => item.id === menuId);
  if (!restaurant || !menu) notFound();

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <Link
        href={`/explore/${restaurant.slug}`}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-bite-ink hover:bg-bite-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato"
      >
        <ArrowLeft aria-hidden="true" size={16} /> Kembali ke {restaurant.name}
      </Link>

      <Card className="overflow-hidden p-0 sm:p-0">
        <div className="relative h-64 bg-bite-surface sm:h-80">
          <FoodPhoto
            alt={`Foto demo ${menu.name}`}
            className="absolute inset-0"
            imageUrl={menu.imageUrl}
            position={menu.imagePosition}
          />
          <span className="absolute left-5 top-5 rounded-md bg-bite-ink/85 px-2.5 py-1.5 text-xs font-bold text-white">
            MENU DEMO
          </span>
        </div>
        <div className="p-5 sm:p-8">
          <p className="text-sm font-semibold text-bite-tomato">{restaurant.name}</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-bite-ink sm:text-4xl">
            {menu.name}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-bite-muted sm:text-base">
            {menu.description}
          </p>

          <div className="mt-7 max-w-xl">
            <h2 className="mb-3 text-lg font-bold text-bite-ink">Perbandingan harga contoh</h2>
            <PlatformPriceComparison prices={menu.prices} />
            <p className="mt-3 text-xs leading-5 text-bite-muted">
              Harga, diskon, dan biaya pada layar ini hanya data DEMO. Tautan menu ke platform belum tersedia.
            </p>
          </div>
        </div>
      </Card>
    </section>
  );
}
