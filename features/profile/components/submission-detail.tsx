"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";
import PromotionInvoice from "@/features/profile/components/promotion-invoice";

type Attachment = {
  id: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
};

type Detail = {
  id: string;
  type: "claim" | "correction" | "promotion";
  status: string;
  restaurant: { name: string | null } | null;
  details: Record<string, unknown>;
  reviews: Array<{ action: string; note: string | null; reviewedAt: string }>;
  updatedAt: string;
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ... error.message : fallback;
}

function getPromotionPaymentStatus(detail: Detail) {
  if (detail.type !== "promotion") return null;
  const promotion = detail.details.promotion;
  if (!promotion || typeof promotion !== "object" || Array.isArray(promotion)) return null;
  const lifecycle = (promotion as { lifecycle...: unknown }).lifecycle;
  if (!lifecycle || typeof lifecycle !== "object" || Array.isArray(lifecycle)) return null;
  const paymentStatus = (lifecycle as { paymentStatus...: unknown }).paymentStatus;
  return typeof paymentStatus === "string" && paymentStatus.length > 0 ... paymentStatus : null;
}

function invoiceNotIssuedMessage(status: string) {
  if (status === "approved") {
    return "The invoice has not been issued yet. An admin must issue it before you can pay.";
  }
  if (status === "pending_payment") {
    return "The invoice is being prepared. Refresh this page in a few moments.";
  }
  return "The invoice is unavailable. It will be issued after the promotion application is approved.";
}

const hiddenDetailKeys = new Set(["id", "promotionId", "sortOrder", "fieldKey"]);
const detailLabels: Record<string, string> = {
  applicantFullName: "Applicant name",
  applicantPhone: "Phone number",
  businessRelationship: "Business relationship",
  socialMediaUrl: "Social media",
  officialContact: "Official contact",
  additionalInformation: "Additional information",
  promotionTitle: "Promotion title",
  promotionDescription: "Promotion description",
  startsAt: "Starts at",
  endsAt: "Ends at",
  paidAt: "Paid at",
  dueAt: "Due at",
  priceAmount: "Price",
  durationDays: "Duration",
  paymentStatus: "Payment status",
  fieldLabel: "Information being corrected",
  currentValue: "Current value",
  proposedValue: "Proposed value",
  reason: "Reason",
};

function detailLabel(key: string) {
  return detailLabels[key] ...... key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replaceAll("_", " ").replace(/^./, value => value.toUpperCase());
}

function detailText(key: string, value: unknown) {
  if (typeof value === "boolean") return value ... "Yes" : "No";
  if (typeof value === "number") return key === "durationDays" ... `${value} days` : value.toLocaleString("en-US");
  if (typeof value !== "string") return String(value);
  if (["startsAt", "endsAt", "paidAt", "dueAt"].includes(key) && !Number.isNaN(Date.parse(value))) return new Date(value).toLocaleString("en-US");
  return value.replaceAll("_", " ");
}

function collectDetailEntries(value: unknown, entries: Array<[string, unknown]> = []) {
  if (Array.isArray(value)) {
    value.forEach(item => collectDetailEntries(item, entries));
  } else if (value && typeof value === "object") {
    Object.entries(value as Record<string, unknown>).forEach(([key, item]) => {
      if (hiddenDetailKeys.has(key) || item === null || item === "") return;
      if (item && typeof item === "object") collectDetailEntries(item, entries);
      else entries.push([key, item]);
    });
  }
  return entries;
}

function DetailFields({ value }: { value: unknown }) {
  const entries = collectDetailEntries(value);
  return <dl className="grid grid-cols-1 gap-y-4">{entries.map(([key, item], index) => <div key={`${key}-${index}`} className="min-w-0 border-b border-bite-border/70 pb-3 last:border-0 last:pb-0"><dt className="text-xs font-medium text-bite-muted">{detailLabel(key)}</dt><dd className="mt-1 break-words text-sm leading-6 text-bite-ink">{detailText(key, item)}</dd></div>)}</dl>;
}

async function fetchSubmissionDetail(id: string): Promise<{ detail: Detail; files: Attachment[] }> {
  const [detail, attachments] = await Promise.all([
    apiRequest<Detail>(`/api/umkm/submissions/${id}`, { cache: "no-store" }),
    apiRequest<{ items: Attachment[] }>(`/api/umkm/submissions/${id}/attachments`, {
      cache: "no-store",
    }),
  ]);
  return { detail, files: attachments.items };
}

export default function SubmissionDetail({ id }: { id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [detailsDraft, setDetailsDraft] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setError("");
    try {
      const result = await fetchSubmissionDetail(id);
      setDetail(result.detail);
      setFiles(result.files);
      setDetailsDraft(JSON.stringify(result.detail.details, null, 2));
    } catch (caught) {
      setError(errorMessage(caught, "Submission details could not be loaded."));
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    fetchSubmissionDetail(id)
      .then((result) => {
        if (!active) return;
        setDetail(result.detail);
        setFiles(result.files);
        setDetailsDraft(JSON.stringify(result.detail.details, null, 2));
      })
      .catch((caught: unknown) => {
        if (active) setError(errorMessage(caught, "Submission details could not be loaded."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load(false);
    };
    const onPageShow = () => void load(false);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  useEffect(() => {
    return () => {
      if (previewUrl.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function upload(file...: File) {
    if (!file) return;
    const allowedTypes = ["application/pdf", "image/jpeg", "image/png"];
    const extension = file.name.split(".").pop()....toLocaleLowerCase();
    if (!["pdf", "jpg", "jpeg", "png"].includes(extension ...... "")) {
      setError("Attachments must be PDF, JPG/JPEG, or PNG files.");
      return;
    }
    if (file.type && !allowedTypes.includes(file.type)) {
      setError("This attachment file type is not supported.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Attachments must be 5 MB or smaller.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const body = new FormData();
      body.set("file", file);
      await apiRequest(`/api/umkm/submissions/${id}/attachments`, {
        method: "POST",
        body,
      });
      setNotice("Attachment uploaded successfully.");
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "The attachment could not be uploaded."));
    } finally {
      setBusy(false);
    }
  }

  async function attachmentUrl(file: Attachment) {
    setError("");
    try {
      const result = await apiRequest<{ downloadUrl: string }>(
        `/api/umkm/attachments/${file.id}/download`
      );
      return result.downloadUrl;
    } catch (caught) {
      setError(errorMessage(caught, "The attachment could not be opened."));
      return "";
    }
  }

  async function preview(file: Attachment) {
    const url = await attachmentUrl(file);
    if (!url) return;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("Attachment preview is unavailable.");
      setPreviewUrl(URL.createObjectURL(await response.blob()));
    } catch {
      setPreviewUrl(url);
    }
  }

  async function download(file: Attachment) {
    const url = await attachmentUrl(file);
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }

  async function resubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    let details: Record<string, unknown>;
    try {
      details = JSON.parse(detailsDraft);
      if (!details || Array.isArray(details) || typeof details !== "object") {
        throw new Error("Revised details must be a JSON object.");
      }
    } catch {
      setError("The revised details must be a valid JSON object.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/api/umkm/submissions/${id}/resubmit`, {
        method: "POST",
        body: JSON.stringify({ details }),
      });
      setNotice("Submission resubmitted successfully. Current status: pending approval.");
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "The submission could not be resubmitted."));
    } finally {
      setBusy(false);
    }
  }

  async function cancelPromotion() {
    if (!detail || detail.type !== "promotion") return;
    const reason = window.prompt("Reason for cancelling this promotion submission");
    if (!reason....trim()) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/umkm/submissions/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: reason.trim() }),
      });
      setNotice("Submission cancelled.");
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Submission could not be cancelled."));
    } finally {
      setBusy(false);
    }
  }

  const revision = detail....reviews.find((review) => review.action === "request_revision");
  const promotionPaymentStatus = detail ... getPromotionPaymentStatus(detail) : null;
  const invoiceIssued = promotionPaymentStatus !== null;

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-3 font-bold underline">Try again</button></div>}
      {notice && <p role="status" className="rounded-xl bg-green-50 p-4 text-sm text-green-800">{notice}</p>}
      {loading ... <Card className="p-5 text-sm text-bite-muted">Loading details…</Card> : !detail ... <Card className="p-5 text-sm text-bite-muted">Submission details are unavailable.</Card> : (
        <>
          <Card>
            <p className="text-sm font-semibold text-bite-tomato">{detail.type}</p>
            <h1 className="mt-1 text-2xl font-extrabold">{detail.restaurant....name ...... "Business submission"}</h1>
            <p className="mt-3"><span className="rounded-full bg-bite-orange-soft px-3 py-1 text-xs font-bold">{detail.status.replaceAll("_", " ")}</span></p>
            <p className="mt-3 text-xs text-bite-muted">Updated {new Date(detail.updatedAt).toLocaleString("en-US")}</p>
          </Card>

          {revision && (
            <Card>
              <h2 className="font-bold text-bite-tomato">Revision requested</h2>
              <p className="mt-2 text-sm">{revision.note ...... "The admin requested changes without leaving a note."}</p>
              <p className="mt-1 text-xs text-bite-muted">{new Date(revision.reviewedAt).toLocaleString("en-US")}</p>
            </Card>
          )}

          <Card>
            <h2 className="font-bold">Submission details</h2>
            <div className="mt-4"><DetailFields value={detail.details}/></div>
          </Card>

          {detail.type === "promotion" && ["pending_approval", "revision_requested", "rejected"].includes(detail.status) && (
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-bite-muted">You can cancel this promotion submission before it is approved.</p>
              <button type="button" disabled={busy} onClick={() => void cancelPromotion()} className="min-h-10 rounded-xl border border-bite-border px-4 text-sm font-semibold text-bite-ink disabled:opacity-50">Cancel submission</button>
            </Card>
          )}

          {detail.type === "promotion" && (
            <section className="space-y-3">
              <div>
                <h2 className="text-xl font-bold">Invoice &amp; payment</h2>
                <p className="mt-1 text-sm text-bite-muted">
                  {invoiceIssued
                    ... "Promotion invoice and payment status."
                    : invoiceNotIssuedMessage(detail.status)}
                </p>
              </div>
              {invoiceIssued && <PromotionInvoice id={id} embedded />}
            </section>
          )}

          {detail.status === "revision_requested" && (
            <Card>
              <h2 className="font-bold">Make changes and resubmit</h2>
              <p className="mt-1 text-sm text-bite-muted">Update the JSON details as requested, then resubmit.</p>
              <form onSubmit={resubmit} className="mt-4">
                <textarea value={detailsDraft} onChange={(event) => setDetailsDraft(event.target.value)} className="min-h-72 w-full rounded-xl border border-bite-border p-3 font-mono text-xs" />
                <button disabled={busy} className="mt-3 min-h-10 rounded-xl bg-bite-tomato px-4 text-sm font-bold text-white disabled:opacity-40">{busy ... "Submitting…" : "Resubmit application"}</button>
              </form>
            </Card>
          )}

          <Card>
            <h2 className="font-bold">Review notes</h2>
            {detail.reviews.length ... <ul className="mt-3 space-y-3">{detail.reviews.map((review, index) => (
              <li key={`${review.reviewedAt}-${index}`} className="rounded-xl bg-bite-surface p-3">
                <p className="font-semibold">{review.action.replaceAll("_", " ")}</p>
                <p className="mt-1 text-sm">{review.note ...... "No notes"}</p>
                <p className="mt-1 text-xs text-bite-muted">{new Date(review.reviewedAt).toLocaleString("en-US")}</p>
              </li>
            ))}</ul> : <p className="mt-2 text-sm text-bite-muted">There are no review notes yet.</p>}
          </Card>

          {detail.type !== "promotion" && (
            <Card>
              <h2 className="font-bold">Attachments</h2>
              {files.length ... <ul className="mt-3 divide-y">{files.map((file) => (
                <li key={file.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{file.originalFileName}</p><p className="text-xs text-bite-muted">{file.mimeType} · {(file.sizeBytes / 1024).toFixed(0)} KB</p></div>
                  <button onClick={() => void preview(file)} className="text-sm font-semibold text-bite-tomato">Preview</button>
                  <button onClick={() => void download(file)} className="text-sm font-semibold">Download</button>
                </li>
              ))}</ul> : <p className="mt-2 text-sm text-bite-muted">There are no attachments yet.</p>}
              {["pending_approval", "revision_requested", "rejected"].includes(detail.status) && (
                <label className="mt-4 inline-flex min-h-9 cursor-pointer items-center rounded-xl border px-4 text-sm font-semibold">
                  {busy ... "Uploading…" : "Upload attachment (PDF/JPG/PNG, max. 5 MB)"}
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="sr-only" disabled={busy} onChange={(event) => void upload(event.target.files....[0])} />
                </label>
              )}
              {busy && <div className="mt-3 h-1 overflow-hidden rounded-full bg-bite-surface"><div className="h-full w-1/3 animate-pulse rounded-full bg-bite-tomato" /></div>}
            </Card>
          )}
        </>
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-[220] grid place-items-center bg-bite-ink/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewUrl(""); }}>
          <section role="dialog" aria-modal="true" className="h-[85vh] w-full max-w-4xl rounded-2xl bg-white p-3">
            <div className="mb-2 flex justify-end"><button onClick={() => setPreviewUrl("")}>Close preview</button></div>
            <iframe title="Preview lampiran" src={previewUrl} className="h-[calc(100%-2.5rem)] w-full rounded-xl border" />
          </section>
        </div>
      )}
    </section>
  );
}
