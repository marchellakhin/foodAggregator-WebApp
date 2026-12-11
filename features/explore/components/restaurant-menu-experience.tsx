import Link from "next/link";
import { ArrowLeft, Clock3, Info, MapPin, Star } from "lucide-react";
import FoodPhoto from "@/components/ui/food-photo";
import PlatformPriceComparison from "@/components/ui/platform-price-comparison";
import type { RestaurantItem } from "@/features/explore/services/explore-service";

export default function RestaurantMenuExperience({
  restaurant,
}: {
  restaurant: RestaurantItem;
}) {
  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/explore"
          className="inline-flex items-center gap-2 rounded-full border border-rasora-border bg-white px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-rasora-surface sm:text-sm"
        >
          <ArrowLeft aria-hidden="true" size={15} />
          Kembali ke daftar restoran
        </Link>
      </div>

      <section className="overflow-hidden rounded-[22px] border border-rasora-border/75 bg-white shadow-[0_4px_20px_rgba(31,26,23,0.05)]">
        <div className="grid lg:grid-cols-[360px_1fr]">
          <div className="relative h-48 overflow-hidden bg-rasora-surface sm:h-60 lg:h-full">
            <FoodPhoto
              alt={restaurant.name}
              className="absolute inset-0"
              imageUrl={restaurant.imageUrl}
              position={restaurant.imagePosition}
            />
          </div>

          <div className="flex flex-col justify-between p-5 sm:p-7">
            <div>
              <span className="inline-flex rounded-full bg-rasora-surface px-3 py-1 text-xs font-semibold text-foreground">
                {restaurant.category}
              </span>
              <h1 className="mt-3 text-2xl font-bold tracking-[-0.025em] text-foreground sm:text-3xl">
                {restaurant.name}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-rasora-muted sm:text-base">
                {restaurant.summary}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-rasora-border/80 pt-4 text-xs font-medium text-rasora-muted sm:text-sm">
              <span className="inline-flex items-center gap-1.5 text-foreground">
                <Star
                  aria-hidden="true"
                  className="fill-rasora-gold text-rasora-gold"
                  size={15}
                />
                <strong>{restaurant.rating}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin aria-hidden="true" size={15} />
                {restaurant.distance}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock3 aria-hidden="true" size={15} />
                {restaurant.preparationTime}
              </span>
              <span className="ml-auto text-xs text-rasora-muted">
                {restaurant.menus.length} menu tersedia
              </span>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="menu-list-title">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2
              id="menu-list-title"
              className="text-xl font-semibold tracking-tight text-foreground"
            >
              Daftar Menu & Perbandingan Harga
            </h2>
            <p className="mt-1 text-sm text-rasora-muted">
              Bandingkan harga GoFood dan GrabFood untuk setiap menu.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {restaurant.menus.map((menu) => (
            <article
              key={menu.id}
              className="flex flex-col overflow-hidden rounded-[20px] border border-rasora-border/75 bg-white shadow-[0_4px_20px_rgba(31,26,23,0.05)]"
            >
              <div className="relative h-44 overflow-hidden bg-rasora-surface sm:h-48">
                <FoodPhoto
                  alt={menu.name}
                  className="absolute inset-0"
                  imageUrl={menu.imageUrl}
                  position={menu.imagePosition}
                />
              </div>

              <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                <div>
                  <h3 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
                    {menu.name}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-rasora-muted">
                    {menu.description}
                  </p>
                </div>

                <div className="mt-4">
                  <PlatformPriceComparison prices={menu.prices} />
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <aside className="flex items-start gap-3 rounded-2xl border border-rasora-border/80 bg-white p-4 text-xs leading-5 text-rasora-muted sm:items-center sm:p-5 sm:text-sm sm:leading-6">
        <Info
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-rasora-red sm:mt-0"
          size={18}
        />
        <p>
          Harga, ongkir, dan penghematan GoFood maupun GrabFood pada halaman ini
          adalah data simulasi Sprint 1. Pemesanan dilakukan langsung di aplikasi
          platform terkait.
        </p>
      </aside>
    </div>
  );
}
