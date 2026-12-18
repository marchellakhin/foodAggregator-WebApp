"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Submission = {
  id: string;
  type: "claim" | "correction" | "promotion";
  status: string;
  restaurantId: string;
  restaurant: { name: string | null; address: string | null } | null;
  submittedAt: string | null;
  updatedAt: string;
};
type SubmissionPage = { items: Submission[]; pagination: { totalPages: number } };

async function fetchSubmissions(page: number): Promise<SubmissionPage> {
  return apiRequest<SubmissionPage>(`/api/umkm/submissions?page=${page}&pageSize=20`, {
    cache: "no-store",
  });
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unable to load submissions.";
}

export default function SubmissionList() {
  const [rows, setRows] = useState<Submission[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  function applyPage(data: SubmissionPage) {
    setRows(data.items);
    setTotalPages(data.pagination.totalPages);
  }

  const load = useCallback(async (next: number, showLoading = true) => {
    if (showLoading) setLoading(true);
    setError("");
    try {
      applyPage(await fetchSubmissions(next));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchSubmissions(1)
      .then((data) => {
        if (!active) return;
        setRows(data.items);
        setTotalPages(data.pagination.totalPages);
      })
      .catch((caught: unknown) => { if (active) setError(errorMessage(caught)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load(page, false);
    };
    const onPageShow = () => void load(page, false);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, page]);

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div><h1 className="text-3xl font-extrabold">Submissions</h1><div className="mt-4 flex flex-wrap gap-2"><Link href="/umkm/onboarding" className="inline-flex min-h-9 items-center rounded-xl bg-bite-tomato px-4 text-sm font-bold text-white">Claim or correct a restaurant</Link><Link href="/umkm/packages" className="inline-flex min-h-9 items-center rounded-xl border px-4 text-sm font-bold">Apply for promotion</Link></div></div>
      {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load(page)} className="ml-3 font-bold underline">Retry</button></div>}
      {loading ? <Card className="p-5 text-sm text-bite-muted">Loading submissions…</Card> : rows.length === 0 ? <Card className="p-8 text-center text-sm text-bite-muted">No submissions yet.</Card> : (
        <Card className="divide-y divide-bite-border p-0">
          {rows.map((row) => (
            <article key={row.id} className="space-y-2.5 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 flex-1 break-words font-bold leading-6 text-bite-ink">{row.restaurant?.name ?? "Restaurant"}<span className="font-medium text-bite-muted"> · {row.type}</span></h2>
                <span className="shrink-0 rounded-full bg-bite-surface px-3 py-1.5 text-center text-[11px] font-bold leading-4 text-bite-ink">{row.status.replaceAll("_", " ")}</span>
              </div>
              <p className="break-words text-sm text-bite-muted">{row.restaurant?.address ?? "Address unavailable"}</p>
              <p className="text-xs text-bite-muted">Submitted {row.submittedAt ? new Date(row.submittedAt).toLocaleString("en-US") : "Date unavailable"}</p>
              <div className="flex justify-end pt-1"><Link href={`/umkm/submissions/${row.id}`} className="inline-flex min-h-9 items-center rounded-lg px-3 text-sm font-semibold text-bite-tomato hover:bg-bite-orange-soft">Details</Link></div>
            </article>
          ))}
        </Card>
      )}
      <div className="flex justify-center gap-3"><button disabled={page <= 1 || loading} onClick={() => { const next = page - 1; setPage(next); void load(next); }} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Previous</button><span className="py-2 text-sm">{page} / {totalPages}</span><button disabled={page >= totalPages || loading} onClick={() => { const next = page + 1; setPage(next); void load(next); }} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Next</button></div>
    </section>
  );
}
