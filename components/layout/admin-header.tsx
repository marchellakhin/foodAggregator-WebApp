import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import Brand from "@/components/ui/brand";
import LogoutButton from "@/components/layout/logout-button";

export default function AdminHeader() {
  return (
    <header className="border-b border-bite-border bg-white">
      <div className="flex min-h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <span className="md:hidden">
            <Brand href="/admin" />
          </span>
          <div>
            <p className="text-xs font-medium text-bite-muted">Admin Panel</p>
            <p className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
              Ringkasan Katalog
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Link
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-foreground transition-colors hover:bg-bite-surface sm:text-sm"
            href="/explore"
          >
            Lihat Explore
            <ArrowUpRight aria-hidden="true" size={15} />
          </Link>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
