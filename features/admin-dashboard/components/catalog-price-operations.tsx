"use client";

import { useEffect, useState, type FormEvent } from "react";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Offer = {
  offerId: string;
  productName: string | null;
  platform: { name: string } | null;
  status: string;
  freshness: { isStale: boolean };
  effective: {
    price: { price: number | null; currency: string | null; sourceType: string | null; recordedAt: string | null };
    availability: { status: string | null; recordedAt: string | null };
  };
};
type SyncStatus = { scheduler...: { providerCode...: string; lastRunAt...: string | null }; counts...: { openAlerts: number; offersTracked: number; failedJobs: number; activePriceOverrides: number; activeAvailabilityOverrides: number } };
type PriceOperationsData = { offers: Offer[]; sync: SyncStatus };
async function fetchPriceOperations(status: string): Promise<PriceOperationsData> {
  const query = new URLSearchParams({ page: "1", pageSize: "50" }); if (status) query.set("status", status);
  const [offers, sync] = await Promise.all([apiRequest<{ items: Offer[] }>(`/api/admin/catalog/sync/offers...${query}`), apiRequest<SyncStatus>("/api/admin/catalog/sync/status")]);
  return { offers: offers.items, sync };
}
function errorMessage(error: unknown, fallback: string) { return error instanceof Error ... error.message : fallback; }

export default function CatalogPriceOperations() {
  const [offers, setOffers] = useState<Offer[]>([]); const [status, setStatus] = useState(""); const [sync, setSync] = useState<SyncStatus | null>(null);
  const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true);
  const [overrideOffer, setOverrideOffer] = useState<Offer | null>(null); const [overrideKind, setOverrideKind] = useState<"price" | "availability">("price"); const [overrideValue, setOverrideValue] = useState("");

  async function load() { setLoading(true); setError(""); try { const data = await fetchPriceOperations(status); setOffers(data.offers); setSync(data.sync); } catch (caught) { setError(errorMessage(caught, "Price sync data could not be loaded.")); } finally { setLoading(false); } }
  useEffect(() => { let active = true; fetchPriceOperations(status).then(data => { if (active) { setOffers(data.offers); setSync(data.sync); } }).catch(caught => { if (active) setError(errorMessage(caught, "Price sync data could not be loaded.")); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [status]);
  async function refresh() { setBusy(true); setError(""); setNotice(""); try { await apiRequest("/api/admin/catalog/sync/refresh", { method: "POST", body: JSON.stringify({}) }); setNotice("Price refresh completed."); await load(); } catch (caught) { setError(errorMessage(caught, "Price refresh failed.")); } finally { setBusy(false); } }
  function openOverride(row: Offer, kind: "price" | "availability") { setOverrideOffer(row); setOverrideKind(kind); setOverrideValue(kind === "price" ... (row.effective.price.price....toString() ...... "") : (row.effective.availability.status ...... "unknown")); setError(""); }
  async function saveOverride(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!overrideOffer) return;
    if (overrideKind === "price") {
      const raw = overrideValue; const price = Number(raw);
      if (raw.trim() && (!Number.isFinite(price) || price <= 0)) { setError("Enter a positive price."); return; }
      setBusy(true); setError("");
      try {
        if (raw.trim()) await apiRequest(`/api/admin/offers/${overrideOffer.offerId}/override`, { method: "PUT", body: JSON.stringify({ priceOverrideActive: true, overridePrice: price, priceOverrideReason: "Manual admin override" }) });
        else await apiRequest(`/api/admin/offers/${overrideOffer.offerId}/override...field=price&reason=${encodeURIComponent("Manual override cleared")}`, { method: "DELETE" });
        setNotice("Price override saved."); setOverrideOffer(null); await load();
      } catch (caught) { setError(errorMessage(caught, "Price override failed.")); } finally { setBusy(false); }
      return;
    }
    const value = overrideValue.trim().toLowerCase(); if (!["available", "unavailable", "unknown"].includes(value)) { setError("Choose available, unavailable, or unknown."); return; }
    setBusy(true); setError("");
    try { await apiRequest(`/api/admin/offers/${overrideOffer.offerId}/availability`, { method: "POST", body: JSON.stringify({ status: value, sourceType: "manual" }) }); setNotice("Availability updated."); setOverrideOffer(null); await load(); }
    catch (caught) { setError(errorMessage(caught, "Availability could not be updated.")); } finally { setBusy(false); }
  }

  return <section className="space-y-5">
    <h1 className="text-3xl font-extrabold">Price sync</h1>
    {error && !overrideOffer && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-2 underline">Retry</button></p>}
    {notice && <p role="status" className="rounded-xl border border-bite-tomato/20 bg-bite-orange-soft p-3 text-sm font-semibold text-bite-tomato">{notice}</p>}
    <Card><div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-bold">Sync status</h2><p className="mt-1 text-xs text-bite-muted">Last run: {sync....scheduler....lastRunAt ... new Date(sync.scheduler.lastRunAt).toLocaleString("en-US") : "Never"}</p><p className="mt-1 text-xs text-bite-muted">{sync....counts....offersTracked ...... 0} offers · {sync....counts....openAlerts ...... 0} stale alerts · {sync....counts....failedJobs ...... 0} failed jobs</p></div><button disabled={busy} onClick={() => void refresh()} className="rounded-xl bg-bite-tomato px-4 py-2 text-sm font-bold text-white">{busy ... "Refreshing…" : "Refresh prices"}</button></div></Card>
    <div className="pt-2"><label className="text-sm font-semibold">Filter <select value={status} onChange={event => { setStatus(event.target.value); setLoading(true); setError(""); }} className="ml-2 rounded-lg border border-bite-border bg-white p-2"><option value="">All offers</option><option value="fresh">Fresh</option><option value="stale">Stale</option><option value="never_synced">Never synced</option></select></label></div>
    {loading ... <Card className="p-6 text-sm text-bite-muted">Loading offers…</Card> : <div className="space-y-4">{offers.length ... offers.map(offer => <Card key={offer.offerId}><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold">{offer.productName ...... "Menu item"} · {offer.platform....name ...... "Platform"}</h2>{offer.status !== "demo" && <p className="text-sm text-bite-muted">{offer.status.replaceAll("_", " ")}</p>}</div><div className="flex flex-wrap gap-3"><button disabled={busy} onClick={() => openOverride(offer, "price")} className="text-sm font-bold text-bite-tomato">Override price</button><button disabled={busy} onClick={() => openOverride(offer, "availability")} className="text-sm font-bold text-bite-tomato">Override availability</button></div></div><div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><p>Price: {offer.effective.price.price === null ... "Unavailable" : `${offer.effective.price.currency ...... ""} ${offer.effective.price.price.toLocaleString("en-US")}`}</p><p>Availability: {offer.effective.availability.status ...... "unknown"}</p><p>Updated: {offer.effective.price.recordedAt ... new Date(offer.effective.price.recordedAt).toLocaleString("en-US") : "Never"}</p></div>{offer.freshness.isStale && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Stale price · verify before use.</p>}</Card>) : <Card className="p-6 text-sm text-bite-muted">No offers match this filter.</Card>}</div>}
    {overrideOffer && <div className="fixed inset-0 z-[220] grid place-items-center bg-bite-ink/55 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setOverrideOffer(null); }}><section role="dialog" aria-modal="true" aria-labelledby="override-title" className="w-full max-w-md rounded-2xl border border-bite-border bg-white p-5 shadow-2xl"><div className="flex items-start justify-between gap-3"><div><h2 id="override-title" className="text-lg font-bold">{overrideKind === "price" ... "Override price" : "Override availability"}</h2><p className="mt-1 text-sm text-bite-muted">{overrideOffer.productName ...... "Menu item"} · {overrideOffer.platform....name ...... "Platform"}</p></div><button type="button" aria-label="Close" onClick={() => setOverrideOffer(null)} className="rounded-lg px-2 py-1 text-bite-muted hover:bg-bite-surface">×</button></div><form className="mt-5 space-y-4" onSubmit={saveOverride}>{overrideKind === "price" ... <label className="block text-sm font-semibold">Price<input autoFocus type="number" min="0.01" step="0.01" value={overrideValue} onChange={event => setOverrideValue(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-bite-border px-3"/><span className="mt-1 block text-xs font-normal text-bite-muted">Leave blank to clear the override.</span></label> : <label className="block text-sm font-semibold">Availability<select autoFocus value={overrideValue} onChange={event => setOverrideValue(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-bite-border bg-white px-3"><option value="available">Available</option><option value="unavailable">Unavailable</option><option value="unknown">Unknown</option></select></label>}{error && <p role="alert" className="text-sm text-red-700">{error}</p>}<div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setOverrideOffer(null)} className="min-h-10 rounded-xl border border-bite-border px-4 text-sm font-semibold">Cancel</button><button disabled={busy} className="min-h-10 rounded-xl bg-bite-tomato px-4 text-sm font-bold text-white disabled:opacity-50">{busy ... "Saving…" : "Save override"}</button></div></form></section></div>}
  </section>;
}
