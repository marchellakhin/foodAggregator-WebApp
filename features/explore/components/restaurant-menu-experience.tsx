"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, Clock3, MapPin, Search, Star } from "lucide-react";
import EmptyState from "@/components/ui/empty-state";
import FoodPhoto from "@/components/ui/food-photo";
import PlatformPriceComparison from "@/components/ui/platform-price-comparison";
import type { RestaurantItem } from "@/features/explore/services/explore-service";

type PlatformFilter = "all" | "gofood" | "grabfood";

export default function RestaurantMenuExperience({
  restaurant,
  navigationState,
}: {
  restaurant: RestaurantItem;
  navigationState: Record<string, string>;
}) {
  const searchParams = new URLSearchParams(navigationState);
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [platform, setPlatform] = useState<PlatformFilter>((searchParams.get("platform") as PlatformFilter) ?? "all");
  const [category, setCategory] = useState(searchParams.get("menuCategory") ?? "Semua kategori");
  const menus = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("id-ID");
    return restaurant.menus.filter((menu) =>
      (category === "Semua kategori" || (menu.category ?? "Menu utama") === category) && (!normalizedQuery || `${menu.name} ${menu.description}`.toLocaleLowerCase("id-ID").includes(normalizedQuery)),
    );
  }, [query, category, restaurant.menus]);
  const platforms: Array<"gofood" | "grabfood"> =
    platform === "all" ? ["gofood", "grabfood"] : [platform];
  const returnParams = new URLSearchParams({ ...navigationState, q: query });
  if (platform !== "all") returnParams.set("platform", platform);
  else returnParams.delete("platform");
  const backHref = searchParams.get("source") === "search"
    ? `/search?${returnParams.toString()}`
    : `/explore?${new URLSearchParams({ q: query, category: searchParams.get("category") ?? "all" }).toString()}`;

  return (
    <div className="space-y-8">
      <Link
        href={backHref}
        className="inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-semibold text-bite-ink hover:bg-bite-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato"
      >
        <ArrowLeft aria-hidden="true" size={16} /> Kembali ke Explore
      </Link>

      <section className="overflow-hidden rounded-2xl border border-bite-border bg-white">
        <div className="grid lg:grid-cols-[0.85fr_1.15fr]">
          <div className="relative min-h-56 bg-bite-surface sm:min-h-72">
            <FoodPhoto
              alt={`Foto demo ${restaurant.name}`}
              className="absolute inset-0"
              imageUrl={restaurant.imageUrl}
              position={restaurant.imagePosition}
            />
            <span className="absolute left-4 top-4 rounded-md bg-bite-ink/85 px-2.5 py-1.5 text-xs font-bold text-white">
              DEMO
            </span>
          </div>
          <div className="flex flex-col justify-between p-5 sm:p-7">
            <div>
              <p className="text-sm font-semibold text-bite-tomato">{restaurant.category}</p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-bite-ink sm:text-4xl">
                {restaurant.name}
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-bite-muted sm:text-base">
                {restaurant.summary}
              </p>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-bite-border pt-4 text-sm text-bite-muted">
              <span className="inline-flex items-center gap-1.5 text-bite-ink">
                <Star aria-hidden="true" className="fill-bite-gold text-bite-gold" size={15} />
                {restaurant.rating} <span className="text-xs text-bite-muted">(contoh)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin aria-hidden="true" size={15} /> {restaurant.distance}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock3 aria-hidden="true" size={15} /> {restaurant.preparationTime}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="menu-list-title">
        <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-bite-tomato">Menu DEMO</p>
            <h2 id="menu-list-title" className="mt-1 text-2xl font-bold tracking-tight text-bite-ink">
              Menu restoran
            </h2>
          </div>
          <label className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border border-bite-border bg-white px-3.5 focus-within:border-bite-tomato focus-within:ring-2 focus-within:ring-bite-tomato/15 sm:max-w-xs">
            <Search aria-hidden="true" className="shrink-0 text-bite-muted" size={17} />
            <span className="sr-only">Cari menu di restoran</span>
            <input
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-bite-muted"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari menu"
              type="search"
              value={query}
            />
          </label>
        </div>

        <div className="mb-4 flex gap-2 overflow-x-auto whitespace-nowrap pb-1" aria-label="Filter platform">
          {([
            ["all", "Semua platform"],
            ["gofood", "GoFood"],
            ["grabfood", "GrabFood"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={platform === value}
              className={`min-h-9 shrink-0 rounded-full px-3.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato ${platform === value ? "bg-bite-ink text-white" : "border border-bite-border bg-white text-bite-ink hover:bg-bite-surface"}`}
              onClick={() => setPlatform(value)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mb-5 flex gap-2 overflow-x-auto whitespace-nowrap pb-1" aria-label="Filter kategori menu">
          {["Semua kategori", ...new Set(restaurant.menus.map(menu => menu.category ?? "Menu utama"))].map(item => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)} className={`min-h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold ${category === item ? "border-bite-orange-soft bg-bite-orange-soft text-bite-tomato" : "border-bite-border bg-white text-bite-muted hover:bg-bite-surface"}`}>{item}</button>)}
        </div>

        {menus.length ? (
          <div className="space-y-7">
            {[...new Set(menus.map(menu => menu.category ?? "Menu utama"))].map(group => <section key={group} aria-label={`Kategori ${group}`}><h3 className="mb-3 text-lg font-bold text-bite-ink">{group}</h3><div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {menus.filter(menu => (menu.category ?? "Menu utama") === group).map((menu) => (
              <article key={menu.id} className="overflow-hidden rounded-2xl border border-bite-border bg-white">
                <Link
                  className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-bite-tomato"
              href={`/explore/${restaurant.slug}/${menu.id}?${new URLSearchParams({...Object.fromEntries(searchParams.entries()),q:query,platform,menuCategory:category}).toString()}`}
                >
                  <div className="relative h-44 overflow-hidden bg-bite-surface sm:h-52">
                    <FoodPhoto
                      alt={`Foto demo ${menu.name}`}
                      className="absolute inset-0 transition-transform duration-500 motion-reduce:transition-none group-hover:scale-[1.03]"
                      imageUrl={menu.imageUrl}
                      position={menu.imagePosition}
                    />
                  </div>
                  <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
                    <div>
                      <p className="text-xs font-semibold text-bite-tomato">{menu.category ?? "Menu utama"}</p>
                      <h3 className="text-base font-bold text-bite-ink sm:text-lg">{menu.name}</h3>
                      <p className="mt-1 text-sm leading-6 text-bite-muted">{menu.description}</p>
                    </div>
                    <span className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-bold ${menu.available===false?"bg-red-50 text-red-700":"bg-bite-surface text-bite-muted"}`}>{menu.available===false?"Habis sementara":"DEMO"}</span>
                  </div>
                </Link>
                <div className="p-4 pt-3 sm:px-5 sm:pb-5">
                  <PlatformPriceComparison prices={menu.prices} visiblePlatforms={platforms} />
                </div>
              </article>
            ))}
            </div></section>)}
          </div>
        ) : (
          <EmptyState title="Menu tidak ditemukan" description="Coba kata pencarian yang berbeda." />
        )}
      </section>

      <p className="rounded-xl bg-bite-surface px-4 py-3 text-xs leading-5 text-bite-muted">
        Foto, rating, jarak, dan harga adalah data DEMO. Tidak ada pemesanan atau pembayaran di Bite N Byte.
      </p>
    </div>
  );
}
