import Image from "next/image";
import { ShoppingBag } from "lucide-react";
import type { PlatformPrices } from "@/features/explore/services/explore-service";
import { cn } from "@/lib/utils/cn";

interface PlatformPriceComparisonProps {
  prices: PlatformPrices;
  showActionPreview?: boolean;
  className?: string;
}

const platformMeta = {
  gofood: {
    name: "GoFood",
    logoSrc: "/logos/gofood-round.png",
    logoAlt: "Logo GoFood",
    imageClass: "size-full object-cover",
  },
  grabfood: {
    name: "GrabFood",
    logoSrc: "/logos/grabfood-round.jpg",
    logoAlt: "Logo GrabFood",
    imageClass: "size-full scale-[1.58] object-cover",
  },
} as const;

export default function PlatformPriceComparison({
  prices,
  showActionPreview = true,
  className = "",
}: PlatformPriceComparisonProps) {
  const orderedKeys: Array<"gofood" | "grabfood"> =
    prices.grabfood.isCheapest && !prices.gofood.isCheapest
      ? ["grabfood", "gofood"]
      : ["gofood", "grabfood"];

  return (
    <div
      className={cn("space-y-2.5", className)}
      aria-label="Perbandingan harga GoFood dan GrabFood"
    >
      <div className="overflow-hidden rounded-xl border border-rasora-border/70 bg-white">
        {orderedKeys.map((key, index) => {
          const meta = platformMeta[key];
          const quote = prices[key];
          const isCheapest = Boolean(quote.isCheapest);

          return (
            <div
              key={key}
              className={cn(
                "flex items-center justify-between gap-3 px-3.5 py-2.5",
                isCheapest ? "bg-rasora-soft-green" : "bg-rasora-surface/75",
                index > 0 ? "border-t border-rasora-border/60" : "",
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="size-8 shrink-0 overflow-hidden rounded-full bg-white shadow-xs">
                  <Image
                    src={meta.logoSrc}
                    alt={meta.logoAlt}
                    width={32}
                    height={32}
                    className={meta.imageClass}
                  />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold text-foreground">
                      {meta.name}
                    </span>
                    {isCheapest ? (
                      <span className="rounded-full bg-rasora-forest px-2 py-0.5 text-[10px] font-semibold leading-none text-white">
                        Termurah
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={cn(
                      "mt-0.5 truncate text-xs",
                      isCheapest
                        ? "font-medium text-rasora-green"
                        : "text-rasora-muted",
                    )}
                  >
                    {quote.note}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <p
                  className={cn(
                    "tabular-nums tracking-tight",
                    isCheapest
                      ? "text-base font-bold text-rasora-forest"
                      : "text-sm font-semibold text-rasora-muted",
                    !isCheapest && quote.strikethrough ? "line-through" : "",
                  )}
                >
                  {quote.price}
                </p>
                <p className="mt-0.5 text-[11px] text-rasora-muted">
                  {quote.subNote}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {showActionPreview ? (
        <div
          aria-disabled="true"
          title="Simulasi UI Sprint 1 — pemesanan belum aktif"
          className="flex min-h-10 items-center justify-center gap-2 rounded-xl bg-rasora-forest px-4 py-2 text-xs font-semibold text-white/95"
        >
          <ShoppingBag aria-hidden="true" size={14} strokeWidth={2} />
          <span>{prices.actionLabel}</span>
        </div>
      ) : null}
    </div>
  );
}
