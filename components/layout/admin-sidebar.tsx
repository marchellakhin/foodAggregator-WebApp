"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bell,
  ClipboardList,
  CreditCard,
  LayoutDashboard,
  Megaphone,
  Store,
} from "lucide-react";
import LogoutButton from "@/components/layout/logout-button";
import Brand from "@/components/ui/brand";

const navigation = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/catalog", label: "Catalog", icon: Store },
  { href: "/admin/submissions", label: "Submissions", icon: ClipboardList },
  { href: "/admin/promotions", label: "Promotions", icon: Megaphone },
  { href: "/admin/invoices", label: "Payments", icon: CreditCard },
  { href: "/admin/notifications", label: "Notifications", icon: Bell },
];

export default function AdminSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const collapseFromContent = (event: MouseEvent) => {
      if (
        event.target instanceof Node &&
        !sidebarRef.current?.contains(event.target)
      ) {
        setCollapsed(true);
      }
    };
    document.addEventListener("click", collapseFromContent);
    return () => document.removeEventListener("click", collapseFromContent);
  }, []);

  return (
    <aside
      ref={sidebarRef}
      className={`flex shrink-0 flex-col border-b border-bite-border bg-white px-3 py-3 transition-[width] duration-200 md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r md:px-3 md:py-5 md:pb-6 ${
        collapsed ? "md:w-[88px]" : "md:w-64"
      }`}
    >
      <div
        className={`flex items-center ${
          collapsed ? "justify-center md:h-14 md:w-14" : "px-1"
        }`}
      >
        <Brand
          href={null}
          size="large"
          className={collapsed ? "h-20 w-48 md:h-14 md:w-14" : "h-20 w-48"}
        />
      </div>

      <nav aria-label="Navigasi admin" className="mt-3 flex-1 md:mt-7">
        <ul className="flex gap-1 overflow-x-auto pb-1 md:block md:space-y-1 md:overflow-visible md:pb-0">
          {navigation.map(({ href, label, icon: Icon }) => {
            const active =
              pathname === href ||
              (href !== "/admin" && pathname.startsWith(`${href}/`));
            return (
              <li key={href} className="shrink-0">
                <Link
                  href={href}
                  onClick={() => {
                    if (collapsed) setCollapsed(false);
                  }}
                  aria-current={active ? "page" : undefined}
                  aria-label={label}
                  title={collapsed ? label : undefined}
                  className={`relative flex min-h-10 items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato ${
                    active
                      ? "bg-bite-ink text-white"
                      : "text-bite-muted hover:text-bite-ink"
                  } ${collapsed ? "md:justify-center md:px-0" : ""}`}
                >
                  <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
                  <span className={collapsed ? "md:hidden" : ""}>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div
        className={`mt-auto mb-2 ${
          collapsed ? "md:flex md:flex-col md:items-center" : ""
        }`}
      >
        <Link
          href="/explore"
          aria-label="Open Explore"
          title={collapsed ? "Open Explore" : undefined}
          className={`flex min-h-9 items-center gap-2 px-3.5 text-xs font-semibold text-bite-ink transition-colors hover:text-bite-tomato ${
            collapsed ? "md:size-9 md:justify-center md:px-0" : "w-full"
          }`}
        >
          <ArrowUpRight size={14} />
          <span className={collapsed ? "md:hidden" : ""}>Open Explore</span>
        </Link>
        <span className="md:hidden">
          <LogoutButton quiet textOnly className="mt-1 w-full px-3.5" />
        </span>
        <span className="hidden md:block">
          {collapsed ? (
            <LogoutButton
              quiet
              textOnly
              iconOnly
              className="mt-1 size-9 justify-center"
            />
          ) : (
            <LogoutButton quiet textOnly className="mt-1 w-full px-3.5" />
          )}
        </span>
      </div>
    </aside>
  );
}
