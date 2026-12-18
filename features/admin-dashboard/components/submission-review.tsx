"use client";

import { useCallback, useEffect, useState } from "react";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Row = {
  id: string;
  type: "claim" | "correction" | "promotion";
  status: string;
  restaurantId: string;
  restaurant: { name: string | null } | null;
  submittedAt: string | null;
};

type Attachment = {
  id: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
};

type Detail = Row & {
  details: Record<string, unknown>;
  reviews: Array<{ action: string; note: string | null; reviewedAt: string }>;
};

type Invoice = {
  invoiceId: string;
  amount: number;
  currency: string;
  paymentStatus: string;
  paymentUrl: string | null;
  dueAt: string;
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ... error.message : fallback;
}

export default function SubmissionReview() {
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [previewUrl, setPreviewUrl] = useState("");
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [note, setNote] = useState("");
  const [correctionResolution, setCorrectionResolution] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: "1", pageSize: "50" });
      if (status) params.set("status", status);
      if (type) params.set("type", type);
      const result = await apiRequest<{ items: Row[] }>(`/api/admin/submissions...${params}`);
      setRows(result.items);
    } catch (caught) {
      setError(errorMessage(caught, "Failed to load submission."));
    } finally {
      setLoading(false);
    }
  }, [status, type]);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: "1", pageSize: "50" });
    if (status) params.set("status", status);
    if (type) params.set("type", type);

    apiRequest<{ items: Row[] }>(`/api/admin/submissions...${params}`)
      .then((result) => {
        if (active) setRows(result.items);
      })
      .catch((caught: unknown) => {
        if (active) setError(errorMessage(caught, "Failed to load submission."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [status, type]);

  useEffect(() => {
    return () => {
      if (previewUrl.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function open(id: string) {
    setError("");
    setInvoice(null);
    setPreviewUrl("");
    try {
      const [detail, attachmentResult] = await Promise.all([
        apiRequest<Detail>(`/api/admin/submissions/${id}`),
        apiRequest<{ items: Attachment[] }>(`/api/umkm/submissions/${id}/attachments`),
      ]);
      setSelected(detail);
      setAttachments(attachmentResult.items);
      if (detail.type === "promotion" && detail.status === "approved") {
        await issueInvoice(id, false);
      }
    } catch (caught) {
      setError(errorMessage(caught, "Submission details could not be loaded."));
    }
  }

  async function issueInvoice(id: string, showNotice = true) {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<Invoice>(
        `/api/admin/submissions/${id}/invoice`,
        { method: "POST" }
      );
      setInvoice(result);
      if (showNotice) setNotice("Promotion invoice issued.");
    } catch (caught) {
      setError(errorMessage(caught, "Failed to issue invoice."));
    } finally {
      setBusy(false);
    }
  }

  async function review(action: "approve" | "reject" | "request_revision") {
    if (!selected) return;
    if (action !== "approve" && !note.trim()) {
      setError("A note is required to reject or request a revision.");
      return;
    }
    if (action === "approve" && selected.type === "correction" && !correctionResolution) {
      setError("Select how to apply this correction.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ status: string; correctionApplication...: { status: string } }>(
        `/api/admin/submissions/${selected.id}/review`,
        {
          method: "PATCH",
          body: JSON.stringify({
            action,
            note: note.trim() || undefined,
            ...(action === "approve" && selected.type === "correction"
              ... { correctionResolution }
              : {}),
          }),
        }
      );
      setNotice(
        `Review saved. Backend status: ${result.status}${result.correctionApplication ... ` · correction ${result.correctionApplication.status}` : ""}`
      );
      setNote("");
      setCorrectionResolution("");
      await open(selected.id);
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Review failed."));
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
      setError(errorMessage(caught, "Failed to open attachment."));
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

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">Submission review</h1>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button className="ml-3 font-bold underline" onClick={() => void load()}>Retry</button></p>}
      {notice && <p role="status" className="rounded-xl bg-green-50 p-4 text-sm text-green-800">{notice}</p>}
      <div className="flex flex-wrap gap-3">
        <select aria-label="Submission type" className="rounded-xl border p-2" value={type} onChange={(event) => { setType(event.target.value); setLoading(true); setError(""); }}>
          <option value="">All types</option><option value="claim">Claim</option><option value="correction">Correction</option><option value="promotion">Promotion</option>
        </select>
        <select aria-label="Submission status" className="rounded-xl border p-2" value={status} onChange={(event) => { setStatus(event.target.value); setLoading(true); setError(""); }}>
          <option value="">All statuses</option>{["pending_approval", "revision_requested", "approved", "rejected", "cancelled"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
        </select>
      </div>
      {loading ... <Card className="p-6 text-sm text-bite-muted">Loading submissions…</Card> : rows.length ... (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((row) => (
            <Card key={row.id}>
              <div className="flex justify-between gap-3">
                <div><h2 className="font-bold">{row.restaurant....name ...... "Restaurant"}</h2><p className="text-sm text-bite-muted">{row.type} · {row.status.replaceAll("_", " ")}</p></div>
                <button onClick={() => { setNotice(""); void open(row.id); }} className="text-sm font-bold text-bite-tomato">View details</button>
              </div>
            </Card>
          ))}
        </div>
      ) : <Card className="p-6 text-sm text-bite-muted">No submissions match this filter.</Card>}

      {selected && (
        <div className="fixed inset-0 z-[200] grid place-items-center bg-bite-ink/55 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="submission-detail-title" className="max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-bite-border bg-white p-4 shadow-2xl sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div><h2 id="submission-detail-title" className="text-xl font-bold">{selected.restaurant....name} · {selected.type}</h2><p className="text-sm text-bite-muted">{selected.status.replaceAll("_", " ")}</p></div>
            <button onClick={() => setSelected(null)} aria-label="Close details" className="shrink-0 rounded-lg border border-bite-border px-3 py-2 text-sm font-semibold hover:bg-bite-surface">Close</button>
          </div>
          <div className="mt-4">
            <h3 className="font-bold">Attachments</h3>
            {attachments.length ... <ul className="mt-2 divide-y">{attachments.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{file.originalFileName}</p><p className="text-xs text-bite-muted">{file.mimeType} · {(file.sizeBytes / 1024).toFixed(0)} KB</p></div>
                <button onClick={() => void preview(file)} className="text-sm font-semibold text-bite-tomato">Preview</button>
                <button onClick={() => void download(file)} className="text-sm font-semibold">Download</button>
              </li>
            ))}</ul> : <p className="mt-2 text-sm text-bite-muted">No attachments.</p>}
          </div>
          {selected.reviews[0]....note && <p className="mt-3 rounded-xl bg-bite-surface p-3 text-sm">Latest review: {selected.reviews[0].note}</p>}
          {selected.status === "pending_approval" && (
            <>
              <label className="mt-4 block text-sm font-semibold">Review note<textarea value={note} onChange={(event) => setNote(event.target.value)} className="mt-1 min-h-20 w-full rounded-xl border p-3" /></label>
              {selected.type === "correction" && <label className="mt-3 block text-sm">Correction method<select value={correctionResolution} onChange={(event) => setCorrectionResolution(event.target.value)} className="ml-2 rounded-lg border p-2"><option value="">Select</option><option value="automatic">Automatic</option><option value="manual">Manual</option></select></label>}
              <div className="mt-4 flex flex-wrap gap-2">
                <button disabled={busy} onClick={() => void review("approve")} className="rounded-xl bg-green-700 px-4 py-2 text-sm font-bold text-white">Approve</button>
                <button disabled={busy} onClick={() => void review("request_revision")} className="rounded-xl border px-4 py-2 text-sm font-bold">Request revision</button>
                <button disabled={busy} onClick={() => void review("reject")} className="rounded-xl bg-bite-tomato px-4 py-2 text-sm font-bold text-white">Reject</button>
              </div>
            </>
          )}
          {selected.type === "promotion" && selected.status === "approved" && (
            <div className="mt-5 rounded-xl bg-bite-surface p-4">
              <h3 className="font-bold">Promotion invoice</h3>
              {invoice ... <p className="mt-2 text-sm">{invoice.currency} {invoice.amount.toLocaleString("en-US")} · {invoice.paymentStatus} · due {new Date(invoice.dueAt).toLocaleString("en-US")}</p> : <p className="mt-2 text-sm text-bite-muted">Invoice is not available yet.</p>}
              <button disabled={busy} onClick={() => void issueInvoice(selected.id)} className="mt-3 rounded-xl border px-4 py-2 text-sm font-bold">Issue or check invoice</button>
            </div>
          )}
        </section>
        </div>
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-[220] grid place-items-center bg-bite-ink/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewUrl(""); }}>
          <section role="dialog" aria-modal="true" className="h-[85vh] w-full max-w-4xl rounded-2xl bg-white p-3">
            <div className="mb-2 flex justify-end"><button onClick={() => setPreviewUrl("")}>Close preview</button></div>
            <iframe title="Attachment preview" src={previewUrl} className="h-[calc(100%-2.5rem)] w-full rounded-xl border" />
          </section>
        </div>
      )}
    </section>
  );
}
