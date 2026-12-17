import Image from "next/image";
import type { PlatformPrices } from "@/features/explore/services/explore-service";

interface PlatformPriceComparisonProps {
  prices: PlatformPrices;
  visiblePlatforms?: Array<"gofood" | "grabfood">;
}

const platforms = {
  gofood: { name: "GoFood", logo: "/gofood-icon.png" },
  grabfood: { name: "GrabFood", logo: "/grabfood-icon.png" },
} as const;

export default function PlatformPriceComparison({ prices, visiblePlatforms = ["gofood", "grabfood"] }: PlatformPriceComparisonProps) {
  const keys = (["gofood", "grabfood"] as const).filter(key => visiblePlatforms.includes(key));
  return <div aria-label="Platform price comparison" className="overflow-hidden rounded-xl border border-bite-border bg-white">
    {keys.map((key, index) => {
      const quote = prices[key];
      const hasPrice = quote.price !== "Unavailable";
      const isCheapest = quote.available === true && hasPrice && keys.length > 1 && Boolean(quote.isCheapest);
      return <div key={key} aria-label={platforms[key].name} className={`flex min-h-[4.5rem] items-center justify-between gap-3 px-3.5 py-3 sm:px-4 ${isCheapest ? "bg-bite-orange-soft" : "bg-white"} ${index ? "border-t border-bite-border" : ""}`}>
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="size-8 shrink-0 overflow-hidden rounded-full"><Image src={platforms[key].logo} alt="" width={32} height={32} className="size-full object-cover"/></span>
          <span className="shrink-0 text-sm font-semibold text-bite-ink">{platforms[key].name}</span>
          {isCheapest && <span className="shrink-0 whitespace-nowrap rounded-full bg-bite-tomato px-2.5 py-1 text-[10px] font-bold text-white">Lowest price</span>}
        </div>
        <p className="shrink-0 text-base font-bold tabular-nums tracking-tight text-bite-ink">{hasPrice ? quote.price : "Unavailable"}</p>
      </div>;
    })}
  </div>;
}
