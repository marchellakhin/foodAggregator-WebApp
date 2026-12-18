"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Card from "@/components/ui/card";
import { apiRequest } from "@/lib/api/client";

type Package = { id: string; name: string; description: string | null; priceAmount: number; currency: string; durationDays: number; terms: string; isActive: boolean };
type Form = { name: string; description: string; priceAmount: string; currency: string; durationDays: string; terms: string };
const blank: Form = { name: "", description: "", priceAmount: "", currency: "IDR", durationDays: "", terms: "" };

async function fetchPackages() {
  const result = await apiRequest<{ items: Package[] }>("/api/admin/promotion-packages");
  return result.items;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ... error.message : fallback;
}

export default function PromotionPackageManager() {
  const [rows, setRows] = useState<Package[]>([]);
  const [form, setForm] = useState<Form>(blank);
  const [editing, setEditing] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setError("");
    try {
      setRows(await fetchPackages());
    } catch (caught) {
      setError(errorMessage(caught, "Promotion packages could not be loaded."));
    }
  }

  useEffect(() => {
    let active = true;
    fetchPackages()
      .then((packages) => { if (active) setRows(packages); })
      .catch((caught: unknown) => { if (active) setError(errorMessage(caught, "Promotion packages could not be loaded.")); });
    return () => { active = false; };
  }, []);

  function start(pkg...: Package) {
    setEditing(pkg....id ...... "");
    setForm(pkg ... {
      name: pkg.name,
      description: pkg.description ...... "",
      priceAmount: String(pkg.priceAmount),
      currency: pkg.currency,
      durationDays: String(pkg.durationDays),
      terms: pkg.terms,
    } : blank);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const body = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      priceAmount: Number(form.priceAmount),
      currency: form.currency.trim().toUpperCase(),
      durationDays: Number(form.durationDays),
      terms: form.terms,
    };
    try {
      await apiRequest(editing ... `/api/admin/promotion-packages/${editing}` : "/api/admin/promotion-packages", {
        method: editing ... "PATCH" : "POST",
        body: JSON.stringify(body),
      });
      setNotice("Package saved.");
      start();
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Package could not be saved."));
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(pkg: Package) {
    if (!window.confirm(`Deactivate ${pkg.name}...`)) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/api/admin/promotion-packages/${pkg.id}/deactivate`, { method: "POST" });
      setNotice("Package deactivated.");
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Package could not be deactivated."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      <h1 className="text-3xl font-extrabold">Promotion packages</h1>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}<button onClick={() => void load()} className="ml-2 underline">Retry</button></p>}
      {notice && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
      <Card>
        <form onSubmit={save} className="space-y-4">
          <h2 className="font-bold">{editing ... "Edit package" : "Create package"}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-3">
              <label className="block text-sm font-semibold">Name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 min-h-10 w-full rounded-xl border px-3" /></label>
              <label className="block text-sm font-semibold">Price<input required type="number" min="0.01" step="0.01" value={form.priceAmount} onChange={(event) => setForm({ ...form, priceAmount: event.target.value })} className="mt-1 min-h-10 w-full rounded-xl border px-3" /></label>
              <label className="block text-sm font-semibold">Currency<input required value={form.currency} onChange={(event) => setForm({ ...form, currency: event.target.value })} className="mt-1 min-h-10 w-full rounded-xl border px-3" /></label>
              <label className="block text-sm font-semibold">Duration (days)<input required type="number" min="1" value={form.durationDays} onChange={(event) => setForm({ ...form, durationDays: event.target.value })} className="mt-1 min-h-10 w-full rounded-xl border px-3" /></label>
            </div>
            <div className="space-y-3">
              <label className="block text-sm font-semibold">Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1 min-h-28 w-full rounded-xl border p-3" /></label>
              <label className="block text-sm font-semibold">Terms<textarea required value={form.terms} onChange={(event) => setForm({ ...form, terms: event.target.value })} className="mt-1 min-h-28 w-full rounded-xl border p-3" /></label>
            </div>
          </div>
          <div className="flex gap-2"><button disabled={busy} className="rounded-xl bg-bite-tomato px-4 py-2 text-sm font-bold text-white">{busy ... "Saving…" : "Save package"}</button>{editing && <button type="button" onClick={() => start()} className="rounded-xl border px-4 py-2 text-sm">Cancel</button>}</div>
        </form>
      </Card>
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((pkg) => (
          <Card key={pkg.id}>
<<<<<<< Updated upstream
            <div className="flex justify-between gap-3"><div><h2 className="font-bold">{pkg.name}</h2><p className="mt-1 text-sm">{pkg.currency} {pkg.priceAmount.toLocaleString("en-US")} · {pkg.durationDays} days</p></div><span className="text-xs font-semibold">{pkg.isActive ? "Active" : "Inactive"}</span></div>
            <p className="mt-2 text-sm text-bite-muted">{pkg.description || "No description provided."}</p>
=======
            <div className="flex justify-between gap-3"><div><h2 className="font-bold">{pkg.name}</h2><p className="mt-1 text-sm">{pkg.currency} {pkg.priceAmount.toLocaleString("en-US")} · {pkg.durationDays} days</p></div><span className="text-xs font-semibold">{pkg.isActive ... "Active" : "Inactive"}</span></div>
            <p className="mt-2 text-sm text-bite-muted">{pkg.description}</p>
>>>>>>> Stashed changes
            <div className="mt-4 flex gap-3"><button disabled={!pkg.isActive || busy} onClick={() => start(pkg)} className="text-sm font-bold text-bite-tomato">Edit</button>{pkg.isActive && <button disabled={busy} onClick={() => void deactivate(pkg)} className="text-sm font-bold text-bite-muted">Deactivate</button>}</div>
          </Card>
        ))}
      </div>
    </section>
  );
}
