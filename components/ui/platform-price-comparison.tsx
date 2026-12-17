"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { ExternalLink } from "lucide-react";
import type { PlatformPrices } from "@/features/explore/services/explore-service";
import { getPlatformAppLink } from "@/features/explore/utils/platform-app-links";

interface PlatformPriceComparisonProps {
  prices: PlatformPrices;
  visiblePlatforms?: Array<"gofood" | "grabfood">;
}

const platforms = {
  gofood: { name: "GoFood", logo: "/gofood-icon.png" },
  grabfood: { name: "GrabFood", logo: "/grabfood-icon.png" },
} as const;

export default function PlatformPriceComparison({
  prices,
  visiblePlatforms = ["gofood", "grabfood"],
}: PlatformPriceComparisonProps) {
  const [currentTime, setCurrentTime] = useState<number | null>(null);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setCurrentTime(Date.now());
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  const orderedKeys: Array<"gofood" | "grabfood"> = ["gofood", "grabfood"];
  const displayedKeys = orderedKeys.filter((key) =>
    visiblePlatforms.includes(key)
  );

  const parseAmount = (value: string) =>
    Number(value.replace(/[^0-9]/g, "")) || 0;

  return (
    <div aria-label="GoFood and GrabFood price comparison">
      <div className="overflow-hidden rounded-xl border border-bite-border bg-white">
        {displayedKeys.map((key, index) => {
          const meta = platforms[key];
          const quote = prices[key];

          const available =
            quote.available === true && quote.price !== "Unavailable";
          const hasPrice = quote.price !== "Unavailable";
          const platformAppLink = getPlatformAppLink(key);

          const ageHours =
            currentTime !== null && quote.recordedAt
              ? (currentTime - Date.parse(quote.recordedAt)) / 3_600_000
              : null;

          const isCheapest =
            available &&
            displayedKeys.length > 1 &&
            Boolean(quote.isCheapest);

          const itemPrice = parseAmount(quote.price);
          const feeEstimate = quote.additionalFeeEstimate
            ? parseAmount(quote.additionalFeeEstimate)
            : 0;

          return (
            <div
              key={key}
              aria-label={meta.name}
              className={`flex items-center justify-between gap-3 px-3.5 py-3 sm:px-4 ${
                isCheapest ? "bg-bite-orange-soft" : "bg-white"
              } ${index ? "border-t border-bite-border" : ""} ${
                !available ? "opacity-70" : ""
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="size-8 shrink-0 overflow-hidden rounded-full bg-white">
                  <Image
                    src={meta.logo}
                    alt=""
                    width={32}
                    height={32}
                    className="size-full object-cover"
                  />
                </span>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold text-bite-ink">
                      {meta.name}
                    </span>

                    {!available && (
                      <span className="rounded-md bg-bite-surface px-2 py-1 text-[10px] font-semibold text-bite-muted">
                        {quote.availabilityStatus === "unknown"
                          ? "Availability unknown"
                          : "Unavailable"}
                      </span>
                    )}

                    {isCheapest && (
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-bite-tomato px-2.5 py-1 text-[10px] font-bold text-white">
                        Lowest price
                      </span>
                    )}
                  </div>

                  <p className="mt-0.5 truncate text-xs text-bite-muted">
                    {quote.note}
                  </p>

                  <p className="mt-0.5 truncate text-[10px] text-bite-muted">
                    {quote.recordedAt
                      ? `${new Date(quote.recordedAt).toLocaleString("id-ID")}${
                          ageHours !== null && ageHours > 24
                            ? " · Price may be stale"
                            : ""
                        }`
                      : "Update time unavailable"}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <p
                  className={`tabular-nums tracking-tight ${
                    isCheapest
                      ? "text-base font-bold text-bite-ink"
                      : "text-sm font-semibold text-bite-muted"
                  } ${
                    !isCheapest && quote.strikethrough
                      ? "line-through"
                      : ""
                  }`}
                >
                  {hasPrice ? quote.price : "Price unavailable"}
                </p>

                <p className="mt-0.5 text-[11px] text-bite-muted">
                  {available && feeEstimate
                    ? `Estimated total Rp${(
                        itemPrice + feeEstimate
                      ).toLocaleString("id-ID")}`
                    : hasPrice
                      ? "Service fees, taxes, and delivery are unavailable"
                      : "Price source unavailable"}
                </p>

                {platformAppLink && (
                  <a
                    href={platformAppLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => {
                      if (
                        !window.confirm(
                          `Lanjutkan ke ${meta.name}? Aplikasi akan dibuka jika tersedia; jika tidak, tautan akan dibuka di browser.`
                        )
                      ) {
                        event.preventDefault();
                      }
                    }}
                    className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-bite-tomato px-3 text-xs font-semibold text-white transition-colors hover:bg-bite-tomato-hover"
                  >
                    Buka {meta.name}
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {displayedKeys.some((key) =>
        prices[key].note.toLowerCase().includes("simulated")
      ) && (
        <p className="mt-2 text-[11px] leading-5 text-bite-muted">
          Simulated provider data is not a live marketplace price.
        </p>
      )}
    </div>
  );
}
