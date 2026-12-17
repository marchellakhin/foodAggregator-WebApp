"use client";

import { useEffect, useState } from "react";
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
type SyncStatus = {
  scheduler?: { providerCode?: string; lastRunAt?: string | null };
  counts?: { openAlerts: number; offersTracked: number; failedJobs: number; activePriceOverrides: number; activeAvailabilityOverrides: number };
};
type PriceOperationsData = { offers: Offer[]; sync: SyncStatus };

async function fetchPriceOperations(status: string): Promise<PriceOperationsData> {
  const query = new URLSearchParams({ page: "1", pageSize: "50" });
  if (status) query.set("status", status);
  const [offers, sync] = await Promise.all([
    apiRequest<{ items: Offer[] }>(`/api/admin/catalog/sync/offers?${query}`),
    apiRequest<SyncStatus>("/api/admin/catalog/sync/status"),
  ]);
  return { offers: offers.items, sync };
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function CatalogPriceOperations() {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [status, setStatus] = useState("");
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  function applyData(data: PriceOperationsData) {
    setOffers(data.offers);
    setSync(data.sync);
  }

  async function load() {
    setLoading(true);
    setError("");
    try {
      applyData(await fetchPriceOperations(status));
    } catch (caught) {
      setError(errorMessage(caught, "Price sync data could not be loaded."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetchPriceOperations(status)
      .then((data) => {
        if (!active) return;
        setOffers(data.offers);
        setSync(data.sync);
      })
      .catch((caught: unknown) => {
        if (active) setError(errorMessage(caught, "Price sync data could not be loaded."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [status]);

  async function refresh() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/admin/catalog/sync/refresh", { method: "POST", body: JSON.stringify({}) });
      setNotice("Price refresh completed.");
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Price refresh failed."));
    } finally {
      setBusy(false);
    }
  }

  async function setPrice(row: Offer) {
    const raw = window.prompt("Override price. Leave blank to clear it.");
    if (raw === null) return;
    const price = Number(raw);
    if (raw.trim() && (!Number.isFinite(price) || price <= 0)) {
      setError("Enter a positive price.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (raw.trim()) {
        await apiRequest(`/api/admin/offers/${row.offerId}/override`, {
          method: "PUT",
          body: JSON.stringify({ priceOverrideActive: true, overridePrice: price, priceOverrideReason: "Manual admin override" }),
        });
      } else {
        await apiRequest(`/api/admin/offers/${row.offerId}/override?field=price&reason=${encodeURIComponent("Manual override cleared")}`, { method: "DELETE" });
      }
      setNotice("Price override saved.");
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Price override failed."));
    } finally {
      setBusy(false);
    }
  }

  async function setAvailability(row: Offer) {
    const raw = window.prompt("Availability: available, unavailable, or unknown");
    if (raw === null) return;
    const value = raw.trim().toLowerCase();
    if (!["available", "unavailable", "unknown"].includes(value)) {
      setError("Choose available, unavailable, or unknown.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/admin/offers/${row.offerId}/availability`, {
        method: "POST",
        body: JSON.stringify({ status: value, sourceType: "manual" }),
      });
      setNotice("Availability updated.");
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Availability could not be updated."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      <h1 className="text-3xl font-extrabold">Price sync</h1>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-2 underline">Retry</button></p>}
      {notice && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-bold">Sync status</h2>
            <p className="mt-1 text-xs text-bite-muted">Provider: {sync?.scheduler?.providerCode ?? "Unavailable"} · Last run: {sync?.scheduler?.lastRunAt ? new Date(sync.scheduler.lastRunAt).toLocaleString("en-US") : "Never"}</p>
            <p className="mt-1 text-xs text-bite-muted">{sync?.counts?.offersTracked ?? 0} offers · {sync?.counts?.openAlerts ?? 0} stale alerts · {sync?.counts?.failedJobs ?? 0} failed jobs</p>
          </div>
          <button disabled={busy} onClick={() => void refresh()} className="rounded-xl bg-bite-tomato px-4 py-2 text-sm font-bold text-white">{busy ? "Refreshing…" : "Refresh prices"}</button>
        </div>
      </Card>
      <label className="text-sm font-semibold">Filter <select value={status} onChange={(event) => { setStatus(event.target.value); setLoading(true); setError(""); }} className="ml-2 rounded-lg border p-2"><option value="">All offers</option><option value="fresh">Fresh</option><option value="stale">Stale</option><option value="never_synced">Never synced</option><option value="demo">Simulated data</option></select></label>
      {loading ? <Card className="p-6 text-sm text-bite-muted">Loading offers…</Card> : (
        <div className="space-y-3">
          {offers.length ? offers.map((offer) => (
            <Card key={offer.offerId}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="font-bold">{offer.productName ?? "Menu item"} · {offer.platform?.name ?? "Platform"}</h2><p className="text-sm text-bite-muted">{offer.status.replaceAll("_", " ")} · {offer.effective.price.sourceType ?? "Source unknown"}</p></div>
                <div className="flex gap-3"><button disabled={busy} onClick={() => void setPrice(offer)} className="text-sm font-bold text-bite-tomato">Override price</button><button disabled={busy} onClick={() => void setAvailability(offer)} className="text-sm font-bold text-bite-tomato">Override availability</button></div>
              </div>
              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><p>Price: {offer.effective.price.price === null ? "Unavailable" : `${offer.effective.price.currency ?? ""} ${offer.effective.price.price.toLocaleString("en-US")}`}</p><p>Availability: {offer.effective.availability.status ?? "unknown"}</p><p>Updated: {offer.effective.price.recordedAt ? new Date(offer.effective.price.recordedAt).toLocaleString("en-US") : "Never"}</p></div>
              {offer.freshness.isStale && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Stale price · verify before use.</p>}
              {offer.effective.price.sourceType === "demo" && <p className="mt-2 text-xs text-bite-muted">Simulated price data · not a live marketplace price.</p>}
            </Card>
          )) : <Card className="p-6 text-sm text-bite-muted">No offers match this filter.</Card>}
        </div>
      )}
    </section>
  );
}
