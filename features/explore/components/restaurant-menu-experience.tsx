"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, MapPin, Search, Star } from "lucide-react";
import EmptyState from "@/components/ui/empty-state";
import FoodPhoto from "@/components/ui/food-photo";
import PlatformPriceComparison from "@/components/ui/platform-price-comparison";
import FavoriteToggle from "@/features/profile/components/favorite-toggle";
import { apiRequest } from "@/lib/api/client";
import type { RestaurantItem } from "@/features/explore/services/explore-service";
import OpeningHours from "@/features/explore/components/opening-hours";
import { displayCategory, displayRating } from "@/features/explore/utils/restaurant-display";

export default function RestaurantMenuExperience({ restaurant, navigationState, isAuthenticated }: { restaurant: RestaurantItem; navigationState: Record<string, string>; isAuthenticated: boolean }) {
  useEffect(() => {
    if (!isAuthenticated) return;
    void apiRequest("/api/history", { method: "POST", body: JSON.stringify({ activityType: "restaurant_view", restaurantId: restaurant.id }) }).catch(() => {});
  }, [isAuthenticated, restaurant.id]);
  const searchParams = new URLSearchParams(navigationState);
  const menuCategories = useMemo(() => [...new Set(restaurant.menus.map(menu => menu.category ?? "Main menu"))], [restaurant.menus]);
  const requestedCategory = searchParams.get("menuCategory") ?? searchParams.get("category");
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [category, setCategory] = useState(requestedCategory && menuCategories.includes(requestedCategory) ? requestedCategory : "All categories");
  const menus = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("en");
    return restaurant.menus.filter(menu => (category === "All categories" || (menu.category ?? "Main menu") === category) && (!normalizedQuery || `${menu.name} ${menu.description}`.toLocaleLowerCase("en").includes(normalizedQuery)));
  }, [query, category, restaurant.menus]);
  const activeExploreCategory = category === "All categories" ? "all" : category;
  const backHref = searchParams.get("source") === "search"
    ? `/search?${new URLSearchParams({ ...navigationState, q: query }).toString()}`
    : `/explore?${new URLSearchParams({ q: query, category: activeExploreCategory }).toString()}`;

  return <div className="space-y-4 sm:space-y-8">
    <header className="sticky top-0 z-30 -mx-4 -mt-6 flex items-center gap-2 border-b border-bite-border/70 bg-background/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:mt-0 sm:gap-3 sm:px-6 sm:py-3 lg:-mx-8 lg:px-8">
      <Link href={backHref} aria-label="Back to Explore" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-bite-ink shadow-sm ring-1 ring-bite-border"><ArrowLeft size={20}/></Link>
      <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-bite-border bg-white px-4 shadow-sm focus-within:border-bite-tomato focus-within:ring-2 focus-within:ring-bite-tomato/15"><Search aria-hidden="true" className="shrink-0 text-bite-muted" size={17}/><span className="sr-only">Search this restaurant</span><input className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-bite-muted" onChange={event=>setQuery(event.target.value)} placeholder="Search menu" type="search" value={query}/></label>
    </header>
    <section className="overflow-visible">
      <div className="relative h-64 overflow-hidden rounded-[1.75rem] bg-bite-surface sm:h-80 sm:rounded-2xl lg:h-[26rem]"><FoodPhoto alt={restaurant.name} className="absolute inset-0" imageUrl={restaurant.imageUrl} position={restaurant.imagePosition}/></div>
      <div className="relative mx-3 -mt-12 rounded-3xl border border-bite-border bg-white p-5 shadow-md sm:mx-6 sm:-mt-16 sm:p-7">
        <p className="text-xs font-semibold text-bite-tomato">{displayCategory(restaurant.category)}</p><h1 className="mt-1 text-2xl font-extrabold tracking-[-0.04em] text-bite-ink sm:text-4xl">{restaurant.name}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-bite-muted sm:text-base">{restaurant.summary}</p>
        <div className="mt-3 flex justify-end">
          <FavoriteToggle type="restaurant" targetId={restaurant.id}/>
        </div>
        <div className="mt-4 border-t border-bite-border pt-4 text-sm text-bite-muted">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-bite-ink">
            <Star aria-hidden="true" className="shrink-0 fill-bite-gold text-bite-gold" size={15}/>
            <span className="truncate">{displayRating(restaurant.rating)}</span>
          </span>
          <div className="mt-3 space-y-2">
            <span className="inline-flex min-w-0 items-center gap-1.5 text-sm text-bite-muted">
              <MapPin aria-hidden="true" className="shrink-0" size={15}/>
              <span className="truncate">{restaurant.distance}</span>
            </span>
            <OpeningHours openingHours={restaurant.openingHours}/>
          </div>
        </div>
      </div>
    </section>
    <section aria-labelledby="menu-list-title">
      <h2 id="menu-list-title" className="mb-4 text-2xl font-bold tracking-tight text-bite-ink">Menu</h2>
      <div className="mb-5 flex gap-2 overflow-x-auto whitespace-nowrap pb-1" aria-label="Filter menu categories">{["All categories", ...menuCategories].map(item=><button key={item} type="button" aria-pressed={category===item} onClick={()=>setCategory(item)} className={`min-h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold ${category===item?"border-bite-orange-soft bg-bite-orange-soft text-bite-tomato":"border-bite-border bg-white text-bite-muted hover:bg-bite-surface"}`}>{displayCategory(item)}</button>)}</div>
      {menus.length ? <div className="space-y-7">{[...new Set(menus.map(menu=>menu.category??"Main menu"))].map(group=><section key={group} aria-label={`Category ${displayCategory(group)}`}><h3 className="mb-3 text-lg font-bold text-bite-ink">{displayCategory(group)}</h3><div className="grid grid-cols-1 gap-4 md:grid-cols-2">{menus.filter(menu=>(menu.category??"Main menu")===group).map(menu=><article key={menu.id} className="overflow-hidden rounded-2xl border border-bite-border bg-white"><Link className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-bite-tomato" href={`/explore/${restaurant.slug}/${menu.id}?${new URLSearchParams({...Object.fromEntries(searchParams.entries()),q:query,menuCategory:category}).toString()}`}><div className="relative h-44 overflow-hidden bg-bite-surface sm:h-52"><FoodPhoto alt={menu.name} className="absolute inset-0 transition-transform duration-500 group-hover:scale-[1.03]" imageUrl={menu.imageUrl} position={menu.imagePosition}/></div><div className="px-4 pt-4 sm:px-5"><p className="text-xs font-semibold text-bite-tomato">{displayCategory(menu.category ?? "Main menu")}</p><h3 className="text-base font-bold text-bite-ink sm:text-lg">{menu.name}</h3><p className="mt-1 text-sm leading-6 text-bite-muted">{menu.description}</p></div></Link><div className="p-4 pt-3 sm:px-5 sm:pb-5"><PlatformPriceComparison prices={menu.prices} isAuthenticated={isAuthenticated}/></div></article>)}</div></section>)}</div> : <EmptyState title="No menu items found" description="Try a different search."/>}
    </section>
  </div>;
}
