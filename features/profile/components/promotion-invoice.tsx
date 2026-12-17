"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Invoice = { invoiceId: string; submissionId: string; provider: string; amount: number; currency: string; paymentUrl: string | null; paymentStatus: "pending" | "paid" | "expired" | "failed" | "cancelled"; issuedAt: string; dueAt: string; paidAt: string | null; expiredAt: string | null; refundStatus: string };

async function fetchInvoice(id: string): Promise<Invoice> {
  return apiRequest<Invoice>(`/api/umkm/submissions/${id}/invoice`);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Status invoice gagal dimuat.";
}

export default function PromotionInvoice({ id, checkout = false }: { id: string; checkout?: boolean }) {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try { setInvoice(await fetchInvoice(id)); }
    catch (caught) { setError(errorMessage(caught)); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => {
    let active = true;
    fetchInvoice(id)
      .then((data) => { if (active) setInvoice(data); })
      .catch((caught: unknown) => { if (active) setError(errorMessage(caught)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    const onPageShow = () => void load();
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);
  const title = invoice?.paymentStatus === "paid" ? "Pembayaran terverifikasi" : invoice?.paymentStatus === "expired" ? "Invoice kedaluwarsa" : invoice?.paymentStatus === "failed" || invoice?.paymentStatus === "cancelled" ? "Pembayaran tidak berhasil" : "Menunggu pembayaran";
  return <section className="mx-auto max-w-3xl space-y-5"><Link href={`/umkm/submissions/${id}`} className="text-sm font-semibold text-bite-tomato">← Detail pengajuan</Link><div><p className="text-sm font-semibold text-bite-tomato">Promosi UMKM · Pembayaran</p><h1 className="mt-1 text-3xl font-extrabold">{checkout ? "Checkout" : "Invoice"}</h1><p className="mt-2 text-sm text-bite-muted">Status final selalu diambil dari verifikasi backend.</p></div>{error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-3 font-bold underline">Coba lagi</button></div>}{loading ? <Card className="p-6 text-sm text-bite-muted">Memuat invoice dan status pembayaran…</Card> : invoice ? <Card><p className="text-sm text-bite-muted">Status</p><h2 className="mt-1 text-2xl font-bold">{title}</h2><p className="mt-1 text-sm">{invoice.paymentStatus.replaceAll("_", " ")}</p><dl className="mt-5 grid gap-3 sm:grid-cols-2"><div><dt className="text-xs text-bite-muted">Nominal</dt><dd className="font-bold">{invoice.currency} {invoice.amount.toLocaleString("id-ID")}</dd></div><div><dt className="text-xs text-bite-muted">Provider</dt><dd>{invoice.provider}</dd></div><div><dt className="text-xs text-bite-muted">Jatuh tempo</dt><dd>{new Date(invoice.dueAt).toLocaleString("id-ID")}</dd></div><div><dt className="text-xs text-bite-muted">Invoice</dt><dd className="break-all text-xs">{invoice.invoiceId}</dd></div></dl>{invoice.paymentStatus === "pending" && invoice.paymentUrl && <a href={invoice.paymentUrl} className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-bite-tomato px-5 text-sm font-bold text-white">Lanjutkan pembayaran</a>}{invoice.paymentStatus === "pending" && !invoice.paymentUrl && <p className="mt-5 rounded-xl bg-bite-surface p-3 text-sm">Link pembayaran tidak tersedia. Muat ulang status atau hubungi Admin.</p>}{invoice.paymentStatus === "pending" && <button onClick={() => void load()} className="ml-3 mt-6 min-h-11 rounded-xl border px-4 text-sm font-semibold">Periksa status lagi</button>}{invoice.paymentStatus === "paid" && <p className="mt-5 rounded-xl bg-green-50 p-3 text-sm text-green-800">Pembayaran berhasil dikonfirmasi backend pada {invoice.paidAt ? new Date(invoice.paidAt).toLocaleString("id-ID") : "waktu yang belum tersedia"}. Status promosi dapat dilihat pada detail pengajuan.</p>}</Card> : <Card className="p-6 text-sm">Invoice belum tersedia. Invoice diterbitkan Admin setelah pengajuan promosi disetujui.</Card>}</section>;
}
