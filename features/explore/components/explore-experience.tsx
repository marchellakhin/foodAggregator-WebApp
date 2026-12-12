import Link from "next/link";
import {
  ChevronRight,
  Coffee,
  IceCreamBowl,
  Info,
  MapPin,
  Pizza,
  Search,
  Soup,
  Star,
  Utensils,
} from "lucide-react";
import FoodPhoto from "@/components/ui/food-photo";
import type {
  ExploreCategoryIcon,
  ExploreContent,
  RestaurantItem,
} from "@/features/explore/services/explore-service";

const categoryIcons = {
  coffee: Coffee,
  noodles: Soup,
  rice: Utensils,
  sweet: IceCreamBowl,
  western: Pizza,
} satisfies Record<ExploreCategoryIcon, typeof Coffee>;

function RestaurantCard({ restaurant }: { restaurant: RestaurantItem }) {
  return (
    <Link
      href={`/explore/${restaurant.slug}`}
      className="group flex flex-col overflow-hidden rounded-[20px] border border-rasora-border/75 bg-white shadow-[0_4px_20px_rgba(31,26,23,0.05)] transition duration-200 hover:-translate-y-0.5 hover:border-rasora-red/30 hover:shadow-[0_10px_28px_rgba(31,26,23,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rasora-red"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-rasora-surface">
        <FoodPhoto
          alt={restaurant.name}
          className="absolute inset-0 transition-transform duration-500 motion-reduce:transition-none group-hover:scale-[1.04]"
          imageUrl={restaurant.imageUrl}
          position={restaurant.imagePosition}
        />
        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/55 to-transparent" />
        <span className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-0.5 text-xs font-semibold text-foreground shadow-xs backdrop-blur-xs">
          <Star
            aria-hidden="true"
            className="fill-rasora-gold text-rasora-gold"
            size={12}
          />
          {restaurant.rating}
        </span>
        <span className="absolute bottom-2.5 left-2.5 rounded-full bg-rasora-ink/80 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
          {restaurant.category}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-3 sm:p-4">
        <div>
          <h2 className="line-clamp-1 text-sm font-bold tracking-tight text-foreground sm:text-base">
            {restaurant.name}
          </h2>
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-rasora-muted">
            {restaurant.summary}
          </p>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-rasora-border/70 pt-2.5 text-xs text-rasora-muted">
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <MapPin aria-hidden="true" className="shrink-0" size={12} />
            <span className="truncate">{restaurant.distance}</span>
            <span className="hidden sm:inline">
              · {restaurant.preparationTime}
            </span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-rasora-red group-hover:text-rasora-red-hover">
            <span className="hidden sm:inline">Lihat menu</span>
            <span className="sm:hidden">Menu</span>
            <ChevronRight aria-hidden="true" size={14} />
          </span>
        </div>
      </div>
    </Link>
  );
}

export default function ExploreExperience({
  content,
}: {
  content: ExploreContent;
}) {
  return (
    <div className="space-y-8 sm:space-y-10">
      <section aria-labelledby="explore-title" className="pt-1">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <h1
              id="explore-title"
              className="text-2xl font-bold tracking-[-0.025em] text-foreground sm:text-3xl"
            >
              Jelajahi Restoran
            </h1>
            <p className="mt-1.5 text-sm leading-6 text-rasora-muted sm:text-base">
              Pilih restoran untuk melihat daftar menu dan membandingkan harga
              GoFood dan GrabFood.
            </p>
          </div>

          <div className="w-full max-w-md">
            <label className="sr-only" htmlFor="explore-search-preview">
              Cari restoran atau jenis makanan
            </label>
            <div className="flex min-h-11 items-center gap-2.5 rounded-xl border border-rasora-border bg-white px-3.5 shadow-[0_2px_10px_rgba(31,26,23,0.04)]">
              <Search
                aria-hidden="true"
                className="shrink-0 text-rasora-muted"
                size={18}
              />
              <input
                id="explore-search-preview"
                className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-rasora-muted/75"
                placeholder="Cari restoran atau jenis makanan..."
                readOnly
                type="search"
              />
              <span className="rounded-md bg-rasora-surface px-2 py-0.5 text-[11px] font-medium text-rasora-muted">
                Pratinjau
              </span>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="Kategori restoran">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {content.categories.map((category, index) => {
            const Icon = categoryIcons[category.icon];

            return (
              <span
                key={category.id}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-medium sm:text-sm ${
                  index === 0
                    ? "bg-rasora-ink text-white shadow-xs"
                    : "border border-rasora-border bg-white text-foreground"
                }`}
              >
                <Icon aria-hidden="true" size={15} strokeWidth={1.8} />
                {category.label}
              </span>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="restaurants-heading">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2
            id="restaurants-heading"
            className="text-lg font-semibold tracking-tight text-foreground sm:text-xl"
          >
            Daftar Restoran
          </h2>
          <span className="text-xs font-medium text-rasora-muted">
            {content.restaurants.length} restoran (simulasi)
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 lg:gap-5">
          {content.restaurants.map((restaurant) => (
            <RestaurantCard key={restaurant.id} restaurant={restaurant} />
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
          Daftar restoran, jarak, rating, dan harga menu merupakan data
          simulasi untuk pratinjau Sprint 1. Rasora tidak memproses pemesanan
          atau pembayaran.
        </p>
      </aside>
    </div>
  );
}
