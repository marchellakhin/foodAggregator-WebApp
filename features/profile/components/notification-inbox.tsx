"use client";

import { useEffect, useState } from "react";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Notice = { id: string; title: string; body: string; isRead: boolean; createdAt: string };
type NotificationPage = { items: Notice[]; unreadCount: number };

async function fetchNotifications(page: number): Promise<NotificationPage> {
  return apiRequest<NotificationPage>(`/api/notifications?page=${page}&pageSize=20`);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function NotificationInbox() {
  const [items, setItems] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  function applyPage(data: NotificationPage) {
    setItems(data.items);
    setUnread(data.unreadCount);
  }

  async function load(next = page) {
    setLoading(true);
    setError("");
    try {
      applyPage(await fetchNotifications(next));
    } catch (caught) {
      setError(errorMessage(caught, "Notifications could not be loaded."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    fetchNotifications(1)
      .then((data) => {
        if (!active) return;
        setItems(data.items);
        setUnread(data.unreadCount);
      })
      .catch((caught: unknown) => { if (active) setError(errorMessage(caught, "Notifications could not be loaded.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function mark(id: string) {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: "PATCH" });
      setItems((current) => current.map((item) => item.id === id ? { ...item, isRead: true } : item));
      setUnread((count) => Math.max(0, count - 1));
    } catch (caught) {
      setError(errorMessage(caught, "Notification status could not be updated."));
    }
  }

  return (
    <section className="mx-auto max-w-4xl space-y-6">
      <div><h1 className="text-3xl font-extrabold text-bite-ink">Notifications</h1><p className="mt-2 text-sm text-bite-muted">{unread} unread</p></div>
      {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-3 font-bold underline">Retry</button></div>}
      {loading ? <Card className="p-5 text-sm text-bite-muted">Loading notifications…</Card> : items.length === 0 ? <Card className="p-8 text-center text-sm text-bite-muted">No notifications yet.</Card> : (
        <Card className="divide-y divide-bite-border p-0">
          {items.map((item) => (
            <article key={item.id} className="flex gap-4 p-4">
              <span className={`mt-1 size-2 shrink-0 rounded-full ${item.isRead ? "bg-bite-border" : "bg-bite-tomato"}`} />
              <div className="min-w-0 flex-1"><h2 className="font-bold text-bite-ink">{item.title}</h2><p className="mt-1 text-sm leading-6 text-bite-muted">{item.body}</p><p className="mt-2 text-xs text-bite-muted">{new Date(item.createdAt).toLocaleString("en-US")}</p></div>
              {!item.isRead && <button onClick={() => void mark(item.id)} className="shrink-0 text-xs font-semibold text-bite-tomato">Mark as read</button>}
            </article>
          ))}
        </Card>
      )}
      <div className="flex justify-center gap-3"><button disabled={page <= 1 || loading} onClick={() => { const next = page - 1; setPage(next); void load(next); }} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Previous</button><span className="py-2 text-sm">Page {page}</span><button disabled={items.length < 20 || loading} onClick={() => { const next = page + 1; setPage(next); void load(next); }} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Next</button></div>
    </section>
  );
}
