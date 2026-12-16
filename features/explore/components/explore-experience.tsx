"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Coffee,
  IceCreamBowl,
  MapPin,
  Pizza,
  Search,
  Soup,
  Star,
  Utensils,
} from "lucide-react";
import EmptyState from "@/components/ui/empty-state";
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

function RestaurantCard({ restaurant, query, category, fullWidth = false }: { restaurant: RestaurantItem; query: string; category: string; fullWidth?: boolean }) {
  return (
    <Link
      href={`/explore/${restaurant.slug}?${new URLSearchParams({source:"explore",q:query,category}).toString()}`}
      className={`group flex min-w-0 shrink-0 flex-col overflow-hidden rounded-2xl border border-bite-border bg-white transition-colors hover:border-bite-tomato/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato ${fullWidth ? "w-full" : "w-[min(76vw,260px)] sm:w-[280px]"}`}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-bite-surface">
        <FoodPhoto
          alt={restaurant.name}
          className="absolute inset-0 transition-transform duration-500 motion-reduce:transition-none group-hover:scale-[1.03]"
          imageUrl={restaurant.imageUrl}
          position={restaurant.imagePosition}
        />
        <span className="absolute left-3 top-3 rounded-md bg-bite-ink/85 px-2 py-1 text-[10px] font-bold tracking-wide text-white">
          DEMO
        </span>
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-xs font-semibold text-bite-ink">
          <Star aria-hidden="true" className="fill-bite-gold text-bite-gold" size={12} />
          {restaurant.rating}
        </span>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <p className="text-xs font-medium text-bite-tomato">{restaurant.category}</p>
          <h2 className="mt-1 line-clamp-1 text-base font-bold text-bite-ink">
            {restaurant.name}
          </h2>
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-bite-muted">
            {restaurant.summary}
          </p>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-bite-border pt-3 text-xs text-bite-muted">
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <MapPin aria-hidden="true" className="shrink-0" size={13} />
            <span className="truncate">{restaurant.distance}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-bite-tomato">
            Lihat menu <ChevronRight aria-hidden="true" size={14} />
          </span>
        </div>
      </div>
    </Link>
  );
}

export default function ExploreExperience({ content, initialQuery = "", initialCategory = "all" }: { content: ExploreContent; initialQuery?: string; initialCategory?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [showAll, setShowAll] = useState(false);

  const filteredRestaurants = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("id-ID");
    return content.restaurants.filter((restaurant) => {
      const matchesCategory =
        selectedCategory === "all" || restaurant.category === selectedCategory;
      const searchable = [
        restaurant.name,
        restaurant.category,
        restaurant.summary,
        ...restaurant.menus.map((menu) => `${menu.name} ${menu.description}`),
      ]
        .join(" ")
        .toLocaleLowerCase("id-ID");
      return matchesCategory && (!normalizedQuery || searchable.includes(normalizedQuery));
    });
  }, [content.restaurants, query, selectedCategory]);

  const visibleRestaurants = showAll
    ? filteredRestaurants
    : filteredRestaurants.slice(0, 7);
  const promotionImage = content.restaurants[0]?.imageUrl;

  return (
    <div className="space-y-8 pb-4 sm:space-y-10">
      <section aria-labelledby="explore-title" className="relative mb-14 pt-2">
        <div className="relative isolate min-h-[340px] overflow-hidden rounded-[26px] bg-bite-ink sm:min-h-[410px]">
          {promotionImage ? (
            <FoodPhoto
              alt="Pilihan makanan Bite N Byte"
              className="absolute inset-0"
              imageUrl={promotionImage}
              position="center"
            />
          ) : null}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-bite-ink/95 via-bite-ink/75 to-bite-ink/15"
          />
          <div className="relative z-10 flex min-h-[340px] max-w-2xl flex-col items-start justify-center px-6 pb-16 pt-8 sm:min-h-[410px] sm:px-10 sm:pb-20 lg:px-14">
            <span className="text-[10px] font-normal tracking-[0.18em] text-bite-orange sm:text-xs">
              BITE N BYTE PICKS
            </span>
            <h1
              id="explore-title"
              className="mt-5 max-w-xl text-4xl font-semibold leading-[1.08] tracking-[-0.045em] text-white sm:text-5xl lg:text-6xl"
            >
              Good food.
              <br />
              Pilihan lebih cerdas.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-white/85 sm:text-base">
              Bandingkan harga menu dan ongkir sebelum memilih tempat makan favoritmu.
            </p>
            <a
              className="mt-6 inline-flex min-h-9 items-center gap-2 rounded-lg bg-white px-4 text-xs font-bold text-bite-ink transition-colors hover:bg-bite-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bite-ink"
              href="#restaurants-heading"
            >
              Temukan menu favorit <ArrowRight aria-hidden="true" size={17} />
            </a>
          </div>
        </div>

        <label
          id="explore-search"
          className="absolute -bottom-7 left-1/2 z-20 flex min-h-[60px] w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-3 rounded-full border border-bite-border bg-white px-5 shadow-[0_12px_30px_rgba(31,26,23,0.14)] transition focus-within:border-bite-tomato focus-within:ring-2 focus-within:ring-bite-tomato/15 sm:w-[min(84%,900px)] sm:px-7"
        >
          <Search aria-hidden="true" className="shrink-0 text-bite-ink" size={20} />
          <span className="sr-only">Cari restoran atau menu</span>
          <input
            className="min-w-0 flex-1 bg-transparent text-sm text-bite-ink outline-none placeholder:text-bite-muted sm:text-base"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") router.push(`/search?q=${encodeURIComponent(query)}&category=${encodeURIComponent(selectedCategory)}`); }}
            placeholder="Cari restoran atau menu..."
            type="search"
            value={query}
          />
          <button
            type="button"
            onClick={() => router.push(`/search?q=${encodeURIComponent(query)}&category=${encodeURIComponent(selectedCategory)}`)}
            className="min-h-10 shrink-0 rounded-full bg-bite-tomato px-4 text-xs font-bold text-white hover:bg-bite-tomato-hover sm:text-sm"
          >
            Cari
          </button>
        </label>
      </section>

      <section aria-label="Filter kategori restoran">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {content.categories.map((category) => {
            const Icon = categoryIcons[category.icon];
            const active =
              (category.id === "all" && selectedCategory === "all") ||
              category.label === selectedCategory;
            return (
              <button
                key={category.id}
                aria-pressed={active}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato ${active ? "bg-bite-ink text-white" : "border border-bite-border bg-white text-bite-ink hover:bg-bite-surface"}`}
                onClick={() => setSelectedCategory(category.id === "all" ? "all" : category.label)}
                type="button"
              >
                <Icon aria-hidden="true" size={16} strokeWidth={1.8} />
                {category.label}
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="restaurants-heading">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 id="restaurants-heading" className="text-xl font-bold tracking-tight text-bite-ink sm:text-2xl">
              Restoran untuk dijelajahi
            </h2>
            <p className="mt-1 text-xs text-bite-muted">{filteredRestaurants.length} hasil contoh</p>
          </div>
          {filteredRestaurants.length > 7 ? (
            <button
              className="inline-flex min-h-9 shrink-0 items-center rounded-lg px-3 text-xs font-semibold text-bite-tomato hover:bg-bite-orange-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato"
              onClick={() => setShowAll((value) => !value)}
              type="button"
            >
              {showAll ? "Tampilkan carousel" : "Lihat semua"}
            </button>
          ) : null}
        </div>

        {filteredRestaurants.length ? (
          showAll ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
              {visibleRestaurants.map((restaurant) => <RestaurantCard key={restaurant.id} restaurant={restaurant} query={query} category={selectedCategory} fullWidth />)}
            </div>
          ) : (
            <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
              {visibleRestaurants.map((restaurant) => (
                <div className="snap-start" key={restaurant.id}>
                  <RestaurantCard restaurant={restaurant} query={query} category={selectedCategory} />
                </div>
              ))}
            </div>
          )
        ) : (
          <EmptyState
            title="Belum ada hasil"
            description="Coba kata pencarian atau kategori lain."
          />
        )}
      </section>

      <p className="rounded-xl bg-bite-surface px-4 py-3 text-xs leading-5 text-bite-muted">
        Konten restoran, rating, jarak, dan harga pada pratinjau ini adalah data DEMO, bukan informasi mitra aktual.
      </p>
    </div>
  );
}
