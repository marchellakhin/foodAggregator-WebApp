"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { House, UserRound } from "lucide-react";
import Brand from "@/components/ui/brand";
import LogoutButton from "@/components/layout/logout-button";

interface SessionState {
  user: { email?: string | null; fullName?: string | null };
  role: "user" | "admin" | null;
}

const navLinks = [
  { href: "/explore", label: "Explore", icon: House },
  { href: "/profile", label: "Profile", icon: UserRound },
];

export default function UserHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<SessionState | null>(null);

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
        return payload.data as SessionState;
      })
      .then((data) => {
        if (data) {
          setSession(data);
          if (data.role === "admin" && pathname.startsWith("/explore")) {
            router.replace("/admin");
          }
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [pathname, router]);

  return (
    <>
      <header className="relative z-10 border-b border-bite-border/80 bg-background/95">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Brand href="/" size="large" />
          {session ? (
            <LogoutButton />
          ) : (
            <Link
              className="inline-flex min-h-11 items-center rounded-xl border border-bite-border bg-white px-4 text-sm font-semibold text-bite-ink transition-colors hover:bg-bite-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato"
              href="/auth/login"
            >
              Masuk
            </Link>
          )}
        </div>
      </header>

      <nav
        aria-label="Navigasi utama"
        className="pointer-events-none fixed inset-x-0 top-4 z-[100] hidden justify-center px-4 md:flex"
      >
        <ul className="pointer-events-auto flex w-fit max-w-full items-center gap-1 rounded-full bg-bite-ink p-1 shadow-[0_8px_24px_rgba(31,26,23,0.14)]">
          {navLinks.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  aria-label={label}
                  className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full text-sm font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    active
                      ? "bg-bite-tomato pl-1 pr-4"
                      : "px-1 hover:bg-white/10"
                  }`}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white text-bite-ink">
                    <Icon aria-hidden="true" size={18} strokeWidth={1.9} />
                  </span>
                  {active ? <span>{label}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
