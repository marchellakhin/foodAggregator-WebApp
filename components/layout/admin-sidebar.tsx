"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Activity, ArrowUpRight, Bell, ClipboardList, CreditCard,
  LayoutDashboard, Megaphone, RefreshCw, Store, Tags, Utensils,
} from "lucide-react";
import LogoutButton from "@/components/layout/logout-button";

const navigation = [
  { href: "/admin", label: "Ringkasan", icon: LayoutDashboard },
  { href: "/admin/restaurants", label: "Restoran", icon: Store },
  { href: "/admin/menus", label: "Menu", icon: Utensils },
  { href: "/admin/categories", label: "Kategori", icon: Tags },
  { href: "/admin/variants", label: "Varian", icon: ClipboardList },
  { href: "/admin/catalog/import", label: "Impor katalog", icon: ClipboardList },
  { href: "/admin/submissions", label: "Pengajuan", icon: ClipboardList },
  { href: "/admin/promotions", label: "Promosi", icon: Megaphone },
  { href: "/admin/invoices", label: "Invoice", icon: CreditCard },
  { href: "/admin/refunds", label: "Review refund", icon: RefreshCw },
  { href: "/admin/catalog/operations", label: "Operasional katalog", icon: Activity },
  { href: "/admin/notifications", label: "Notifikasi", icon: Bell },
];

export default function AdminSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const collapseFromContent = (event: MouseEvent) => {
      if (event.target instanceof Node && !sidebarRef.current?.contains(event.target)) setCollapsed(true);
    };
    document.addEventListener("click", collapseFromContent);
    return () => document.removeEventListener("click", collapseFromContent);
  }, []);

  return (
    <aside ref={sidebarRef} className={`flex shrink-0 flex-col border-b border-bite-border bg-white px-3 py-3 transition-[width] duration-200 md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r md:px-3 md:py-5 ${collapsed ? "md:w-[88px]" : "md:w-64"}`}>
      <div className={`flex items-center ${collapsed ? "justify-center" : "justify-start px-1"}`}>
        <button type="button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? "Tampilkan label navigasi" : "Ciutkan navigasi"} aria-expanded={!collapsed} className="flex size-16 shrink-0 items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato">
          <Image src="/bitenbyte-logotype.png" alt="Bite N Byte" width={64} height={64} priority className="size-16 object-contain" />
        </button>
      </div>

      <nav aria-label="Navigasi admin" className="mt-3 flex-1 md:mt-7">
        <ul className="flex gap-1 overflow-x-auto pb-1 md:block md:space-y-1 md:overflow-visible md:pb-0">
          {navigation.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`));
            return (
              <li key={href} className="shrink-0">
                <Link href={href} onClick={() => { if (collapsed) setCollapsed(false); }} aria-current={active ? "page" : undefined} aria-label={label} title={collapsed ? label : undefined}
                  className={`relative flex min-h-10 items-center gap-3 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato md:rounded-xl ${collapsed ? "md:justify-center md:px-0" : "md:px-3.5"} ${active ? "bg-bite-ink text-white" : "text-bite-muted hover:text-bite-ink"}`}>
                  <Icon aria-hidden="true" size={18} strokeWidth={1.8}/>
                  <span className={collapsed ? "md:hidden" : ""}>{label}</span>
                  {href === "/admin/notifications" && <span className={`rounded-full bg-bite-tomato px-2 py-0.5 text-[10px] font-bold text-white ${collapsed ? "md:absolute md:ml-6 md:-mt-6" : "ml-auto"}`}>2</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={`mt-auto border-t border-bite-border pt-3 ${collapsed ? "md:flex md:flex-col md:items-center" : ""}`}>
        <Link href="/explore" aria-label="Buka Explore" title={collapsed ? "Buka Explore" : undefined} className={`mb-1 flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-bite-ink transition-colors hover:bg-bite-surface ${collapsed ? "md:size-9 md:justify-center md:px-0" : "w-full"}`}>
          <ArrowUpRight size={14}/><span className={collapsed ? "hidden" : ""}>Buka Explore</span>
        </Link>
        <span className="md:hidden"><LogoutButton quiet className="w-full"/></span>
        <span className="hidden md:block">
          {collapsed ? <LogoutButton quiet iconOnly className="size-9 justify-center"/> : <LogoutButton quiet className="w-full"/>}
        </span>
      </div>
    </aside>
  );
}
