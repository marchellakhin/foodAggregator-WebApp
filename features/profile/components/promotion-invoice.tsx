"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Card from "@/components/ui/card";
import { ApiError, apiRequest } from "@/lib/api/client";

type InvoiceStatus = "pending" | "paid" | "expired" | "failed" | "cancelled";

type Invoice = {
  invoiceId: string;
  submissionId: string;
  provider: string;
  amount: number;
  currency: string;
  paymentUrl: string | null;
  paymentStatus: InvoiceStatus;
  issuedAt: string;
  dueAt: string;
  paidAt: string | null;
  expiredAt: string | null;
  refundStatus: string;
  attemptStatus: string;
  attemptNumber: number;
  canRetryPayment: boolean;
};

type PaymentAttempt = {
  paymentUrl: string | null;
  attemptNumber: number;
  attemptStatus: string;
};

async function fetchInvoice(id: string): Promise<Invoice> {
  return apiRequest<Invoice>(`/api/umkm/submissions/${id}/invoice`, {
    cache: "no-store",
  });
}

async function fetchInvoiceOrNull(id: string): Promise<Invoice | null> {
  try {
    return await fetchInvoice(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Status invoice gagal dimuat.";
}

function statusTitle(status: InvoiceStatus) {
  switch (status) {
    case "paid":
      return "Sudah Dibayar";
    case "expired":
      return "Invoice Kedaluwarsa";
    case "failed":
      return "Pembayaran Tidak Berhasil";
    case "cancelled":
      return "Pembayaran Dibatalkan";
    default:
      return "Menunggu Pembayaran";
  }
}

export default function PromotionInvoice({
  id,
  checkout = false,
  embedded = false,
}: {
  id: string;
  checkout?: boolean;
  embedded?: boolean;
}) {
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setInvoice(await fetchInvoiceOrNull(id));
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [id]);


  const createNewAttempt = useCallback(async () => {
    setRetrying(true);
    setError("");
    try {
      const attempt = await apiRequest<PaymentAttempt>(
        `/api/umkm/submissions/${id}/invoice`,
        { method: "POST" }
      );

      if (!attempt.paymentUrl) {
        throw new Error(
          "Link pembayaran baru belum tersedia. Periksa status invoice kembali."
        );
      }

      window.location.assign(attempt.paymentUrl);
    } catch (caught) {
      setError(errorMessage(caught));
      setRetrying(false);
      await load();
    }
  }, [id, load]);

  useEffect(() => {
    let active = true;
    fetchInvoiceOrNull(id)
      .then((data) => {
        if (active) setInvoice(data);
      })
      .catch((caught: unknown) => {
        if (active) setError(errorMessage(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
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

  const content = (
    <>
      {error && (
        <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
          {error}
          <button onClick={() => void load()} className="ml-3 font-bold underline">
            Coba lagi
          </button>
        </div>
      )}
      {loading ? (
        <Card className="p-6 text-sm text-bite-muted">Memuat invoice dan status pembayaran…</Card>
      ) : invoice ? (
        <Card>
          <p className="text-sm text-bite-muted">Status</p>
          <h2 className="mt-1 text-2xl font-bold">{statusTitle(invoice.paymentStatus)}</h2>
          <dl className="mt-5 grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-bite-muted">Nominal</dt>
              <dd className="font-bold">
                {invoice.currency} {invoice.amount.toLocaleString("id-ID")}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-bite-muted">Provider</dt>
              <dd>{invoice.provider}</dd>
            </div>
            <div>
              <dt className="text-xs text-bite-muted">Jatuh tempo</dt>
              <dd>{new Date(invoice.dueAt).toLocaleString("id-ID")}</dd>
            </div>
            {invoice.paymentStatus === "paid" && invoice.paidAt && (
              <div>
                <dt className="text-xs text-bite-muted">Dibayar</dt>
                <dd>{new Date(invoice.paidAt).toLocaleString("id-ID")}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-bite-muted">Invoice</dt>
              <dd className="break-all text-xs">{invoice.invoiceId}</dd>
            </div>
            <div>
              <dt className="text-xs text-bite-muted">Percobaan pembayaran</dt>
              <dd>Ke-{invoice.attemptNumber}</dd>
            </div>
          </dl>
          {invoice.paymentStatus === "pending" && invoice.paymentUrl && (
            <a
              href={invoice.paymentUrl}
              className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-bite-tomato px-5 text-sm font-bold text-white sm:w-52"
            >
              Lanjutkan Pembayaran
            </a>
          )}
          {invoice.paymentStatus === "pending" &&
            invoice.canRetryPayment &&
            ["expired", "failed", "cancelled"].includes(invoice.attemptStatus) && (
              <div className="mt-5 rounded-xl bg-bite-surface p-4 text-sm">
                <p>
                  Percobaan pembayaran sebelumnya {invoice.attemptStatus === "expired" ? "kedaluwarsa" : invoice.attemptStatus === "cancelled" ? "dibatalkan" : "gagal"}.
                  Invoice masih dapat dibayar sampai {new Date(invoice.dueAt).toLocaleString("id-ID")}.
                </p>
                <button
                  type="button"
                  onClick={() => void createNewAttempt()}
                  disabled={retrying}
                  className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-bite-tomato px-5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {retrying ? "Menyiapkan pembayaran…" : "Pilih metode pembayaran lagi"}
                </button>
              </div>
            )}
          {invoice.paymentStatus === "pending" && !invoice.paymentUrl &&
            !invoice.canRetryPayment && (
              <p className="mt-5 rounded-xl bg-bite-surface p-3 text-sm">
                {invoice.attemptStatus === "requires_reconciliation" || invoice.attemptStatus === "creating"
                  ? "Status percobaan pembayaran sedang diverifikasi. Jangan membuat pembayaran baru dulu."
                  : "Link pembayaran belum tersedia. Periksa status pembayaran kembali."}
              </p>
            )}
          {invoice.paymentStatus === "pending" && (
            <button
              onClick={() => void load()}
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-bite-border px-5 text-sm font-bold sm:mt-3 sm:w-52"
            >
              Periksa status lagi
            </button>
          )}
          {invoice.paymentStatus === "paid" && (
            <p className="mt-5 rounded-xl bg-green-50 p-3 text-sm text-green-800">
              Pembayaran berhasil dikonfirmasi
              {invoice.paidAt
                ? ` pada ${new Date(invoice.paidAt).toLocaleString("id-ID")}`
                : ""}
              . Tidak ada tindakan pembayaran yang diperlukan.
            </p>
          )}
        </Card>
      ) : (
        <Card className="p-6 text-sm">
          Invoice belum tersedia. Invoice diterbitkan Admin setelah pengajuan promosi disetujui.
        </Card>
      )}
    </>
  );

  if (embedded) {
    return <div className="space-y-4">{content}</div>;
  }

  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <Link href={`/umkm/submissions/${id}`} className="text-sm font-semibold text-bite-tomato">
        ← Detail pengajuan
      </Link>
      <div>
        <p className="text-sm font-semibold text-bite-tomato">Promosi UMKM · Pembayaran</p>
        <h1 className="mt-1 text-3xl font-extrabold">{checkout ? "Checkout" : "Invoice"}</h1>
        <p className="mt-2 text-sm text-bite-muted">Status final selalu diambil dari verifikasi backend.</p>
      </div>
      {content}
    </section>
  );
}
