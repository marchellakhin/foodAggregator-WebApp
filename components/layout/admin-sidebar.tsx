"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ClipboardList,
  LayoutDashboard,
  Megaphone,
  Store,
  Utensils,
} from "lucide-react";

const navigation = [
  { href: "/admin", label: "Ringkasan", icon: LayoutDashboard },
  { href: "/admin/restaurants", label: "Restoran", icon: Store },
  { href: "/admin/menus", label: "Menu", icon: Utensils },
  { href: "/admin/submissions", label: "Pengajuan", icon: ClipboardList },
  { href: "/admin/promotions", label: "Promosi", icon: Megaphone },
  { href: "/admin/notifications", label: "Notifikasi", icon: Bell },
];

export default function AdminSidebar() {
  const pathname = usePathname();
  return (
    <aside className="border-b border-bite-border bg-white px-4 py-4 md:min-h-screen md:w-64 md:shrink-0 md:border-b-0 md:border-r md:px-5 md:py-6">
      <Link
        href="/admin"
        aria-label="Bite N Byte Admin Workspace"
        className="inline-flex min-h-11 items-center"
      >
        <span className="text-lg font-extrabold tracking-[-0.04em] text-bite-ink">
          Bite <span className="text-bite-tomato">N</span> Byte
        </span>
      </Link>

      <nav aria-label="Navigasi admin" className="mt-5 md:mt-8">
        <p className="mb-2 hidden px-3 text-[11px] font-semibold uppercase tracking-wider text-bite-muted md:block">
          Ruang kerja
        </p>
        <ul className="flex gap-1 overflow-x-auto pb-1 md:block md:space-y-1 md:overflow-visible md:pb-0">
          {navigation.map(({ href, label, icon: Icon }) => (
            <li key={href} className="shrink-0">
              <Link
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2.5 rounded-xl px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato md:gap-3 ${pathname === href ? "bg-bite-ink text-white" : "text-bite-muted hover:bg-bite-surface hover:text-bite-ink"}`}
              >
                <Icon aria-hidden="true" size={17} strokeWidth={1.8} />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <p className="mt-8 hidden border-t border-bite-border px-3 pt-5 text-xs leading-5 text-bite-muted md:block">
        Bagian admin disiapkan sebagai kerangka Sprint 1. Pengelolaan data belum aktif.
      </p>
    </aside>
  );
}
