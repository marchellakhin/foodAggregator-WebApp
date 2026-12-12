import Image from "next/image";
import Link from "next/link";
import { LayoutDashboard } from "lucide-react";

export default function AdminSidebar() {
  return (
    <aside className="border-b border-rasora-border bg-white px-4 py-4 md:min-h-screen md:w-64 md:shrink-0 md:border-b-0 md:border-r md:px-5 md:py-6">
      <Link
        href="/admin"
        aria-label="Rasora Admin Workspace"
        className="inline-flex items-center gap-3"
      >
        <Image
          src="/rasora-mark.svg"
          alt=""
          width={36}
          height={36}
          className="shrink-0"
        />
        <div className="leading-tight">
          <span className="block text-lg font-bold tracking-[-0.025em] text-foreground">
            Rasora
          </span>
          <span className="block text-xs font-medium text-rasora-muted">
            Admin Workspace
          </span>
        </div>
      </Link>

      <nav aria-label="Navigasi admin" className="mt-5 md:mt-8">
        <p className="mb-2 hidden px-3 text-[11px] font-semibold uppercase tracking-wider text-rasora-muted md:block">
          Menu Utama
        </p>
        <Link
          href="/admin"
          aria-current="page"
          className="flex min-h-11 items-center gap-3 rounded-xl bg-rasora-ink px-3.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-rasora-ink-hover"
        >
          <LayoutDashboard aria-hidden="true" size={18} strokeWidth={1.8} />
          Ringkasan
        </Link>
      </nav>

      <p className="mt-8 hidden border-t border-rasora-border px-3 pt-5 text-xs leading-5 text-rasora-muted md:block">
        Panel pengelolaan data restoran dan katalog harga Rasora. Fitur kelola
        akan hadir pada sprint berikutnya.
      </p>
    </aside>
  );
}
