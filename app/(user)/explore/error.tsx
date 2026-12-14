"use client";

import { RefreshCw } from "lucide-react";
import Card from "@/components/ui/card";

export default function ExploreError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-xl py-12">
      <Card className="p-6 sm:p-8">
        <h1 className="text-xl font-bold text-bite-ink">Explore belum dapat dimuat</h1>
        <p className="mt-2 text-sm leading-6 text-bite-muted">
          Terjadi kendala saat menyiapkan katalog. Coba muat ulang halaman.
        </p>
        <button
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-bite-tomato px-4 text-sm font-semibold text-white hover:bg-bite-tomato-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato focus-visible:ring-offset-2"
          onClick={reset}
          type="button"
        >
          <RefreshCw aria-hidden="true" size={16} /> Coba lagi
        </button>
      </Card>
    </div>
  );
}
