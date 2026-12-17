"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/card";
import { apiRequest, ApiError } from "@/lib/api/client";

type Favorite = { id: string; type: "restaurant" | "product"; restaurantId: string | null; productId: string | null; restaurantName: string | null; productName: string | null; restaurantSlug: string | null; isAvailable: boolean };
type Activity = { id: string; activityType: string; queryText: string | null; restaurantName: string | null; productName: string | null; createdAt: string };
type RecordItem = Favorite | Activity;

async function fetchRecords(kind: "favorites" | "history", page: number): Promise<RecordItem[]> {
  if (kind === "favorites") {
    const data = await apiRequest<{ items: Favorite[] }>("/api/favorites");
    return data.items;
  }
  const data = await apiRequest<{ items: Activity[] }>(`/api/history?page=${page}&pageSize=20`);
  return data.items;
}

function errorMessage(error: unknown) {
  return error instanceof ApiError && error.status === 401
    ? "Sign in to view this account data."
    : error instanceof Error ? error.message : "Data could not be loaded.";
}

export default function PersonalRecords({ kind }: { kind: "favorites" | "history" }) {
  const [items, setItems] = useState<RecordItem[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  async function load(nextPage = page) {
    setLoading(true);
    setError("");
    try {
      setItems(await fetchRecords(kind, nextPage));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetchRecords(kind, 1)
      .then((records) => { if (active) setItems(records); })
      .catch((caught: unknown) => { if (active) setError(errorMessage(caught)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind]);

  async function remove(item: Favorite) {
    try {
      await apiRequest(`/api/favorites/${item.id}`, { method: "DELETE" });
      setItems((current) => current.filter((row) => row.id !== item.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Favorite could not be removed.");
    }
  }

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div><h1 className="text-3xl font-extrabold text-bite-ink">{kind === "favorites" ? "Favorites" : "Activity history"}</h1></div>
      {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button className="ml-3 font-bold underline" onClick={() => void load()}>Retry</button></div>}
      {loading ? <Card className="p-6 text-sm text-bite-muted">Loading…</Card> : items.length === 0 ? <Card className="p-8 text-center"><p className="font-bold">Nothing here yet</p><Link className="mt-3 inline-block text-sm font-semibold text-bite-tomato" href="/explore">Explore restaurants</Link></Card> : (
        <Card className="divide-y divide-bite-border p-0">
          {items.map((item) => kind === "favorites" ? (
            <div key={item.id} className="flex items-center gap-4 p-4">
              <div className="min-w-0 flex-1"><p className="font-bold text-bite-ink">{(item as Favorite).type === "restaurant" ? (item as Favorite).restaurantName : (item as Favorite).productName}</p><p className="mt-1 text-sm text-bite-muted">{(item as Favorite).restaurantName}{!(item as Favorite).isAvailable ? " · Availability unknown" : ""}</p></div>
              {(item as Favorite).restaurantSlug && <Link href={`/explore/${(item as Favorite).restaurantSlug}`} className="text-sm font-semibold text-bite-tomato">View</Link>}
              <button onClick={() => void remove(item as Favorite)} className="text-sm text-bite-muted">Remove</button>
            </div>
          ) : (
            <div key={item.id} className="p-4"><p className="font-bold text-bite-ink">{(item as Activity).productName ?? (item as Activity).restaurantName ?? (item as Activity).queryText ?? (item as Activity).activityType}</p><p className="mt-1 text-sm text-bite-muted">{(item as Activity).activityType.replaceAll("_", " ")} · {new Date((item as Activity).createdAt).toLocaleString("en-US")}</p></div>
          ))}
        </Card>
      )}
      {kind === "history" && <div className="flex justify-center gap-3"><button disabled={page <= 1 || loading} onClick={() => { const next = page - 1; setPage(next); void load(next); }} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Previous</button><span className="py-2 text-sm">Page {page}</span><button disabled={items.length < 20 || loading} onClick={() => { const next = page + 1; setPage(next); void load(next); }} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Next</button></div>}
    </section>
  );
}
