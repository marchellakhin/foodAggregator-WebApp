import Image from "next/image";
import type { PlatformPrices } from "@/features/explore/services/explore-service";

interface PlatformPriceComparisonProps {
  prices: PlatformPrices;
  visiblePlatforms?: Array<"gofood" | "grabfood">;
}

const platformMeta = {
  gofood: { name: "GoFood", logoSrc: "/gofood-icon.png" },
  grabfood: { name: "GrabFood", logoSrc: "/grabfood-icon.png" },
} as const;

export default function PlatformPriceComparison({
  prices,
  visiblePlatforms = ["gofood", "grabfood"],
}: PlatformPriceComparisonProps) {
  const orderedKeys: Array<"gofood" | "grabfood"> = ["gofood", "grabfood"];
  const displayedKeys = orderedKeys.filter((key) => visiblePlatforms.includes(key));
  const parseAmount = (value: string) => Number(value.replace(/[^0-9]/g, "")) || 0;

  return (
    <div aria-label="Perbandingan harga contoh GoFood dan GrabFood">
      <div className="overflow-hidden rounded-xl border border-bite-border">
        {displayedKeys.map((key, index) => {
          const meta = platformMeta[key];
          const quote = prices[key];
          const available = quote.available !== false;
          const isCheapest = available && displayedKeys.length > 1 && Boolean(quote.isCheapest);
          const itemPrice = parseAmount(quote.price);
          const feeEstimate = quote.additionalFeeEstimate ? parseAmount(quote.additionalFeeEstimate) : 0;

          return (
            <div
              key={key}
              className={`flex items-center justify-between gap-3 px-3.5 py-3 ${isCheapest ? "bg-bite-green-soft" : "bg-white"} ${index ? "border-t border-bite-border" : ""} ${!available ? "opacity-70" : ""}`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="size-8 shrink-0 overflow-hidden rounded-full bg-white">
                  <Image
                    src={meta.logoSrc}
                    alt=""
                    width={32}
                    height={32}
                    className="size-full object-cover"
                  />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-bite-ink">{meta.name}</span>
                    {!available ? <span className="rounded-md bg-bite-surface px-2 py-1 text-[10px] font-semibold text-bite-muted">Tidak tersedia</span> : null}
                    {isCheapest ? (
                      <span className="rounded-full bg-bite-green-soft px-2.5 py-1 text-[10px] font-bold text-bite-green">
                        Lebih murah
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-bite-muted">{quote.note}</p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className={`tabular-nums tracking-tight ${isCheapest ? "text-base font-bold text-bite-ink" : "text-sm font-semibold text-bite-muted"} ${!isCheapest && quote.strikethrough ? "line-through" : ""}`}>
                  {available ? quote.price : "—"}
                </p>
                <p className="mt-0.5 text-[11px] text-bite-muted">{available && feeEstimate ? `Estimasi total Rp${(itemPrice + feeEstimate).toLocaleString("id-ID")}` : available ? "Total akhir & biaya tambahan belum tersedia" : "Harga platform tidak tersedia"}</p>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] leading-5 text-bite-muted">Harga, ketersediaan, dan estimasi merupakan data DEMO untuk simulasi, bukan harga marketplace aktual. Biaya layanan, pajak, dan ongkir final belum tersedia.</p>
    </div>
  );
}
