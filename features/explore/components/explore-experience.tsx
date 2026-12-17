"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Clock3,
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
import {
  displayRating,
  summarizeOpeningHours,
} from "@/features/explore/utils/restaurant-display";

const icons = {
  coffee: Coffee,
  noodles: Soup,
  rice: Utensils,
  sweet: IceCreamBowl,
  western: Pizza,
} satisfies Record<ExploreCategoryIcon, typeof Coffee>;

const englishCategory: Record<string, string> = {
  "Makanan Utama": "Main dishes",
  "Minuman & Kopi": "Drinks & coffee",
  "Camilan & Gorengan": "Snacks & fritters",
  "Roti & Dessert": "Bakery & desserts",
  "Burger & Pasta": "Burgers & pasta",
  "Sup & Berkuah": "Soups & broths",
};

const promotions = [
  {
    eyebrow: "Bite N Byte Picks",
    title: "Good food. Pilihan lebih cerdas.",
    description:
      "Bandingkan harga menu dan ketersediaan sebelum memilih tempat makan.",
    imageUrl:
      "https://images.pexels.com/photos/37065217/pexels-photo-37065217.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800",
  },
  {
    eyebrow: "Bandingkan dulu",
    title: "Temukan pilihan terbaik untukmu.",
    description:
      "Lihat perbandingan harga dari katalog sebelum memutuskan.",
    imageUrl:
      "https://images.pexels.com/photos/37124132/pexels-photo-37124132.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800",
  },
  {
    eyebrow: "Eksplorasi",
    title: "Restoran favoritmu menunggumu.",
    description:
      "Cari restoran dan menu favorit dalam satu tempat.",
    imageUrl:
      "https://images.pexels.com/photos/37081066/pexels-photo-37081066.jpeg?auto=compress&cs=tinysrgb&fit=crop&w=1200&h=800",
  },
];

function label(value: string) {
  return englishCategory[value] ?? value;
}

function RestaurantCard({
  restaurant,
  selectedCategory,
}: {
  restaurant: RestaurantItem;
  selectedCategory: string;
}) {
  const href =
    selectedCategory && selectedCategory !== "all"
      ? `/explore/${restaurant.slug}?category=${encodeURIComponent(selectedCategory)}`
      : `/explore/${restaurant.slug}`;

  return (
    <article
      className="group overflow-hidden rounded-2xl border border-bite-border bg-white transition hover:-translate-y-0.5 hover:shadow-lg"
    >
      <div className="relative aspect-[1.25] overflow-hidden bg-bite-surface">
        <FoodPhoto
          alt={restaurant.name}
          imageUrl={restaurant.imageUrl}
          position={restaurant.imagePosition}
          className="absolute inset-0 transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <span className="absolute bottom-3 left-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-bite-ink">
          {label(restaurant.category)}
        </span>
      </div>
      <div className="p-3 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate font-bold text-bite-ink">{restaurant.name}</h2>
            <p className="mt-1 line-clamp-1 text-xs text-bite-muted">
              {restaurant.summary}
            </p>
          </div>
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold">
            <Star
              size={13}
              className="fill-bite-gold text-bite-gold"
            />
            <span>{displayRating(restaurant.rating)}</span>
          </span>
        </div>
        <p className="mt-2 flex items-start gap-1 text-xs text-bite-muted">
          <Clock3 aria-hidden="true" className="mt-0.5 shrink-0" size={13} />
          <span className="line-clamp-2">
            {summarizeOpeningHours(restaurant.openingHours)}
          </span>
        </p>
        <div className="mt-3 flex items-center justify-between border-t border-bite-border pt-3 text-xs">
          <span className="flex min-w-0 items-center gap-1 text-bite-muted">
            <MapPin size={13} />
            <span className="truncate">{restaurant.distance}</span>
          </span>
          <Link href={href} aria-label={`View menu at ${restaurant.name}`} className="inline-flex size-8 shrink-0 items-center justify-center text-bite-tomato" onClick={event => event.stopPropagation()}><ArrowUpRight size={18}/></Link>
        </div>
      </div>
    </article>
  );
}

export default function ExploreExperience({
  content,
  initialQuery = "",
  initialCategory = "all",
}: {
  content: ExploreContent;
  initialQuery?: string;
  initialCategory?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState(initialCategory);
  const [showAll, setShowAll] = useState(false);
  const [activePromotion, setActivePromotion] = useState(0);
  const promotionTrackRef = useRef<HTMLDivElement>(null);
  const categories = content.categories.filter((item) => item.id !== "all");
  const activeCategory =
    category === "all" ||
    categories.some((item) => item.label === category)
      ? category
      : "all";

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("en");
    return content.restaurants.filter((restaurant) => {
      const inCategory =
        activeCategory === "all" ||
        restaurant.menus.some((menu) => menu.category === activeCategory);
      const text = [
        restaurant.name,
        restaurant.category,
        restaurant.summary,
        ...restaurant.menus.map(
          (menu) => `${menu.name} ${menu.description}`
        ),
      ]
        .join(" ")
        .toLocaleLowerCase("en");
      return (
        inCategory &&
        (!normalizedQuery || text.includes(normalizedQuery))
      );
    });
  }, [content.restaurants, query, activeCategory]);

  function search() {
    router.push(
      `/search?q=${encodeURIComponent(query)}&category=${encodeURIComponent(activeCategory)}`
    );
  }

  function scrollToPromotion(index: number) {
    const track = promotionTrackRef.current;
    if (!track) return;
    setActivePromotion(index);
    track.scrollTo({
      left: track.clientWidth * index,
      behavior: "smooth",
    });
  }

  return (
    <div className="space-y-8 pb-4 sm:space-y-10">
      <section className="-mx-4 -mt-8 px-4 pt-6 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <label className="flex min-h-14 min-w-0 items-center gap-3 rounded-2xl bg-white px-4 shadow-sm ring-1 ring-bite-border">
          <Search className="shrink-0 text-bite-muted" size={21} />
          <span className="sr-only">Search restaurants and dishes</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") search();
            }}
            placeholder="Search restaurants and dishes"
            className="min-w-0 flex-1 bg-transparent text-sm text-bite-ink outline-none placeholder:text-bite-muted sm:text-base"
          />
        </label>
      </section>

      <section
        aria-label="Bite N Byte promotions"
        className="-mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
      >
        <article className="relative overflow-hidden rounded-2xl bg-bite-ink">
          <div
            ref={promotionTrackRef}
            onScroll={(event) => {
              const track = event.currentTarget;
              const index = Math.round(track.scrollLeft / track.clientWidth);
              setActivePromotion(
                Math.max(0, Math.min(promotions.length - 1, index))
              );
            }}
            className="promotion-track flex snap-x snap-mandatory overflow-x-auto"
          >
            {promotions.map((promotion, index) => (
              <Link
                key={promotion.title}
                href="/search"
                className={`relative min-w-full snap-start ${
                  index === 0
                    ? "bg-gradient-to-br from-bite-tomato via-bite-orange to-[#F1A05F]"
                    : index === 1
                      ? "bg-gradient-to-br from-bite-ink via-bite-tomato to-bite-orange"
                      : "bg-gradient-to-br from-bite-green via-bite-ink to-bite-tomato"
                }`}
              >
                <FoodPhoto
                  alt={promotion.title}
                  imageUrl={promotion.imageUrl}
                  className="absolute inset-0 size-full"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-r from-bite-ink/90 via-bite-ink/65 to-bite-ink/15"
                />
                <div className="relative flex min-h-[320px] items-end p-6 sm:min-h-[390px] sm:p-10">
                  <div className="max-w-xl text-white">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/80">
                      {promotion.eyebrow}
                    </p>
                    <h2 className="mt-4 text-3xl font-extrabold leading-tight sm:text-5xl">
                      {promotion.title}
                    </h2>
                    <p className="mt-3 max-w-lg text-sm leading-6 text-white/85 sm:text-base">
                      {promotion.description}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
          <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 gap-2">
            {promotions.map((promotion, index) => (
              <button
                key={promotion.title}
                type="button"
                aria-label={`Show promotion ${index + 1}`}
                aria-current={activePromotion === index ? "true" : undefined}
                onClick={() => scrollToPromotion(index)}
                className={`size-2 rounded-full transition ${
                  activePromotion === index
                    ? "bg-white"
                    : "bg-white/45 hover:bg-white/75"
                }`}
              />
            ))}
          </div>
        </article>
      </section>

      <section aria-label="Browse by category">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {categories.map((item) => {
            const Icon = icons[item.icon];
            const active = activeCategory === item.label;
            return (
              <button
                key={item.id}
                aria-pressed={active}
                onClick={() =>
                  setCategory(active ? "all" : item.label)
                }
                className={`flex min-h-24 flex-col items-center justify-start gap-2 rounded-2xl border px-2 py-3 text-center transition ${
                  active
                    ? "border-bite-tomato bg-bite-orange-soft text-bite-tomato"
                    : "border-bite-border bg-white text-bite-ink hover:border-bite-tomato/50"
                }`}
              >
                <span
                  className={`flex size-11 shrink-0 items-center justify-center rounded-full ${
                    active ? "bg-white" : "bg-bite-surface"
                  }`}
                >
                  <Icon size={22} />
                </span>
                <span className="line-clamp-2 min-h-8 text-xs font-semibold leading-4">
                  {label(item.label)}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="restaurants-heading">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div>
            <h1
              id="restaurants-heading"
              className="text-2xl font-extrabold tracking-tight text-bite-ink sm:text-3xl"
            >
              Restaurants to explore
            </h1>
            <p className="mt-1 text-sm text-bite-muted">
              {filtered.length} places to discover
            </p>
          </div>
          {filtered.length > 8 && (
            <button
              onClick={() => setShowAll((value) => !value)}
              className="shrink-0 text-sm font-bold text-bite-tomato"
            >
              {showAll ? "Show less" : "See all"}
            </button>
          )}
        </div>
        {filtered.length ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3">
            {filtered
              .slice(0, showAll ? undefined : 8)
              .map((restaurant) => (
                <RestaurantCard
                  key={restaurant.id}
                  restaurant={restaurant}
                  selectedCategory={activeCategory}
                />
              ))}
          </div>
        ) : (
          <EmptyState
            title="No restaurants found"
            description="Try another search or category."
          />
        )}
      </section>
    </div>
  );
}
