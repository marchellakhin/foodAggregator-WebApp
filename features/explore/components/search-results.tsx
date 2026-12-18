"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search, Star, MapPin, ArrowUpDown } from "lucide-react";
import FoodPhoto from "@/components/ui/food-photo";
import EmptyState from "@/components/ui/empty-state";
import type { ExploreCategory, RestaurantItem } from "@/features/explore/services/explore-service";
import { displayCategory, displayRating } from "@/features/explore/utils/restaurant-display";
import { apiRequest } from "@/lib/api/client";

export default function SearchResults({ restaurants, categories, initialQuery, initialCategory, initialPlatform, initialSort, initialPage }: { restaurants: RestaurantItem[]; categories: ExploreCategory[]; initialQuery: string; initialCategory: string; initialPlatform: string; initialSort: string; initialPage: number }) {
  const router = useRouter(); const searchParams = useSearchParams();
  const initialValidCategory = initialCategory === "all" || categories.some(c=>c.label===initialCategory) ? initialCategory : "all";
  const [query, setQuery] = useState(initialQuery); const [category, setCategory] = useState(initialValidCategory); const [platform, setPlatform] = useState(initialPlatform); const [sort, setSort] = useState(initialSort); const [page, setPage] = useState(initialPage);
  const matches = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("en");
    return restaurants.filter(r => (category === "all" || r.menus.some(menu=>menu.category===category)) && (!q || `${r.name} ${displayCategory(r.category)} ${r.summary} ${r.menus.map(m => `${m.name} ${m.description}`).join(" ")}`.toLocaleLowerCase("en").includes(q)) && (platform === "all" || r.menus.some(m => m.prices[platform as "gofood" | "grabfood"].available === true)))
      .sort((a,b) => a.name.localeCompare(b.name, "en"));
  }, [restaurants, query, category, platform]);
  const menuMatches = useMemo(() => {
    const q=query.trim().toLocaleLowerCase("en");
    if(!q)return [];
    return restaurants.flatMap(restaurant=>restaurant.menus.filter(menu=>(category==="all"||menu.category===category)&&`${menu.name} ${menu.description}`.toLocaleLowerCase("en").includes(q)&&(platform==="all"||menu.prices[platform as "gofood"|"grabfood"].available === true)).map(menu=>({restaurant,menu})))
      .sort((a,b)=>a.menu.name.localeCompare(b.menu.name,"en"));
  },[restaurants,query,category,platform]);
  const pageSize = 6; const pageItems = matches.slice(0, page * pageSize);
  useEffect(() => { const term=query.trim(); if(!term)return; const timer=window.setTimeout(()=>{void apiRequest("/api/history",{method:"POST",body:JSON.stringify({activityType:"search",query:term})}).catch(()=>{});},500); return ()=>window.clearTimeout(timer); },[query]);
  function sync(next: {q?:string;category?:string;platform?:string;sort?:string;page?:number}) { const p = new URLSearchParams(searchParams.toString()); for (const [key,value] of Object.entries(next)) { if (value===undefined||value==="") p.delete(key); else p.set(key,String(value)); } router.replace(`/search?${p.toString()}`, { scroll: false }); }
  function updateQuery(value: string) { setQuery(value); setPage(1); sync({q:value,page:1}); }
  return <section className="space-y-6">
    <div><h1 className="text-3xl font-extrabold tracking-tight text-bite-ink">Search results</h1><p className="mt-2 text-sm text-bite-muted">{matches.length} restaurants found{query ? ` for “${query}”` : ""}.</p></div>
    <div className="grid gap-3 rounded-2xl border border-bite-border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
      <label className="flex min-h-10 items-center gap-2 rounded-xl border border-bite-border px-3"><Search size={16}/><span className="sr-only">Search</span><input className="min-w-0 flex-1 outline-none" value={query} onChange={e=>updateQuery(e.target.value)} placeholder="Restaurant or dish" /></label>
      <select aria-label="Category" className="min-h-10 rounded-xl border border-bite-border bg-white px-3 text-sm" value={category} onChange={e=>{setCategory(e.target.value);setPage(1);sync({category:e.target.value,page:1})}}><option value="all">All categories</option>{categories.filter(c=>c.id!=="all").map(c=><option key={c.id} value={c.label}>{displayCategory(c.label)}</option>)}</select>
      <select aria-label="Platform" className="min-h-10 rounded-xl border border-bite-border bg-white px-3 text-sm" value={platform} onChange={e=>{setPlatform(e.target.value);sync({platform:e.target.value,page:1})}}><option value="all">All platforms</option><option value="gofood">GoFood</option><option value="grabfood">GrabFood</option></select>
      <label className="flex items-center gap-2 rounded-xl border border-bite-border px-3"><ArrowUpDown size={16}/><select aria-label="Sort by" className="min-h-10 flex-1 bg-white text-sm" value={sort} onChange={e=>{setSort(e.target.value);sync({sort:e.target.value})}}><option value="name">Restaurant or menu name</option></select></label>
    </div>
    {pageItems.length ? <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">{pageItems.map(r=><Link key={r.id} href={`/explore/${r.slug}?${new URLSearchParams({source:"search",q:query,category,platform,sort,page:String(page)}).toString()}`} className="group overflow-hidden rounded-2xl border border-bite-border bg-white hover:border-bite-tomato/50"><div className="relative h-36 sm:h-44"><FoodPhoto alt={r.name} imageUrl={r.imageUrl} className="absolute inset-0"/></div><div className="p-3 sm:p-4"><div className="flex justify-between"><span className="text-xs font-semibold text-bite-tomato">{displayCategory(r.category)}</span><span className="flex items-center gap-1 text-sm"><Star size={14} className="fill-bite-gold text-bite-gold"/><span>{displayRating(r.rating)}</span></span></div><h2 className="mt-1 font-bold text-bite-ink">{r.name}</h2><p className="mt-1 line-clamp-2 text-sm text-bite-muted">{r.summary}</p><div className="mt-3 flex justify-between border-t border-bite-border pt-3 text-xs text-bite-muted"><span className="flex items-center gap-1"><MapPin size={13}/>{r.distance}</span><span>{r.menus.length} items</span></div></div></Link>)}</div> : menuMatches.length===0 ? <EmptyState title="No results found" description="Try another keyword, category, or platform."/> : null}
    {menuMatches.length>0&&<section aria-labelledby="menu-results-title"><h2 id="menu-results-title" className="mb-3 text-xl font-bold text-bite-ink">Matching menu items <span className="text-sm font-medium text-bite-muted">({menuMatches.length})</span></h2><div className="grid gap-3 sm:grid-cols-2">{menuMatches.slice(0,page*pageSize).map(({restaurant,menu})=><Link key={`${restaurant.id}-${menu.id}`} href={`/explore/${restaurant.slug}/${menu.id}?${new URLSearchParams({source:"search",q:query,category,platform,sort,page:String(page)}).toString()}`} className="flex min-h-24 items-center gap-4 rounded-2xl border border-bite-border bg-white p-3 hover:border-bite-tomato/50"><div className="relative size-20 shrink-0 overflow-hidden rounded-xl"><FoodPhoto alt={menu.name} imageUrl={menu.imageUrl} className="absolute inset-0"/></div><span className="min-w-0 flex-1"><span className="block truncate font-bold text-bite-ink">{menu.name}</span><span className="mt-1 block truncate text-xs text-bite-muted">{restaurant.name} · {restaurant.category}</span><span className="mt-1 block text-xs font-semibold text-bite-tomato">{platform==="grabfood"?menu.prices.grabfood.price:menu.prices.gofood.price}</span></span></Link>)}</div></section>}
    {(pageItems.length < matches.length || page*pageSize < menuMatches.length) && <button onClick={()=>{const next=page+1;setPage(next);sync({page:next})}} className="mx-auto flex min-h-9 rounded-lg border border-bite-border bg-white px-4 text-xs font-semibold">Load more results</button>}
  </section>;
}
