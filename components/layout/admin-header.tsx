import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import Brand from "@/components/ui/brand";

export default function AdminHeader() {
  return (
    <header className="border-b border-rasora-border bg-white">
      <div className="flex min-h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <span className="md:hidden">
            <Brand href="/admin" showWordmark={false} />
          </span>
          <div>
            <p className="text-xs font-medium text-rasora-muted">Admin Panel</p>
            <p className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
              Ringkasan Katalog
            </p>
          </div>
        </div>

        <Link
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-rasora-border bg-white px-4 text-xs font-semibold text-foreground transition-colors hover:bg-rasora-surface sm:text-sm"
          href="/explore"
        >
          Lihat Explore
          <ArrowUpRight aria-hidden="true" size={15} />
        </Link>
      </div>
    </header>
  );
}
