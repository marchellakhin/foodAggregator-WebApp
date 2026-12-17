"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, ExternalLink } from "lucide-react";
import Card from "@/components/ui/card";
import FoodPhoto from "@/components/ui/food-photo";
import type { MenuItem, RestaurantItem } from "@/features/explore/services/explore-service";
import FavoriteToggle from "@/features/profile/components/favorite-toggle";
import { apiRequest } from "@/lib/api/client";
import { getPlatformAppLink } from "@/features/explore/utils/platform-app-links";

type ComparisonPlatform = {
  platform: { code: string; name: string };
  productUrl: string | null;
  availability: string;
  basePrice: number;
  variantAdjustment: number;
  discountAmount: number;
  priceAfterDiscount: number;
  totalEstimate: number | null;
  shippingFee: number | null;
  serviceFee: number | null;
  feesIncluded: boolean;
  isEstimate: boolean;
  isCheapest: boolean;
  priceUpdatedAt: string | null;
  availabilityUpdatedAt: string | null;
};

type Comparison = {
  platforms: ComparisonPlatform[];
  unavailablePlatforms: Array<{
    platform: { code: string; name: string };
    availability: string;
    reason: string;
    message: string;
    priceUpdatedAt?: string | null;
    availabilityUpdatedAt?: string | null;
  }>;
  feesAvailable: boolean;
  comparedAt: string;
  message: string;
};

type ComparisonState =
  | { requestKey: string; status: "success"; data: Comparison }
  | { requestKey: string; status: "error"; message: string };

const rupiah = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

type VariantOption = { id: string; name: string; additionalPrice: number };
type VariantGroup = {
  id: string;
  name: string;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  options: VariantOption[];
};

export default function ProductDetailExperience({
  restaurant,
  menu,
  variantGroups = [],
  backHref,
}: {
  restaurant: RestaurantItem;
  menu: MenuItem;
  variantGroups?: VariantGroup[];
  backHref: string;
}) {
  useEffect(() => {
    void apiRequest("/api/history", {
      method: "POST",
      body: JSON.stringify({ activityType: "product_view", productId: menu.id }),
    }).catch(() => {});
  }, [menu.id]);

  const groups = variantGroups;
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [attempted, setAttempted] = useState(false);
  const [saved, setSaved] = useState(false);
  const [comparisonState, setComparisonState] = useState<ComparisonState | null>(null);
  const [comparisonRetry, setComparisonRetry] = useState(0);

  const selectedCount = (id: string) => (selected[id] ?? []).length;
  const valid = groups.every(
    (group) =>
      selectedCount(group.id) >= group.minSelect &&
      selectedCount(group.id) <= group.maxSelect
  );
  const selectedOptionIds = Object.values(selected).flat();
  const selectedOptionKey = selectedOptionIds.join(",");
  const shouldCompare = valid && menu.available === true;
  const requestKey = `${menu.id}|${selectedOptionKey}|${comparisonRetry}`;

  useEffect(() => {
    if (!shouldCompare) return;

    let cancelled = false;
    void apiRequest<Comparison>("/api/comparison", {
      method: "POST",
      body: JSON.stringify({
        productId: menu.id,
        variantOptionIds: selectedOptionKey ? selectedOptionKey.split(",") : [],
      }),
    })
      .then((value) => {
        if (!cancelled) {
          setComparisonState({ requestKey, status: "success", data: value });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setComparisonState({
            requestKey,
            status: "error",
            message:
              error instanceof Error
                ? error.message
                : "Perbandingan belum tersedia.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [menu.id, requestKey, selectedOptionKey, shouldCompare]);

  const currentComparisonState =
    comparisonState?.requestKey === requestKey ? comparisonState : null;
  const comparison =
    currentComparisonState?.status === "success"
      ? currentComparisonState.data
      : null;
  const comparisonError =
    currentComparisonState?.status === "error"
      ? currentComparisonState.message
      : "";
  const comparisonLoading = shouldCompare && currentComparisonState === null;

  const total = comparison?.platforms.length
    ? Math.min(
        ...comparison.platforms.map(
          (item) => item.totalEstimate ?? item.priceAfterDiscount
        )
      )
    : null;

  const toggle = (groupId: string, optionId: string, max: number) =>
    setSelected((current) => {
      const items = current[groupId] ?? [];
      if (items.includes(optionId)) {
        return { ...current, [groupId]: items.filter((item) => item !== optionId) };
      }
      return {
        ...current,
        [groupId]: max === 1 ? [optionId] : items.length < max ? [...items, optionId] : items,
      };
    });

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <Link
        href={backHref}
        className="inline-flex min-h-9 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-bite-ink hover:bg-bite-surface"
      >
        <ArrowLeft size={16} /> Back to {restaurant.name}
      </Link>

      <Card className="overflow-hidden p-0">
        <div className="relative h-60 bg-bite-surface sm:h-80">
          <FoodPhoto alt={menu.name} imageUrl={menu.imageUrl} className="absolute inset-0" />
        </div>
        <div className="p-5 sm:p-8">
          <p className="text-sm font-semibold text-bite-tomato">
            {restaurant.name} · {menu.category ?? "Menu utama"}
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-extrabold tracking-tight text-bite-ink">{menu.name}</h1>
            <FavoriteToggle type="product" targetId={menu.id} />
          </div>
          <p className="mt-3 leading-6 text-bite-muted">{menu.description}</p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <span className="rounded-lg bg-bite-surface px-3 py-2">
              GoFood · {menu.prices.gofood.price} · {menu.prices.gofood.availabilityStatus === "unknown" ? "status belum diketahui" : menu.prices.gofood.available ? "tersedia" : "tidak tersedia"}
            </span>
            <span className="rounded-lg bg-bite-surface px-3 py-2">
              GrabFood · {menu.prices.grabfood.price} · {menu.prices.grabfood.availabilityStatus === "unknown" ? "status belum diketahui" : menu.prices.grabfood.available ? "tersedia" : "tidak tersedia"}
            </span>
          </div>

          {menu.available !== true ? (
            <div className="mt-6 rounded-xl bg-bite-surface p-4 text-sm font-semibold text-bite-muted">
              Ketersediaan menu belum dikonfirmasi oleh katalog.
            </div>
          ) : (
            <>
              <div className="mt-7 space-y-4">
                {groups.map((group) => (
                  <fieldset key={group.id} className="rounded-2xl border border-bite-border p-4">
                    <legend className="px-2 font-bold text-bite-ink">
                      {group.name}{" "}
                      <span className="text-xs font-medium text-bite-muted">
                        {group.isRequired ? "Wajib" : "Opsional"} · pilih {group.minSelect}
                        {group.maxSelect > group.minSelect ? `–${group.maxSelect}` : ""}
                      </span>
                    </legend>
                    <div className="mt-2 space-y-2">
                      {group.options.map((option) => {
                        const checked = (selected[group.id] ?? []).includes(option.id);
                        return (
                          <label
                            key={option.id}
                            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 hover:bg-bite-surface"
                          >
                            <input
                              type={group.maxSelect === 1 ? "radio" : "checkbox"}
                              name={group.id}
                              checked={checked}
                              onChange={() => toggle(group.id, option.id, group.maxSelect)}
                              className="accent-bite-tomato"
                            />
                            <span className="flex-1 text-sm font-medium">{option.name}</span>
                            <span className="text-sm text-bite-muted">
                              {option.additionalPrice ? `+${rupiah(option.additionalPrice)}` : "Tanpa biaya"}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    {attempted && selectedCount(group.id) < group.minSelect ? (
                      <p className="mt-2 text-sm font-semibold text-red-700">
                        Pilih minimal {group.minSelect} opsi untuk {group.name}.
                      </p>
                    ) : null}
                  </fieldset>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-bite-border pt-5">
                <div>
                  <p className="text-xs text-bite-muted">Harga katalog · pilihan varian</p>
                  <p className="text-xl font-extrabold text-bite-ink">
                    {total === null ? "Belum tersedia" : rupiah(total)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttempted(true);
                    if (valid) setSaved(true);
                  }}
                  className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-bite-tomato px-5 font-bold text-white hover:bg-bite-tomato-hover"
                >
                  {saved ? <><CheckCircle2 size={17} /> Pilihan tersimpan</> : "Simpan pilihan"}
                </button>
              </div>
              {attempted && !valid ? (
                <p role="alert" className="mt-3 text-sm font-semibold text-red-700">
                  Lengkapi pilihan wajib sesuai batas jumlah sebelum melanjutkan.
                </p>
              ) : null}
              {saved ? (
                <p role="status" className="mt-3 text-sm text-bite-green">
                  Pilihan tersimpan untuk pratinjau. Pemesanan belum tersedia.
                </p>
              ) : null}
            </>
          )}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="font-bold text-bite-ink">Perbandingan pilihan</h2>
        <p className="mt-1 text-xs text-bite-muted">
          Harga, opsi varian, ketersediaan, dan voucher hasil perhitungan backend. Ongkir/service fee ditampilkan hanya jika API menyediakan.
        </p>
        {comparisonLoading ? (
          <p className="mt-3 text-sm text-bite-muted">Memuat perbandingan…</p>
        ) : null}
        {comparisonError ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {comparisonError}
            <button
              className="ml-2 font-bold underline"
              onClick={() => setComparisonRetry((value) => value + 1)}
            >
              Coba lagi
            </button>
          </p>
        ) : null}
        {comparison ? (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {comparison.platforms.map((item) => {
                const stale =
                  item.platform.code !== "demo" &&
                  item.priceUpdatedAt !== null &&
                  Date.parse(comparison.comparedAt) - Date.parse(item.priceUpdatedAt) > 86_400_000;
                const platformAppLink = getPlatformAppLink(item.platform.code);

                return (
                  <div
                    key={item.platform.code}
                    className={`rounded-xl border p-4 ${item.isCheapest ? "border-bite-green bg-bite-green-soft" : "border-bite-border"}`}
                  >
                    <div className="relative h-28 overflow-hidden rounded-xl">
                      <FoodPhoto alt={`Foto ${menu.name}`} imageUrl={menu.imageUrl} className="absolute inset-0" />
                    </div>
                    <div className="mt-3 flex justify-between gap-2">
                      <p className="font-semibold">{item.platform.name}</p>
                      {item.isCheapest ? <span className="text-xs font-bold text-bite-green">Termurah</span> : null}
                    </div>
                    <p className="mt-2 text-lg font-extrabold">
                      {rupiah(item.totalEstimate ?? item.priceAfterDiscount)}
                    </p>
                    <p className="mt-1 text-xs text-bite-muted">
                      {item.platform.code === "demo" ? "Simulasi DEMO, bukan harga live" : item.isEstimate ? "Estimasi katalog" : "Data katalog"} · {item.availability}{stale ? " · Data mungkin usang" : ""}
                    </p>
                    <p className="mt-1 text-xs text-bite-muted">
                      Varian +{rupiah(item.variantAdjustment)} · diskon {rupiah(item.discountAmount)}
                    </p>
                    <p className="mt-1 text-xs text-bite-muted">
                      Harga diperbarui {item.priceUpdatedAt ? new Date(item.priceUpdatedAt).toLocaleString("id-ID") : "belum diketahui"}
                    </p>
                    <p className="mt-1 text-xs text-bite-muted">
                      {item.shippingFee === null && item.serviceFee === null ? "Ongkir dan biaya layanan belum tersedia" : "Biaya sesuai data API"}
                    </p>
                    {platformAppLink ? (
                      <a
                        href={platformAppLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(event) => {
                          if (
                            !window.confirm(
                              `Lanjutkan ke ${item.platform.name}? Aplikasi akan dibuka jika tersedia; jika tidak, tautan akan dibuka di browser.`
                            )
                          ) {
                            event.preventDefault();
                          }
                        }}
                        className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-bite-tomato px-4 text-sm font-bold text-white transition-colors hover:bg-bite-tomato-hover"
                      >
                        Buka di {item.platform.name}
                        <ExternalLink size={15} aria-hidden="true" />
                      </a>
                    ) : (
                      <p className="mt-4 text-xs text-bite-muted">
                        Tautan {item.platform.name} belum tersedia.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
            {comparison.unavailablePlatforms.length > 0 ? (
              <div className="mt-3 space-y-2">
                {comparison.unavailablePlatforms.map((item) => {
                  const platformAppLink = getPlatformAppLink(item.platform.code);

                  return (
                    <div
                      key={item.platform.code}
                      className="rounded-lg bg-bite-surface p-3 text-sm text-bite-muted"
                    >
                      <p>
                        {item.platform.name}: {item.message} ({item.availability}) · harga diperbarui {item.priceUpdatedAt ? new Date(item.priceUpdatedAt).toLocaleString("id-ID") : "belum diketahui"}
                      </p>
                      {platformAppLink ? (
                        <a
                          href={platformAppLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(event) => {
                            if (
                              !window.confirm(
                                `Lanjutkan ke ${item.platform.name}? Aplikasi akan dibuka jika tersedia; jika tidak, tautan akan dibuka di browser.`
                              )
                            ) {
                              event.preventDefault();
                            }
                          }}
                          className="mt-2 inline-flex min-h-9 items-center gap-2 font-semibold text-bite-tomato underline underline-offset-2"
                        >
                          Buka di {item.platform.name}
                          <ExternalLink size={14} aria-hidden="true" />
                        </a>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
            <p className="mt-3 text-xs text-bite-muted">
              Dihitung {new Date(comparison.comparedAt).toLocaleString("id-ID")} · {comparison.message}
            </p>
          </>
        ) : null}
        {!comparison && !comparisonLoading && !comparisonError ? (
          <p className="mt-3 text-sm text-bite-muted">
            Pilih semua varian wajib untuk melihat perbandingan.
          </p>
        ) : null}
      </Card>

      <p className="rounded-xl bg-bite-surface px-4 py-3 text-xs leading-5 text-bite-muted">
        Harga bersumber dari katalog backend. Provider demo adalah simulasi, bukan harga live marketplace. Pengiriman dan service fee tidak dihitung tanpa nilai dari API.
      </p>
    </section>
  );
}
