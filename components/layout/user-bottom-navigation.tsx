"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { House, LayoutDashboard, UserRound } from "lucide-react";

const navigationItems = [
  {
    href: "/explore",
    label: "Explore",
    icon: House,
  },
  {
    href: "/profile",
    label: "Profile",
    icon: UserRound,
  },
];
const adminItem = {
  href: "/admin",
  label: "Dashboard",
  icon: LayoutDashboard,
};

export default function UserBottomNavigation() {
  const pathname = usePathname();
  const [role, setRole] = useState<"user" | "admin" | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/auth/me", {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 401) return null;
        if (!response.ok) throw new Error("Session lookup failed");
        const payload = await response.json();
        return payload.data?.role as "user" | "admin" | null;
      })
      .then((value) => setRole(value))
      .catch(() => {
        if (!controller.signal.aborted) setRole(null);
      });
    return () => controller.abort();
  }, [pathname]);

  const items =
    role === "admin"
      ? [navigationItems[0], adminItem, navigationItems[1]]
      : navigationItems;

  return (
    <nav
      aria-label="Navigasi utama mobile"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] md:hidden"
    >
      <ul className="pointer-events-auto flex w-fit max-w-full items-center gap-1 rounded-full bg-bite-ink p-1 shadow-[0_8px_24px_rgba(31,26,23,0.14)]">
        {items.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                aria-label={item.label}
                className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-full text-xs font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  isActive
                    ? "bg-bite-tomato pl-1 pr-4"
                    : "px-1 hover:bg-white/10"
                }`}
              >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-bite-ink">
                  <Icon aria-hidden="true" size={18} strokeWidth={1.9} />
                </span>
                {isActive ? <span>{item.label}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
