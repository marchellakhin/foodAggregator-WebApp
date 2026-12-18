"use client";

import { useEffect, useState } from "react";
import { Heart } from "lucide-react";
import { apiRequest } from "@/lib/api/client";

type Favorite = { id: string; type: "restaurant" | "product"; restaurantId: string | null; productId: string | null };
export default function FavoriteToggle({ type, targetId }: { type: Favorite["type"]; targetId: string }) {
  const [favoriteId, setFavoriteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { void apiRequest<{items:Favorite[]}>("/api/favorites").then(({items}) => { const row = items.find(item => type === "restaurant" ? item.type === type && item.restaurantId === targetId : item.type === type && item.productId === targetId); setFavoriteId(row?.id ?? null); }).catch(() => {}); }, [type, targetId]);
  async function toggle() {
    setBusy(true); setMessage("");
    try {
      if (favoriteId) { await apiRequest(`/api/favorites/${favoriteId}`, { method: "DELETE" }); setFavoriteId(null); }
      else { const result = await apiRequest<Favorite>("/api/favorites", { method: "POST", body: JSON.stringify(type === "restaurant" ? { type, restaurantId: targetId } : { type, productId: targetId }) }); setFavoriteId(result.id); }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Favorite could not be updated."); }
    finally { setBusy(false); }
  }
  return <span className="inline-flex flex-col items-start"><button type="button" disabled={busy} aria-pressed={Boolean(favoriteId)} onClick={() => void toggle()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full border border-bite-border bg-white px-4 text-sm font-semibold text-bite-ink disabled:opacity-50"><Heart size={16} className={favoriteId ? "fill-bite-tomato text-bite-tomato" : ""}/>{favoriteId ? "Saved" : "Save favorite"}</button>{message && <span role="status" className="mt-1 max-w-48 text-xs text-red-700">{message}</span>}</span>;
}
