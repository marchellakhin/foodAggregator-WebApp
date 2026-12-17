"use client";

import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import Card from "@/components/ui/card";
import FoodPhoto from "@/components/ui/food-photo";
import type { MenuItem, RestaurantItem } from "@/features/explore/services/explore-service";
import FavoriteToggle from "@/features/profile/components/favorite-toggle";
import { apiRequest } from "@/lib/api/client";

type ComparisonPlatform = {
  platform: { code: string; name: string };
  availability: string;
  basePrice: number;
  variantAdjustment: number;
  discountAmount: number;
  priceAfterDiscount: number;
  totalEstimate: number | null;
  shippingFee: number | null;
  serviceFee: number | null;
  feesIncluded: boolean;
  isEstimate: boolean;
  isCheapest: boolean;
  priceUpdatedAt: string | null;
  availabilityUpdatedAt: string | null;
};

type Comparison = {
  platforms: ComparisonPlatform[];
  unavailablePlatforms: Array<{ platform: { code: string; name: string }; availability: string; reason: string; message: string; priceUpdatedAt?: string | null; availabilityUpdatedAt?: string | null }>;
  feesAvailable: boolean;
  comparedAt: string;
  message: string;
};

function useComparisonStale(platforms: ComparisonPlatform[]) {
  const [staleFlags, setStaleFlags] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const flags: Record<string, boolean> = {};
    platforms.forEach((item) => {
      const source = item.platform.code;
      if (source !== "demo" && item.priceUpdatedAt !== null) {
        flags[source] = Date.now() - Date.parse(item.priceUpdatedAt) > 86400000;
      } else {
        flags[source] = false;
      }
    });
    setStaleFlags(flags);
  }, [platforms]);
  return staleFlags;
}

const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

type VariantOption = { id: string; name: string; additionalPrice: number };
type VariantGroup = { id: string; name: string; isRequired: boolean; minSelect: number; maxSelect: number; options: VariantOption[] };

export default function ProductDetailExperience({
  restaurant,
  menu,
  variantGroups = [],
  backHref
}: {
  restaurant: RestaurantItem;
  menu: MenuItem;
  variantGroups?: VariantGroup[];
  backHref: string
}) {
  useEffect(() => { void apiRequest("/api/history", { method: "POST", body: JSON.stringify({ activityType: "product_view", productId: menu.id }) }).catch(() => {}); }, [menu.id]);
  const groups = variantGroups;
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [attempted, setAttempted] = useState(false);
  const [saved, setSaved] = useState(false);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [comparisonError, setComparisonError] = useState("");
  const [comparisonRetry, setComparisonRetry] = useState(0);
  const staleFlags = useComparisonStale(comparison?.platforms ?? []);
  const selectedCount = (id: string) => (selected[id] ?? []).length;
  const valid = groups.every(g => selectedCount(g.id) >= g.minSelect && selectedCount(g.id) <= g.maxSelect);
  const selectedOptionIds = Object.values(selected).flat();
  const selectedOptionKey = selectedOptionIds.join(",");
  useEffect(() => { if (!valid || menu.available !== true) { setComparison(null); return; } let cancelled = false; setComparisonLoading(true); setComparisonError(""); void apiRequest<Comparison>("/api/comparison", { method: "POST", body: JSON.stringify({ productId: menu.id, variantOptionIds: selectedOptionKey ? selectedOptionKey.split(",") : [] }) }).then(value => { if (!cancelled) setComparison(value); }).catch(error => { if (!cancelled) setComparisonError(error instanceof Error ? error.message : "Perbandingan belum tersedia.") }).finally(() => { if (!cancelled) setComparisonLoading(false) }); return () => { cancelled = true; }; }, [menu.id, menu.available, selectedOptionKey, valid, comparisonRetry]);
  const total = comparison?.platforms.length ? Math.min(...comparison.platforms.map(item => item.totalEstimate ?? item.priceAfterDiscount)) : null;
  const toggle = (groupId: string, optionId: string, max: number) => setSelected(curr => { const items = curr[groupId] ?? []; if (items.includes(optionId)) return { ...curr, [groupId]: items.filter(x => x !== optionId) }; return { ...curr, [groupId]: max === 1 ? [optionId] : items.length < max ? [ ... items, optionId] : items }; });
  return <section className="mx-auto max-w-4xl space-y-5"><Link href={backHref} className="inline-flex min-h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-bite-ink hover:bg-bite-surface"><ArrowLeft size={16}/> Back to {restaurant.name}</Link>
    <Card className="overflow-hidden p-0"><div className="relative h-60 bg-bite-surface sm:h-80"><FoodPhoto alt={menu.name} imageUrl={menu.imageUrl} className="absolute inset-0"/></div><div className="p-5 sm:p-8"><p className="text-sm font-semibold text-bite-tomato">{restaurant.name} · {menu.category ?? "Menu utama"}</p><div className="mt-2 flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-extrabold tracking-tight text-bite-ink">{menu.name}</h1><FavoriteToggle type="product" targetId={menu.id} /></div><p className="mt-3 leading-6 text-bite-muted">{menu.description}</p><div className="mt-4 flex flex-wrap gap-2 text-xs"><span className="rounded-lg bg-bite-surface px-3 py-2">GoFood · {menu.prices.gofood.price} · {menu.prices.gofood.availabilityStatus === "unknown" ? "status belum diketahui" : menu.prices.gofood.available ? "tersedia" : "tidak tersedia"}</span><span className="rounded-lg bg-bite-surface px-3 py-2">GrabFood · {menu.prices.grabfood.price} · {menu.prices.grabfood.availabilityStatus === "unknown" ? "status belum diketahui" : menu.prices.grabfood.available ? "tersedia" : "tidak tersedia"}</span></div>
    {menu.available !== true ? <div className="mt-6 rounded-xl bg-bite-surface p-4 text-sm font-semibold text-bite-muted">Ketersediaan menu belum dikonfirmasi oleh katalog.</div> : <><div className="mt-7 space-y-4">{groups.map(g=><fieldset key={g.id} className="rounded-2xl border border-bite-border p-4"><legend className="px-2 font-bold text-bite-ink">{g.name} <span className="text-xs font-medium text-bite-muted">{g.isRequired?"Wajib":"Opsional"} · pilih {g.minSelect}{g.maxSelect>g.minSelect?`–${g.maxSelect}`:""}</span></legend><div className="mt-2 space-y-2">{g.options.map(o=>{const checked=(selected[g.id]??[]).includes(o.id);return <label key={o.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 hover:bg-bite-surface"><input type={g.maxSelect===1?"radio":"checkbox"} name={g.id} checked={checked} onChange={()=>toggle(g.id,o.id,g.maxSelect)} className="accent-bite-tomato"/><span className="flex-1 text-sm font-medium">{o.name}</span><span className="text-sm text-bite-muted">{o.additionalPrice?`+${rupiah(o.additionalPrice)}`:"Tanpa biaya"}</span></label>})}</div>{attempted&&selectedCount(g.id)<g.minSelect?<p className="mt-2 text-sm font-semibold text-red-700">Pilih minimal {g.minSelect} opsi untuk {g.name}.</p>:null}</fieldset>)}</div><div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-bite-border pt-5"><div><p className="text-xs text-bite-muted">Harga katalog · pilihan varian</p><p className="text-xl font-extrabold text-bite-ink">{total === null ? "Belum tersedia" : rupiah(total)}</p></div><button type="button" onClick={()=>{setAttempted(true);if(valid)setSaved(true)}} className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-bite-tomato px-5 font-bold text-white hover:bg-bite-tomato-hover">{saved?<><CheckCircle2 size={17}/> Pilihan tersimpan</>:"Simpan pilihan"}</button></div>{attempted&&!valid?<p role="alert" className="mt-3 text-sm font-semibold text-red-700">Lengkapi pilihan wajib sesuai batas jumlah sebelum melanjutkan.</p>:null}{saved&&<p role="status" className="mt-3 text-sm text-bite-green">Pilihan tersimpan untuk pratinjau. Pemesanan belum tersedia.</p>}</>}
    </div></Card><Card className="p-5"><h2 className="font-bold text-bite-ink">Perbandingan pilihan</h2><p className="mt-1 text-xs text-bite-muted">Harga, opsi varian, ketersediaan, dan voucher hasil perhitungan backend. Ongkir/service fee ditampilkan hanya jika API menyediakan.</p>{comparisonLoading&&<p className="mt-3 text-sm text-bite-muted">Memuat perbandingan…</p>}{comparisonError&&<p role="alert" className="mt-3 text-sm text-red-700">{comparisonError}<button className="ml-2 font-bold underline" onClick={()=>setComparisonRetry(value=>value+1)}>Coba lagi</button></p>}{comparison&&<><div className="mt-4 grid gap-3 sm:grid-cols-2">{comparison.platforms.map(item=>{const source=item.platform.code;const stale=staleFlags[source]??false;return <div key={item.platform.code} className={`rounded-xl border p-4 ${item.isCheapest?"border-bite-green bg-bite-green-soft":"border-bite-border"}`}><div className="relative h-28 overflow-hidden rounded-xl"><FoodPhoto alt={`Foto ${menu.name}`} imageUrl={menu.imageUrl} className="absolute inset-0"/></div><div className="mt-3 flex justify-between gap-2"><p className="font-semibold">{item.platform.name}</p>{item.isCheapest&&<span className="text-xs font-bold text-bite-green">Termurah</span>}</div><p className="mt-2 text-lg font-extrabold">{rupiah(item.totalEstimate??item.priceAfterDiscount)}</p><p className="mt-1 text-xs text-bite-muted">{source==="demo"?"Simulasi DEMO, bukan harga live":item.isEstimate?"Estimasi katalog":"Data katalog"} · {item.availability}{stale?" · Data mungkin usang":""}</p><p className="mt-1 text-xs text-bite-muted">Varian +{rupiah(item.variantAdjustment)} · diskon {rupiah(item.discountAmount)}</p><p className="mt-1 text-xs text-bite-muted">Harga diperbarui {item.priceUpdatedAt?new Date(item.priceUpdatedAt).toLocaleString("id-ID"):"belum diketahui"}</p><p className="mt-1 text-xs text-bite-muted">{item.shippingFee===null&&item.serviceFee===null?"Ongkir dan biaya layanan belum tersedia":"Biaya sesuai data API"}</p></div>})}</div>{comparison.unavailablePlatforms.length>0&&<div className="mt-3 space-y-2">{comparison.unavailablePlatforms.map(item=><p key={item.platform.code} className="rounded-lg bg-bite-surface p-3 text-sm text-bite-muted">{item.platform.name}: {item.message} ({item.availability}) · harga diperbarui {item.priceUpdatedAt?new Date(item.priceUpdatedAt).toLocaleString("id-ID"):"belum diketahui"}</p>)}</div>}<p className="mt-3 text-xs text-bite-muted">Dihitung {new Date(comparison.comparedAt).toLocaleString("id-ID")} · {comparison.message}</p></>}{!comparison&& !comparisonLoading&&!comparisonError&&<p className="mt-3 text-sm text-bite-muted">Pilih semua varian wajib untuk melihat perbandingan.</p>}</Card><p className="rounded-xl bg-bite-surface px-4 py-3 text-xs leading-5 text-bite-muted">Harga bersumber dari katalog backend. Provider demo adalah simulasi, bukan harga live marketplace. Pengiriman dan service fee tidak dihitung tanpa nilai dari API.</p></section>;
}
