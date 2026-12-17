"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  ImagePlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import EmptyState from "@/components/ui/empty-state";
import FoodPhoto from "@/components/ui/food-photo";
import {
  catalogService,
  type CatalogKind,
  type CategoryRow,
  type ProductRow,
  type RestaurantRow,
  type VariantGroupRow,
  type VariantOptionRow,
} from "../services/catalog-service";

type Row = RestaurantRow | ProductRow | CategoryRow | VariantGroupRow;
type FormValues = Record<string, string | boolean>;

const titles: Record<CatalogKind, { title: string; description: string }> = {
  restaurants: {
    title: "Restaurants",
    description: "Manage restaurant profiles.",
  },
  menus: {
    title: "Menu items",
    description: "Manage products, restaurants, categories, and menu status.",
  },
  categories: {
    title: "Categories",
    description: "Manage catalog categories.",
  },
  variants: {
    title: "Variant groups",
    description: "Manage product option groups and choices.",
  },
};

function message(error: unknown) {
  return error instanceof Error ? error.message : "Request failed. Please try again.";
}

function statusLabel(value: boolean) {
  return value ? "Active" : "Inactive";
}

function asBoolean(value: string | boolean) {
  return typeof value === "boolean" ? value : value === "true";
}

function toForm(row: Row | null, kind: CatalogKind): FormValues {
  if (!row) {
    if (kind === "variants") {
      return { name: "", isRequired: false, minSelect: "0", maxSelect: "1", isActive: true };
    }
    return kind === "menus"
      ? { name: "", restaurantId: "", categoryId: "", description: "", imageUrl: "", isActive: true }
      : kind === "restaurants"
        ? { name: "", slug: "", description: "", address: "", imageUrl: "", isActive: true }
        : { name: "", description: "", isActive: true };
  }

  if (kind === "restaurants") {
    const value = row as RestaurantRow;
    return {
      name: value.name,
      slug: value.slug ?? "",
      description: value.description ?? "",
      address: value.address ?? "",
      imageUrl: value.imageUrl ?? "",
      isActive: value.isActive,
    };
  }
  if (kind === "menus") {
    const value = row as ProductRow;
    return {
      name: value.name,
      restaurantId: value.restaurantId,
      categoryId: value.categoryId ?? "",
      description: value.description ?? "",
      imageUrl: value.imageUrl ?? "",
      isActive: value.isActive,
    };
  }
  if (kind === "categories") {
    const value = row as CategoryRow;
    return { name: value.name, description: value.description ?? "", isActive: value.isActive };
  }
  const value = row as VariantGroupRow;
  return {
    name: value.name,
    isRequired: value.isRequired,
    minSelect: String(value.minSelect),
    maxSelect: String(value.maxSelect),
    isActive: value.isActive,
  };
}

async function fetchCatalogRows(
  kind: CatalogKind,
  nextPage: number,
  search: string,
  selectedProductId: string
): Promise<{ rows: Row[]; total: number }> {
  if (kind === "restaurants") {
    const params = new URLSearchParams({ page: String(nextPage), pageSize: "10", keyword: search });
    const result = await catalogService.listRestaurants(params);
    return { rows: result.items, total: result.pagination?.total ?? result.items.length };
  }

  if (kind === "menus") {
    const params = new URLSearchParams({ page: String(nextPage), pageSize: "10", keyword: search });
    const result = await catalogService.listProducts(params);
    return { rows: result.items, total: result.pagination?.total ?? result.items.length };
  }

  if (kind === "categories") {
    const result = await catalogService.listCategories();
    return { rows: result.items, total: result.items.length };
  }

  if (!selectedProductId) return { rows: [], total: 0 };

  const result = await catalogService.listVariantGroups(selectedProductId);
  const groups = await Promise.all(result.items.map(async (group) => {
    const options = await catalogService.listVariantOptions(group.id);
    return { ...group, options: options.items };
  }));
  return { rows: groups, total: groups.length };
}

function Field({
  label,
  children,
  required,
}: {
  label: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block text-sm font-semibold">
      {label}{required ? " *" : ""}
      <span className="mt-1 block">{children}</span>
    </label>
  );
}

function Select({
  value,
  onChange,
  options,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  label: string;
}) {
  return (
    <span className="relative block">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 w-full appearance-none rounded-xl border border-bite-border bg-white px-3 pr-10 text-sm focus:border-bite-tomato focus:outline-none"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-bite-muted" />
    </span>
  );
}

export default function CatalogManager({ kind }: { kind: CatalogKind }) {
  const cfg = titles[kind];
  const [rows, setRows] = useState<Row[]>([]);
  const [restaurants, setRestaurants] = useState<RestaurantRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [viewing, setViewing] = useState<Row | null>(null);
  const [form, setForm] = useState<FormValues>({});
  const [formOpen, setFormOpen] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState("");
  const [imagePreview, setImagePreview] = useState("");
  const [optionEditing, setOptionEditing] = useState<VariantOptionRow | null>(null);
  const [optionForm, setOptionForm] = useState({ name: "", additionalPrice: "0", isActive: true });

  const load = useCallback(async (nextPage = page) => {
    setLoading(true);
    setError("");
    try {
      const result = await fetchCatalogRows(kind, nextPage, search, selectedProductId);
      setRows(result.rows);
      setTotal(result.total);
    } catch (caught) {
      setError(message(caught));
    } finally {
      setLoading(false);
    }
  }, [kind, page, search, selectedProductId]);

  useEffect(() => {
    let active = true;
    fetchCatalogRows(kind, page, search, selectedProductId)
      .then((result) => {
        if (!active) return;
        setRows(result.rows);
        setTotal(result.total);
      })
      .catch((caught: unknown) => {
        if (active) setError(message(caught));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [kind, page, search, selectedProductId]);

  useEffect(() => {
    let active = true;
    async function loadChoices() {
      try {
        const [restaurantResult, categoryResult, productResult] = await Promise.all([
          catalogService.listRestaurants(new URLSearchParams({ page: "1", pageSize: "100" })),
          catalogService.listCategories(),
          catalogService.listProducts(new URLSearchParams({ page: "1", pageSize: "100" })),
        ]);
        if (!active) return;
        setRestaurants(restaurantResult.items);
        setCategories(categoryResult.items);
        setProducts(productResult.items);
        if (kind === "variants" && !selectedProductId && productResult.items[0]) {
          setLoading(true);
          setSelectedProductId(productResult.items[0].id);
        }
      } catch (caught) {
        if (active) setError(message(caught));
      }
    }
    void loadChoices();
    return () => { active = false; };
  }, [kind, selectedProductId]);

  useEffect(() => {
    return () => {
      if (imagePreview.startsWith("blob:")) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const filtered = useMemo(() => {
    if (kind === "categories" || kind === "variants") {
      const term = search.trim().toLocaleLowerCase("id");
      return rows.filter((row) => JSON.stringify(row).toLocaleLowerCase("id").includes(term));
    }
    return rows;
  }, [kind, rows, search]);

  const openForm = (row: Row | null = null) => {
    setEditing(row);
    setForm(toForm(row, kind));
    const url =
      kind === "restaurants"
        ? (row as RestaurantRow | null)?.imageUrl ?? ""
        : kind === "menus"
          ? (row as ProductRow | null)?.imageUrl ?? ""
          : "";
    setExistingImageUrl(url);
    setImagePreview(url);
    setImageFile(null);
    setError("");
    setFormOpen(true);
  };

  function selectImage(file?: File) {
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLocaleLowerCase();
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (
      !["jpg", "jpeg", "png", "webp"].includes(extension ?? "") ||
      (file.type && !allowedTypes.includes(file.type))
    ) {
      setError("Format gambar harus JPG/JPEG, PNG, atau WebP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Ukuran gambar maksimal 5 MB.");
      return;
    }
    setError("");
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function cancelImageSelection() {
    setImageFile(null);
    setImagePreview(existingImageUrl);
  }

  async function deleteExistingImage() {
    if (!editing || !existingImageUrl) return;
    if (!window.confirm("Hapus gambar katalog ini? Tindakan ini tidak dapat dibatalkan.")) return;
    setBusy(true);
    setError("");
    try {
      const entity = kind === "restaurants" ? "restaurants" : "products";
      await catalogService.deleteCatalogImage(entity, editing.id);
      setExistingImageUrl("");
      setImagePreview("");
      setImageFile(null);
      setForm((current) => ({ ...current, imageUrl: "" }));
      setEditing((current) =>
        current ? ({ ...current, imageUrl: null } as Row) : null
      );
      setNotice("Gambar katalog berhasil dihapus.");
      await load();
    } catch (caught) {
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      let savedId = editing?.id ?? "";
      if (kind === "restaurants") {
        const body = {
          name: String(form.name).trim(),
          slug: String(form.slug ?? "").trim() || undefined,
          description: String(form.description ?? "").trim() || null,
          address: String(form.address ?? "").trim() || null,
          isActive: asBoolean(form.isActive),
        };
        if (!body.name) throw new Error("Restaurant name is required.");
        if (editing) {
          await catalogService.updateRestaurant(editing.id, body);
        } else {
          const created = await catalogService.createRestaurant(body);
          savedId = created.id;
        }
      } else if (kind === "menus") {
        const body = {
          restaurantId: String(form.restaurantId),
          categoryId: String(form.categoryId || "") || null,
          name: String(form.name).trim(),
          description: String(form.description ?? "").trim() || null,
          isActive: asBoolean(form.isActive),
        };
        if (!body.restaurantId || !body.name) throw new Error("Restaurant and menu name are required.");
        if (editing) {
          await catalogService.updateProduct(editing.id, body);
        } else {
          const created = await catalogService.createProduct(body);
          savedId = created.id;
        }
      } else if (kind === "categories") {
        const body = {
          name: String(form.name).trim(),
          description: String(form.description ?? "").trim() || null,
          isActive: asBoolean(form.isActive),
        };
        if (!body.name) throw new Error("Category name is required.");
        if (editing) await catalogService.updateCategory(editing.id, body);
        else await catalogService.createCategory(body);
      } else {
        const minSelect = Number(form.minSelect);
        const maxSelect = Number(form.maxSelect);
        if (!String(form.name).trim()) throw new Error("Group name is required.");
        if (!Number.isInteger(minSelect) || !Number.isInteger(maxSelect) || minSelect < 0 || maxSelect < 1 || maxSelect < minSelect) {
          throw new Error("Rentang pilihan tidak valid.");
        }
        const body = {
          name: String(form.name).trim(),
          isRequired: asBoolean(form.isRequired),
          minSelect,
          maxSelect,
          isActive: asBoolean(form.isActive),
        };
        if (editing) await catalogService.updateVariantGroup(editing.id, body);
        else await catalogService.createVariantGroup(selectedProductId, body);
      }
      if (imageFile && (kind === "restaurants" || kind === "menus")) {
        const entity = kind === "restaurants" ? "restaurants" : "products";
        await catalogService.uploadCatalogImage(entity, savedId, imageFile);
      }
      setFormOpen(false);
      setImageFile(null);
      setImagePreview("");
      setNotice(
        imageFile
          ? "Data and image saved."
          : editing
            ? "Changes saved."
            : "Item added."
      );
      await load();
    } catch (caught) {
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: Row) {
    if (!window.confirm(`Delete “${row.name}”? This action cannot be undone.`)) return;
    setBusy(true);
    setError("");
    try {
      if (kind === "restaurants") await catalogService.deleteRestaurant(row.id);
      if (kind === "menus") await catalogService.deleteProduct(row.id);
      if (kind === "categories") await catalogService.deleteCategory(row.id);
      if (kind === "variants") await catalogService.deleteVariantGroup(row.id);
      setNotice("Item deleted.");
      await load();
    } catch (caught) {
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  }

  async function saveOption(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!viewing || kind !== "variants") return;
    const group = viewing as VariantGroupRow;
    const additionalPrice = Number(optionForm.additionalPrice);
    if (!optionForm.name.trim() || !Number.isFinite(additionalPrice) || additionalPrice < 0) {
      setError("Nama opsi dan tambahan harga harus valid.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const body = {
        name: optionForm.name.trim(),
        additionalPrice,
        isActive: optionForm.isActive,
      };
      if (optionEditing) await catalogService.updateVariantOption(optionEditing.id, body);
      else await catalogService.createVariantOption(group.id, body);
      setOptionEditing(null);
      setOptionForm({ name: "", additionalPrice: "0", isActive: true });
      setNotice("Option saved.");
      await load();
      const updated = await catalogService.listVariantOptions(group.id);
      setViewing({ ...group, options: updated.items });
    } catch (caught) {
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  }

  async function removeOption(option: VariantOptionRow) {
    if (!window.confirm(`Delete option “${option.name}”?`)) return;
    setBusy(true);
    setError("");
    try {
      await catalogService.deleteVariantOption(option.id);
      setNotice("Option deleted.");
      await load();
      if (viewing) {
        const updated = await catalogService.listVariantOptions(viewing.id);
        setViewing({ ...viewing, options: updated.items });
      }
    } catch (caught) {
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / 10));
  const selectedProduct = products.find((item) => item.id === selectedProductId);

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-bite-ink">{cfg.title}</h1>
          <p className="mt-2 text-sm text-bite-muted">{cfg.description}</p>
        </div>
        <button
          disabled={busy || (kind === "variants" && !selectedProductId)}
          onClick={() => openForm()}
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-bite-tomato px-3 text-xs font-semibold text-white disabled:opacity-40"
        >
          <Plus size={17} />Add {kind === "menus" ? "menu item" : kind === "restaurants" ? "restaurant" : kind === "variants" ? "group" : "category"}
        </button>
      </div>

      {notice && <p role="status" className="rounded-xl bg-bite-green-soft px-4 py-3 text-sm text-bite-green"><Check className="mr-2 inline" size={16} />{notice}</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}

      {kind === "variants" && (
        <div className="rounded-2xl border border-bite-border bg-white p-4">
          <Field label="Select product">
            <Select
              label="Select product"
              value={selectedProductId}
              onChange={(value) => { setLoading(true); setError(""); setSelectedProductId(value); setPage(1); }}
              options={[
                { value: "", label: "Select product" },
                ...products.map((item) => ({ value: item.id, label: item.name })),
              ]}
            />
          </Field>
          {selectedProduct && <p className="mt-2 text-xs text-bite-muted">Grup varian untuk {selectedProduct.name}</p>}
        </div>
      )}

      <div className="rounded-2xl border border-bite-border bg-white p-3">
        <label className="flex min-h-10 items-center gap-2 rounded-full border border-bite-border px-3">
          <Search size={15} />
          <input
            className="min-w-0 flex-1 outline-none"
            placeholder={`Cari ${cfg.title.toLocaleLowerCase("id")}`}
            value={search}
            onChange={(event) => { setLoading(true); setError(""); setSearch(event.target.value); setPage(1); }}
          />
        </label>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-bite-border bg-white p-8 text-center text-sm text-bite-muted">Loading catalog…</div>
      ) : filtered.length ? (
        <div className="overflow-hidden rounded-2xl border border-bite-border bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-bite-surface text-xs uppercase tracking-wide text-bite-muted">
                <tr>
                  <th className="px-4 py-3">Nama</th>
                  <th className="px-4 py-3">{kind === "menus" ? "Restaurant" : kind === "variants" ? "Rules" : "Details"}</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const product = kind === "menus" ? (row as ProductRow) : null;
                  const group = kind === "variants" ? (row as VariantGroupRow) : null;
                  const detail = kind === "restaurants"
                    ? (row as RestaurantRow).address || (row as RestaurantRow).slug || "—"
                    : kind === "categories"
                      ? (row as CategoryRow).description || "—"
                      : product
                        ? restaurants.find((item) => item.id === product.restaurantId)?.name || product.category?.name || "—"
                        : group
                          ? `${group.isRequired ? "Required" : "Optional"} · ${group.minSelect}-${group.maxSelect}`
                          : "—";
                  return (
                    <tr key={row.id} className="border-t border-bite-border">
                      <td className="max-w-[260px] truncate px-4 py-3 font-semibold text-bite-ink">{row.name}</td>
                      <td className="max-w-[260px] truncate px-4 py-3 text-bite-muted">{detail}</td>
                      <td className="px-4 py-3">{statusLabel(row.isActive)}</td>
                      <td className="px-4 py-3">
                        <div className="flex gap-1">
                          <button aria-label={`Detail ${row.name}`} onClick={() => setViewing(row)} className="rounded-full p-2 hover:bg-bite-surface"><Eye size={15} /></button>
                          <button aria-label={`Edit ${row.name}`} onClick={() => openForm(row)} className="rounded-full p-2 hover:bg-bite-surface"><Pencil size={15} /></button>
                          <button aria-label={`Hapus ${row.name}`} disabled={busy} onClick={() => void remove(row)} className="rounded-full p-2 text-bite-tomato hover:bg-bite-orange-soft"><Trash2 size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-bite-border px-4 py-3 text-sm">
            <span className="text-bite-muted">{total} items</span>
            <div className="flex items-center gap-1.5">
              <button aria-label="Halaman sebelumnya" disabled={page === 1} onClick={() => { setLoading(true); setPage((current) => current - 1); }} className="flex size-8 items-center justify-center rounded-full border border-bite-border disabled:opacity-40"><ChevronLeft size={16} /></button>
              <span className="px-2 text-xs tabular-nums">{page} / {pageCount}</span>
              <button aria-label="Halaman berikutnya" disabled={page >= pageCount} onClick={() => { setLoading(true); setPage((current) => current + 1); }} className="flex size-8 items-center justify-center rounded-full border border-bite-border disabled:opacity-40"><ChevronRight size={16} /></button>
            </div>
          </div>
        </div>
      ) : (
        <EmptyState title="No items found" description={kind === "variants" && !selectedProductId ? "Select a product to see its option groups." : "Change your search or add a catalog item."} />
      )}

      {formOpen && (
        <div className="fixed inset-0 z-[200] grid place-items-center bg-bite-ink/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false); }}>
          <section role="dialog" aria-modal="true" className="max-h-[90vh] w-full max-w-xl overflow-auto rounded-2xl bg-white p-5 shadow-xl sm:p-7">
            <h2 className="text-xl font-bold">{editing ? "Edit" : "Add"} {cfg.title.toLocaleLowerCase("en")}</h2>
            <form className="mt-5 space-y-4" onSubmit={save}>
              <Field label="Nama" required><input required value={String(form.name ?? "")} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} className="min-h-11 w-full rounded-xl border border-bite-border px-3" /></Field>
              {kind === "restaurants" && (
                <>
                  {kind === "restaurants" && editing ? <Field label="Slug"><input value={String(form.slug ?? "")} onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))} className="min-h-11 w-full rounded-xl border border-bite-border px-3" /></Field> : null}
                  <Field label="Alamat"><input value={String(form.address ?? "")} onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} className="min-h-11 w-full rounded-xl border border-bite-border px-3" /></Field>
                </>
              )}
              {kind === "menus" && (
                <>
                  <Field label="Restaurant" required><Select label="Restaurant" value={String(form.restaurantId ?? "")} onChange={(value) => setForm((current) => ({ ...current, restaurantId: value }))} options={[{ value: "", label: "Select restaurant" }, ...restaurants.map((item) => ({ value: item.id, label: item.name }))]} /></Field>
                  <Field label="Category"><Select label="Category" value={String(form.categoryId ?? "")} onChange={(value) => setForm((current) => ({ ...current, categoryId: value }))} options={[{ value: "", label: "No category" }, ...categories.map((item) => ({ value: item.id, label: item.name }))]} /></Field>
                </>
              )}
              {kind === "variants" && (
                <>
                  <Field label="Required selection"><Select label="Required selection" value={String(form.isRequired)} onChange={(value) => setForm((current) => ({ ...current, isRequired: value === "true" }))} options={[{ value: "false", label: "Optional" }, { value: "true", label: "Required" }]} /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Minimum selections" required><input required type="number" min="0" value={String(form.minSelect ?? "0")} onChange={(event) => setForm((current) => ({ ...current, minSelect: event.target.value }))} className="min-h-11 w-full rounded-xl border border-bite-border px-3" /></Field>
                    <Field label="Maximum selections" required><input required type="number" min="1" value={String(form.maxSelect ?? "1")} onChange={(event) => setForm((current) => ({ ...current, maxSelect: event.target.value }))} className="min-h-11 w-full rounded-xl border border-bite-border px-3" /></Field>
                  </div>
                </>
              )}
              {(kind === "restaurants" || kind === "menus" || kind === "categories") && (
                <>
                  <Field label="Description"><textarea value={String(form.description ?? "")} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} className="min-h-24 w-full rounded-xl border border-bite-border px-3 py-2" /></Field>
                  {(kind === "restaurants" || kind === "menus") && (
                    <Field label={kind === "restaurants" ? "Gambar restoran" : "Gambar menu"}>
                      <div
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          selectImage(event.dataTransfer.files?.[0]);
                        }}
                        className="rounded-2xl border-2 border-dashed border-bite-border bg-bite-surface p-4"
                      >
                        {imagePreview ? (
                          <FoodPhoto
                            alt={kind === "restaurants" ? "Preview gambar restoran" : "Preview gambar menu"}
                            imageUrl={imagePreview}
                            className="h-48 w-full rounded-xl"
                          />
                        ) : (
                          <div className="flex h-48 flex-col items-center justify-center text-bite-muted">
                            <ImagePlus size={28} />
                            <p className="mt-2 text-sm">Seret gambar ke sini atau pilih file</p>
                          </div>
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg bg-bite-tomato px-3 text-xs font-bold text-white">
                            Choose image
                            <input
                              type="file"
                              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                              className="sr-only"
                              disabled={busy}
                              onChange={(event) => selectImage(event.target.files?.[0])}
                            />
                          </label>
                          {imageFile && (
                            <button type="button" onClick={cancelImageSelection} className="inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-xs font-semibold">
                              <X size={14} /> Remove selection
                            </button>
                          )}
                          {editing && existingImageUrl && (
                            <button type="button" disabled={busy} onClick={() => void deleteExistingImage()} className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-semibold text-red-700 disabled:opacity-40">
                              Remove image
                            </button>
                          )}
                        </div>
                        <p className="mt-2 text-xs text-bite-muted">JPG/JPEG, PNG, atau WebP · maksimal 5 MB</p>
                        {imageFile && <p className="mt-1 text-xs font-semibold">{imageFile.name}</p>}
                      </div>
                    </Field>
                  )}
                </>
              )}
              <Field label="Status"><Select label="Status" value={String(form.isActive)} onChange={(value) => setForm((current) => ({ ...current, isActive: value === "true" }))} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} /></Field>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="min-h-9 rounded-lg border px-3 text-xs">Cancel</button>
                <button disabled={busy} className="min-h-9 rounded-lg bg-bite-tomato px-3 text-xs font-bold text-white disabled:opacity-40">{busy ? "Saving…" : "Save"}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {viewing && (
        <div className="fixed inset-0 z-[200] grid place-items-center bg-bite-ink/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewing(null); }}>
          <section role="dialog" aria-modal="true" className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-5 shadow-xl sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div><p className="text-xs font-semibold text-bite-tomato">Detail {cfg.title}</p><h2 className="mt-1 text-xl font-bold">{viewing.name}</h2></div>
              <button onClick={() => setViewing(null)} aria-label="Tutup detail">✕</button>
            </div>
            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              {Object.entries(viewing).filter(([key]) => key !== "options").map(([key, value]) => (
                <div key={key} className="rounded-xl bg-bite-surface p-3"><dt className="text-xs text-bite-muted">{key}</dt><dd className="mt-1 break-words font-semibold">{typeof value === "boolean" ? statusLabel(value) : String(value ?? "—")}</dd></div>
              ))}
            </dl>
            {kind === "variants" && (
              <div className="mt-6">
                <h3 className="font-bold">Variant options</h3>
                <div className="mt-3 space-y-2">
                  {(viewing as VariantGroupRow).options.map((option) => (
                    <div key={option.id} className="flex items-center justify-between gap-3 rounded-xl border border-bite-border p-3">
                      <div><p className="font-semibold">{option.name}</p><p className="text-xs text-bite-muted">+Rp{option.additionalPrice.toLocaleString("id-ID")} · {statusLabel(option.isActive)}</p></div>
                      <div className="flex gap-1">
                        <button onClick={() => { setOptionEditing(option); setOptionForm({ name: option.name, additionalPrice: String(option.additionalPrice), isActive: option.isActive }); }} className="rounded-full p-2 hover:bg-bite-surface"><Pencil size={15} /></button>
                        <button onClick={() => void removeOption(option)} className="rounded-full p-2 text-bite-tomato hover:bg-bite-orange-soft"><Trash2 size={15} /></button>
                      </div>
                    </div>
                  ))}
                </div>
                <form onSubmit={saveOption} className="mt-4 grid min-w-0 grid-cols-1 gap-3 rounded-xl bg-bite-surface p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_minmax(0,10rem)_auto]">
                  <input required placeholder="Nama opsi" value={optionForm.name} onChange={(event) => setOptionForm((current) => ({ ...current, name: event.target.value }))} className="min-h-10 rounded-lg border border-bite-border px-3" />
                  <input required type="number" min="0" placeholder="Additional price" value={optionForm.additionalPrice} onChange={(event) => setOptionForm((current) => ({ ...current, additionalPrice: event.target.value }))} className="min-h-10 rounded-lg border border-bite-border px-3" />
                  <Select label="Option status" value={String(optionForm.isActive)} onChange={(value) => setOptionForm((current) => ({ ...current, isActive: value === "true" }))} options={[{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }]} />
                  <button disabled={busy} className="min-h-11 rounded-lg bg-bite-tomato px-4 text-xs font-bold text-white disabled:opacity-40">{optionEditing ? "Update" : "Add"}</button>
                </form>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
