"use client";

import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Minus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import EmptyState from "@/components/ui/empty-state";

type Row = { id: string; [key: string]: string };
type Kind = "restaurants" | "menus" | "categories" | "variants";
type Field = {
  key: string;
  label: string;
  required?: boolean;
  editOnly?: boolean;
  type?: "select" | "number";
  options?: string[];
};

const categoryNames = ["Nasi & Lauk", "Mi & Pasta", "Western", "Makanan Manis", "Kopi & Minuman"];
const restaurantSeed: Row[] = [
  { id: "r1", name: "Dapur Pagi", slug: "dapur-pagi", category: "Nasi & Lauk", location: "Bandung", status: "Aktif" },
  { id: "r2", name: "Kopi Ruang Teduh", slug: "kopi-ruang-teduh", category: "Kopi & Minuman", location: "Bandung", status: "Aktif" },
  { id: "r3", name: "Osteria Sore", slug: "osteria-sore", category: "Mi & Pasta", location: "Jakarta", status: "Aktif" },
];
const menuSeed: Row[] = [
  { id: "m1", name: "Ayam Panggang Sambal Matah", restaurant: "Dapur Pagi", category: "Nasi & Lauk", price: "29500", status: "Aktif" },
  { id: "m2", name: "Es Kopi Susu Gula Aren", restaurant: "Kopi Ruang Teduh", category: "Kopi & Minuman", price: "22000", status: "Aktif" },
  { id: "m3", name: "Fettuccine Carbonara", restaurant: "Osteria Sore", category: "Mi & Pasta", price: "48000", status: "Aktif" },
];
const categorySeed: Row[] = categoryNames.map((name, index) => ({
  id: `c${index + 1}`,
  name,
  slug: name.toLocaleLowerCase("id-ID").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
  description: "Kategori katalog Bite N Byte",
  status: "Aktif",
}));
const variantSeed: Row[] = [
  { id: "v1", name: "Ukuran", required: "Wajib", minSelect: "1", maxSelect: "1", options: "Reguler:0, Besar:6000", status: "Aktif" },
  { id: "v2", name: "Tambahan", required: "Opsional", minSelect: "0", maxSelect: "2", options: "Telur:5000, Keju:7000", status: "Aktif" },
];
const statusField: Field = { key: "status", label: "Status", type: "select", options: ["Aktif", "Nonaktif"], editOnly: true };
const config: Record<Kind, { title: string; description: string; fields: Field[]; seed: Row[] }> = {
  restaurants: {
    title: "Restoran", description: "Kelola profil restoran dalam katalog demo.", seed: restaurantSeed,
    fields: [
      { key: "name", label: "Nama restoran", required: true },
      { key: "slug", label: "Slug", required: true },
      { key: "category", label: "Kategori", required: true, type: "select", options: categoryNames },
      { key: "location", label: "Lokasi", required: true }, statusField,
    ],
  },
  menus: {
    title: "Menu", description: "Kelola menu, restoran, kategori, dan harga dasar demo.", seed: menuSeed,
    fields: [
      { key: "name", label: "Nama menu", required: true },
      { key: "restaurant", label: "Restoran", required: true, type: "select", options: restaurantSeed.map(row => row.name) },
      { key: "category", label: "Kategori", required: true, type: "select", options: categoryNames },
      { key: "price", label: "Harga dasar (Rp)", required: true, type: "number" }, statusField,
    ],
  },
  categories: {
    title: "Kategori", description: "Kategori restoran untuk pengelompokan katalog.", seed: categorySeed,
    fields: [
      { key: "name", label: "Nama kategori", required: true },
      { key: "slug", label: "Slug", required: true },
      { key: "description", label: "Deskripsi" }, statusField,
    ],
  },
  variants: {
    title: "Variant groups", description: "Kelola aturan pilihan varian dan opsi tambahan harga.", seed: variantSeed,
    fields: [
      { key: "name", label: "Nama grup", required: true },
      { key: "required", label: "Pilihan grup", required: true, type: "select", options: ["Wajib", "Opsional"] },
      { key: "minSelect", label: "Min pilihan", required: true, type: "number" },
      { key: "maxSelect", label: "Maks pilihan", required: true, type: "number" },
      { key: "options", label: "Opsi (nama: tambahan harga)", required: true }, statusField,
    ],
  },
};
const labels: Record<string, string> = {
  name: "Nama", slug: "Slug", category: "Kategori", location: "Lokasi", status: "Status",
  restaurant: "Restoran", price: "Harga (Rp)", description: "Deskripsi", required: "Pilihan",
  minSelect: "Min", maxSelect: "Maks", options: "Opsi & tambahan",
};
const newId = () => `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

function Dropdown({
  value, onChange, options, label, className = "", placeholder,
}: {
  value: string; onChange: (value: string) => void; options: string[]; label: string; className?: string; placeholder?: string;
}) {
  return (
    <span className={`relative block ${className}`}>
      <select aria-label={label} value={value} onChange={event => onChange(event.target.value)} className="custom-select-arrow min-h-11 w-full appearance-none rounded-xl border border-bite-border bg-white py-2 pl-3 pr-10 text-sm font-normal text-bite-ink focus:border-bite-tomato focus:outline-none focus:ring-2 focus:ring-bite-tomato/15">
        {placeholder ? <option value="" disabled>{placeholder}</option> : null}
        {options.map(option => <option key={option} value={option}>{option === "all" ? "Semua" : option}</option>)}
      </select>
      <ChevronDown aria-hidden="true" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-bite-muted" />
    </span>
  );
}

function NumberStepper({ value, onChange, label, min = 0 }: { value: string; onChange: (value: string) => void; label: string; min?: number }) {
  const number = Number(value) || 0;
  return (
    <span className="relative mt-1 block">
      <input aria-label={label} required type="number" min={min} value={value} onChange={event => onChange(event.target.value)} className="min-h-11 w-full rounded-xl border border-bite-border bg-white py-2 pl-3 pr-12 text-sm font-normal focus:border-bite-tomato focus:outline-none focus:ring-2 focus:ring-bite-tomato/15" />
      <span className="absolute inset-y-1 right-1 flex flex-col overflow-hidden rounded-lg border border-bite-border">
        <button type="button" aria-label={`Kurangi ${label}`} onClick={() => onChange(String(Math.max(min, number - 1)))} className="flex flex-1 items-center justify-center px-2 text-bite-muted hover:bg-bite-surface"><Minus size={12} /></button>
        <button type="button" aria-label={`Tambah ${label}`} onClick={() => onChange(String(number + 1))} className="flex flex-1 items-center justify-center border-t border-bite-border px-2 text-bite-muted hover:bg-bite-surface"><Plus size={12} /></button>
      </span>
    </span>
  );
}

export default function CatalogManager({ kind }: { kind: Kind }) {
  const cfg = config[kind];
  const [rows, setRows] = useState(cfg.seed);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [optionName, setOptionName] = useState("");
  const [optionPrice, setOptionPrice] = useState("0");

  const filtered = useMemo(() => rows.filter(row =>
    Object.values(row).join(" ").toLocaleLowerCase("id").includes(search.toLocaleLowerCase("id"))), [rows, search]);
  const pageRows = filtered.slice((page - 1) * 6, page * 6);
  const start = (row?: Row) => {
    setEditing(row ?? null);
    setForm(row ? Object.fromEntries(cfg.fields.map(field => [field.key, row[field.key] ?? ""])) : {
      status: "Aktif", required: "Opsional", minSelect: "0", maxSelect: "1", options: "",
    });
    setOptionName(""); setError(""); setOpen(true);
  };
  const variantOptions = (form.options ?? "").split(",").map(value => value.trim()).filter(Boolean);
  const updateVariantOptions = (options: string[]) => setForm(current => ({ ...current, options: options.join(", ") }));

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const missing = cfg.fields.find(field => field.required && !form[field.key]?.trim());
    if (missing) { setError(`${missing.label} wajib diisi.`); return; }
    if (kind === "variants" && Number(form.maxSelect) < Number(form.minSelect)) { setError("Maks pilihan harus sama atau lebih besar dari min pilihan."); return; }
    if (kind === "variants" && form.required === "Wajib" && Number(form.minSelect) < 1) { setError("Grup wajib harus memiliki minimal satu pilihan."); return; }
    const row = { id: editing?.id ?? newId(), ...form };
    setRows(current => editing ? current.map(item => item.id === editing.id ? row : item) : [row, ...current]);
    setOpen(false); setNotice(editing ? "Perubahan tersimpan di sesi ini." : "Data berhasil ditambahkan.");
  }

  function remove(row: Row) {
    if (!window.confirm(`Hapus “${row.name}”?`)) return;
    setRows(current => current.filter(item => item.id !== row.id)); setNotice("Data berhasil dihapus dari sesi ini.");
  }

  function renderField(field: Field) {
    const value = form[field.key] ?? "";
    if (field.type === "select") {
      const options = [...new Set([...(field.options ?? []), ...(value ? [value] : [])])];
      return <Dropdown label={field.label} value={value} onChange={next => setForm(current => ({ ...current, [field.key]: next }))} options={options} placeholder={`Pilih ${field.label.toLocaleLowerCase("id")}`} />;
    }
    if (field.type === "number") {
      return <NumberStepper label={field.label} value={value || "0"} onChange={next => setForm(current => ({ ...current, [field.key]: next }))} />;
    }
    return <input required={field.required} value={value} onChange={event => setForm(current => ({ ...current, [field.key]: event.target.value }))} className="mt-1 min-h-11 w-full rounded-xl border border-bite-border px-3 font-normal" />;
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><p className="text-sm font-semibold text-bite-tomato">Admin · Katalog demo</p><h1 className="mt-1 text-3xl font-extrabold tracking-tight text-bite-ink">{cfg.title}</h1><p className="mt-2 text-sm text-bite-muted">{cfg.description} Perubahan tersimpan selama halaman ini aktif.</p></div>
        <button onClick={() => start()} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-bite-tomato px-3 text-xs font-semibold text-white hover:bg-bite-tomato-hover"><Plus size={17} />Tambah {kind === "menus" ? "menu" : kind === "restaurants" ? "restoran" : kind === "variants" ? "grup" : "kategori"}</button>
      </div>
      {notice && <p role="status" className="rounded-xl bg-bite-green-soft px-4 py-3 text-sm text-bite-green"><Check className="mr-2 inline" size={16} />{notice}</p>}

      <div className="rounded-2xl border border-bite-border bg-white p-3">
        <label className="flex min-h-10 items-center gap-2 rounded-full border border-bite-border px-3"><Search size={15} /><span className="sr-only">Cari</span><input className="min-w-0 flex-1 outline-none" placeholder={`Cari ${cfg.title.toLocaleLowerCase("id")}`} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
      </div>

      {pageRows.length ? <div className="overflow-hidden rounded-2xl border border-bite-border bg-white"><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-bite-surface text-xs uppercase tracking-wide text-bite-muted"><tr>{cfg.fields.map(field => <th key={field.key} className="px-4 py-3">{labels[field.key] ?? field.label}</th>)}<th className="px-4 py-3">Aksi</th></tr></thead><tbody>{pageRows.map(row => <tr key={row.id} className="border-t border-bite-border">{cfg.fields.map(field => <td key={field.key} className="max-w-[220px] truncate px-4 py-3 text-bite-ink">{row[field.key] || "—"}</td>)}<td className="px-4 py-3"><div className="flex gap-1"><button aria-label={`Edit ${row.name}`} onClick={() => start(row)} className="rounded-full p-2 text-bite-ink hover:bg-bite-surface"><Pencil size={15} /></button><button aria-label={`Hapus ${row.name}`} onClick={() => remove(row)} className="rounded-full p-2 text-bite-tomato hover:bg-bite-orange-soft"><Trash2 size={15} /></button></div></td></tr>)}</tbody></table></div><div className="flex items-center justify-between border-t border-bite-border px-4 py-3 text-sm"><span className="text-bite-muted">{filtered.length} data</span><div className="flex items-center gap-1.5"><button aria-label="Halaman sebelumnya" title="Sebelumnya" disabled={page === 1} onClick={() => setPage(current => current - 1)} className="flex size-8 items-center justify-center rounded-full border border-bite-border disabled:opacity-40"><ChevronLeft size={16}/></button><span className="px-2 text-xs tabular-nums">{page} / {Math.max(1, Math.ceil(filtered.length / 6))}</span><button aria-label="Halaman berikutnya" title="Berikutnya" disabled={page * 6 >= filtered.length} onClick={() => setPage(current => current + 1)} className="flex size-8 items-center justify-center rounded-full border border-bite-border disabled:opacity-40"><ChevronRight size={16}/></button></div></div></div> : <EmptyState title="Data tidak ditemukan" description="Ubah pencarian atau tambahkan data katalog baru." />}

      {open && <div className="fixed inset-0 z-[200] grid place-items-center bg-bite-ink/45 p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}><section role="dialog" aria-modal="true" aria-labelledby="catalog-form-title" className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-2xl bg-white p-5 shadow-xl sm:p-7"><div className="flex justify-between"><h2 id="catalog-form-title" className="text-xl font-bold">{editing ? "Edit" : "Tambah"} {cfg.title.toLocaleLowerCase("id")}</h2><button type="button" onClick={() => setOpen(false)} aria-label="Tutup form">✕</button></div><form className="mt-5 space-y-4" onSubmit={save}>
        {cfg.fields.filter(field => (!field.editOnly || Boolean(editing)) && (kind !== "variants" || field.key !== "options")).map(field => <label key={field.key} className="block text-sm font-semibold">{field.label}{field.required ? " *" : ""}<span className="mt-1 block">{renderField(field)}</span></label>)}
        {kind === "variants" && <fieldset className="rounded-xl border border-bite-border p-3"><legend className="px-1 text-sm font-bold">Kelola opsi dan tambahan harga</legend><div className="space-y-2">{variantOptions.map((item, index) => <div key={`${index}-${item}`} className="flex gap-2"><input aria-label={`Opsi ${index + 1} dan harga`} value={item} onChange={event => updateVariantOptions(variantOptions.map((option, itemIndex) => itemIndex === index ? event.target.value : option))} className="min-h-10 min-w-0 flex-1 rounded-lg border border-bite-border px-3 text-sm" /><button type="button" onClick={() => updateVariantOptions(variantOptions.filter((_, itemIndex) => itemIndex !== index))} className="rounded-lg px-3 text-sm font-semibold text-bite-tomato hover:bg-bite-orange-soft">Hapus</button></div>)}</div><div className="mt-3 grid grid-cols-[1fr_140px_auto] items-end gap-2"><label className="text-xs font-semibold">Nama opsi<input value={optionName} onChange={event => setOptionName(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-bite-border px-3 text-sm font-normal" /></label><label className="text-xs font-semibold">Tambahan harga<NumberStepper label="Tambahan harga opsi" value={optionPrice} onChange={setOptionPrice} /></label><button type="button" onClick={() => { if (optionName.trim()) { updateVariantOptions([...variantOptions, `${optionName.trim()}:${Number(optionPrice) || 0}`]); setOptionName(""); setOptionPrice("0"); } }} className="min-h-10 rounded-lg bg-bite-surface px-3 text-sm font-semibold">Tambah</button></div></fieldset>}
        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}<div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className="min-h-9 rounded-lg border px-3 text-xs">Batal</button><button className="min-h-9 rounded-lg bg-bite-tomato px-3 text-xs font-bold text-white">Simpan</button></div>
      </form></section></div>}
    </section>
  );
}
