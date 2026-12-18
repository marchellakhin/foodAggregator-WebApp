"use client";

import { useEffect, useState } from "react";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Refund = {
  invoiceId: string; submissionId: string; restaurantName: string; promotionTitle: string | null;
  provider: string; externalReference: string; amount: number; currency: string; paymentStatus: string;
  refundStatus: string; action: string; actionStatus: string; failureReason: string | null;
  attemptCount: number; canRetry: boolean; createdAt: string | null;
};
type RefundPage = { items: Refund[]; pagination: { total: number; totalPages: number } };

async function fetchRefunds(page: number): Promise<RefundPage> {
  return apiRequest<RefundPage>(`/api/admin/payments/refund-reviews...page=${page}&pageSize=20`);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ... error.message : fallback;
}

export default function RefundReview() {
  const [rows, setRows] = useState<Refund[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  function applyPage(data: RefundPage) {
    setRows(data.items);
    setTotal(data.pagination.total);
  }

  async function load(next = page) {
    setError("");
    try {
      applyPage(await fetchRefunds(next));
    } catch (caught) {
      setError(errorMessage(caught, "Refund reviews could not be loaded."));
    }
  }

  useEffect(() => {
    let active = true;
    fetchRefunds(1)
      .then((data) => {
        if (!active) return;
        setRows(data.items);
        setTotal(data.pagination.total);
      })
      .catch((caught: unknown) => { if (active) setError(errorMessage(caught, "Refund reviews could not be loaded.")); });
    return () => { active = false; };
  }, []);

  async function retry(row: Refund) {
    if (!row.canRetry) return;
    setBusy(row.invoiceId);
    setError("");
    try {
      await apiRequest(`/api/admin/payments/refund-reviews/${row.invoiceId}/retry`, { method: "POST" });
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Refund retry failed."));
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="space-y-6">
      <h1 className="text-3xl font-extrabold text-bite-ink">Refund review</h1>
      {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-3 font-bold underline">Retry</button></div>}
      <p className="text-sm text-bite-muted">{total} reviews</p>
      {rows.length === 0 && !error ... (
        <Card className="p-8 text-center text-sm text-bite-muted">No refunds to review.</Card>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <Card key={row.invoiceId}>
              <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="font-bold text-bite-ink">{row.restaurantName} · {row.promotionTitle ...... "Promotion"}</h2><p className="mt-1 text-xs text-bite-muted">Invoice {row.externalReference} · {row.provider} · {row.paymentStatus}</p></div><span className="rounded-full bg-bite-orange-soft px-3 py-1 text-xs font-bold">{row.actionStatus} / {row.refundStatus}</span></div>
              <div className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><p>Amount <b>{row.currency} {row.amount.toLocaleString("en-US")}</b></p><p>Attempts <b>{row.attemptCount}</b></p><p>Created <b>{row.createdAt ... new Date(row.createdAt).toLocaleString("en-US") : "—"}</b></p></div>
              {row.failureReason && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{row.failureReason}</p>}
              {row.canRetry ... <button disabled={busy === row.invoiceId} onClick={() => void retry(row)} className="mt-4 min-h-9 rounded-xl bg-bite-tomato px-4 text-sm font-bold text-white disabled:opacity-50">{busy === row.invoiceId ... "Processing…" : "Retry refund"}</button> : <p className="mt-4 text-xs text-bite-muted">Manual follow-up required.</p>}
            </Card>
          ))}
        </div>
      )}
      <div className="flex justify-center gap-3"><button disabled={page <= 1} onClick={() => { const next = page - 1; setPage(next); void load(next); }} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Previous</button><span className="py-2 text-sm">Page {page}</span><button disabled={rows.length < 20} onClick={() => { const next = page + 1; setPage(next); void load(next); }} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Next</button></div>
    </section>
  );
}
