"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import type { PlatformPrices } from "@/features/explore/services/explore-service";
import { getPlatformAppLink } from "@/features/explore/utils/platform-app-links";

interface PlatformPriceComparisonProps {
  prices: PlatformPrices;
  visiblePlatforms?: Array<"gofood" | "grabfood">;
  isAuthenticated?: boolean;
}

const platforms = {
  gofood: { name: "GoFood", logo: "/gofood-icon.png" },
  grabfood: { name: "GrabFood", logo: "/grabfood-icon.png" },
} as const;

export default function PlatformPriceComparison({
  prices,
  visiblePlatforms = ["gofood", "grabfood"],
  isAuthenticated = false,
}: PlatformPriceComparisonProps) {
  const router = useRouter();
  const [pendingLink, setPendingLink] = useState<{ name: string; href: string } | null>(null);
  const redirectToLogin = () => {
    const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    router.push(`/auth/login?next=${encodeURIComponent(returnTo)}`);
  };
  const openPlatformLink = (name: string, href: string) => {
    if (!isAuthenticated) {
      redirectToLogin();
      return;
    }
    setPendingLink({ name, href });
  };
  const orderedKeys: Array<"gofood" | "grabfood"> = ["gofood", "grabfood"];
  const displayedKeys = orderedKeys.filter((key) => visiblePlatforms.includes(key));

  return (
    <div aria-label="GoFood and GrabFood price comparison">
      <div className="overflow-hidden rounded-xl border border-bite-border bg-white">
        {displayedKeys.map((key, index) => {
          const meta = platforms[key];
          const quote = prices[key];
          const available = quote.available === true && quote.price !== "Unavailable";
          const isCheapest = available && displayedKeys.length > 1 && Boolean(quote.isCheapest);
          const platformAppLink = getPlatformAppLink(key);

          return (
            <div
              key={key}
              aria-label={meta.name}
              className={`flex items-center justify-between gap-3 px-3.5 py-3 sm:px-4 ${
                isCheapest ? "bg-bite-orange-soft" : "bg-white"
              } ${index ? "border-t border-bite-border" : ""}`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="size-8 shrink-0 overflow-hidden rounded-full bg-white">
                  <Image src={meta.logo} alt="" width={32} height={32} className="size-full object-cover" />
                </span>
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold text-bite-ink">{meta.name}</span>
                  {isCheapest ? (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-bite-tomato px-2.5 py-1 text-[10px] font-bold text-white">
                      Lowest price
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end text-right">
                <p className={`text-base font-bold tracking-tight text-bite-ink tabular-nums ${quote.strikethrough ? "line-through" : ""}`}>
                  {quote.price === "Unavailable" ? "Price unavailable" : quote.price}
                </p>
                {platformAppLink ? (
                  <button
                    type="button"
                    onClick={() => openPlatformLink(meta.name, platformAppLink)}
                    className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-bite-tomato px-3 text-xs font-semibold text-white transition-colors hover:bg-bite-tomato-hover"
                  >
                    Buka {meta.name}
                    <ExternalLink size={13} aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {pendingLink ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-bite-ink/45 p-4"
          onClick={() => setPendingLink(null)}
        >
          <section
            aria-labelledby="platform-link-title"
            aria-modal="true"
            className="w-full max-w-sm rounded-2xl border border-bite-border bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <h2 className="text-lg font-bold text-bite-ink" id="platform-link-title">Open {pendingLink.name}?</h2>
            <p className="mt-2 text-sm leading-6 text-bite-muted">
              Continue to {pendingLink.name}. The app will open if installed; otherwise, the link opens in your browser.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button className="min-h-10 rounded-xl border border-bite-border px-4 text-sm font-semibold text-bite-ink" onClick={() => setPendingLink(null)} type="button">Cancel</button>
              <a
                className="inline-flex min-h-10 items-center rounded-xl bg-bite-tomato px-4 text-sm font-bold text-white hover:bg-bite-tomato-hover"
                href={pendingLink.href}
                onClick={(event) => {
                  if (!isAuthenticated) {
                    event.preventDefault();
                    redirectToLogin();
                    return;
                  }
                  setPendingLink(null);
                }}
                rel="noopener noreferrer"
                target="_blank"
              >
                Continue
              </a>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
