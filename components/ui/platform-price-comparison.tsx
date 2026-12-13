import Image from "next/image";
import type { PlatformPrices } from "@/features/explore/services/explore-service";

interface PlatformPriceComparisonProps {
  prices: PlatformPrices;
  visiblePlatforms?: Array<"gofood" | "grabfood">;
}

const platformMeta = {
  gofood: { name: "GoFood", logoSrc: "/logos/gofood-round.png" },
  grabfood: { name: "GrabFood", logoSrc: "/logos/grabfood-round.jpg" },
} as const;

export default function PlatformPriceComparison({
  prices,
  visiblePlatforms = ["gofood", "grabfood"],
}: PlatformPriceComparisonProps) {
  const orderedKeys: Array<"gofood" | "grabfood"> = ["gofood", "grabfood"];
  const displayedKeys = orderedKeys.filter((key) => visiblePlatforms.includes(key));

  return (
    <div aria-label="Perbandingan harga contoh GoFood dan GrabFood">
      <div className="overflow-hidden rounded-xl border border-bite-border">
        {displayedKeys.map((key, index) => {
          const meta = platformMeta[key];
          const quote = prices[key];
          const isCheapest = displayedKeys.length > 1 && Boolean(quote.isCheapest);

          return (
            <div
              key={key}
              className={`flex items-center justify-between gap-3 px-3.5 py-3 ${isCheapest ? "bg-bite-green-soft" : "bg-white"} ${index ? "border-t border-bite-border" : ""}`}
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
                    {isCheapest ? (
                      <span className="rounded-md bg-bite-ink px-2 py-1 text-[10px] font-semibold text-white">
                        Harga terendah · DEMO
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-bite-muted">{quote.note}</p>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className={`tabular-nums tracking-tight ${isCheapest ? "text-base font-bold text-bite-ink" : "text-sm font-semibold text-bite-muted"} ${!isCheapest && quote.strikethrough ? "line-through" : ""}`}>
                  {quote.price}
                </p>
                <p className="mt-0.5 text-[11px] text-bite-muted">{quote.subNote}</p>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-bite-muted">Harga dan catatan merupakan data DEMO.</p>
    </div>
  );
}
