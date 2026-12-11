"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUserRound, Compass } from "lucide-react";

const navigationItems = [
  {
    href: "/explore",
    label: "Jelajahi",
    icon: Compass,
  },
  {
    href: "/profile",
    label: "Profil",
    icon: CircleUserRound,
  },
];

export default function UserBottomNavigation() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navigasi mobile"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] md:hidden"
    >
      <ul className="pointer-events-auto mx-auto grid max-w-xs grid-cols-2 gap-1.5 rounded-2xl border border-rasora-border bg-white/95 p-1.5 shadow-[0_8px_28px_rgba(19,27,38,0.12)] backdrop-blur-md">
        {navigationItems.map((item) => {
          const isActive =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-xs font-semibold transition-colors ${
                  isActive
                    ? "bg-rasora-ink text-white shadow-xs"
                    : "text-rasora-muted hover:bg-rasora-surface hover:text-foreground"
                }`}
              >
                <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
