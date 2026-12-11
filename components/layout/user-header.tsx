"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUserRound, Compass } from "lucide-react";
import Brand from "@/components/ui/brand";

const navLinks = [
  { href: "/explore", label: "Jelajahi", icon: Compass },
  { href: "/profile", label: "Profil", icon: CircleUserRound },
];

export default function UserHeader() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-20 border-b border-rasora-border/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Brand href="/" />

        <nav
          aria-label="Navigasi utama"
          className="hidden items-center gap-1 rounded-full border border-rasora-border bg-rasora-surface p-1 md:flex"
        >
          {navLinks.map((link) => {
            const isActive =
              pathname === link.href || pathname.startsWith(`${link.href}/`);
            const Icon = link.icon;

            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-rasora-ink text-white shadow-xs"
                    : "text-rasora-muted hover:text-foreground"
                }`}
              >
                <Icon aria-hidden="true" size={16} strokeWidth={1.8} />
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            className="inline-flex min-h-9 items-center rounded-full border border-rasora-border bg-white px-4 text-xs font-semibold text-foreground transition-colors hover:bg-rasora-surface sm:text-sm"
            href="/auth/login"
          >
            Masuk
          </Link>
        </div>
      </div>
    </header>
  );
}
