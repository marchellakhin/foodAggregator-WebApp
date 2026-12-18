"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, House, LayoutDashboard, UserRound } from "lucide-react";
import Brand from "@/components/ui/brand";

interface SessionState {
  user: { email?: string | null; fullName?: string | null };
  role: "user" | "admin" | null;
}

const baseNavLinks = [
  { href: "/explore", label: "Explore", icon: House },
  { href: "/profile", label: "Profile", icon: UserRound },
];
const adminLink = {
  href: "/admin",
  label: "Dashboard",
  icon: LayoutDashboard,
};

export default function UserHeader() {
  const pathname = usePathname();
  const profileBackHref = pathname.startsWith("/profile")
    ? "/explore"
    : ["/favorites", "/history", "/notifications"].some(route => pathname.startsWith(route))
      ? "/profile"
      : pathname === "/umkm"
        ? "/profile"
        : pathname.startsWith("/umkm/submissions/")
          ? "/umkm/submissions"
          : pathname.startsWith("/umkm/packages/")
            ? "/umkm/packages"
            : pathname.startsWith("/umkm")
              ? "/umkm"
              : null;
  const [session, setSession] = useState<SessionState | null | undefined>(undefined);
  const navLinks =
    session?.role === "admin"
      ? [baseNavLinks[0], adminLink, baseNavLinks[1]]
      : baseNavLinks;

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
      .then((data) => setSession(data))
      .catch(() => { if (!controller.signal.aborted) setSession(null); });
    return () => controller.abort();
  }, [pathname]);

  return (
    <>
      {pathname.startsWith("/explore") || pathname === "/profile" ? null : (
        <header className="sticky top-0 z-40 border-b border-bite-border/80 bg-background/95">
          <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            {profileBackHref ? <Link href={profileBackHref} aria-label="Back" className="flex size-10 items-center justify-center rounded-full border border-bite-border bg-white text-bite-ink hover:bg-bite-surface"><ArrowLeft size={19}/></Link> : <Brand href="/" size="large" />}
            {session === undefined ? <span aria-hidden="true" className="h-8 w-24 rounded-full bg-bite-surface"/> : session ? null : <div className="flex items-center gap-1.5"><Link className="inline-flex min-h-8 items-center rounded-full border border-bite-border bg-white px-3 text-xs font-semibold text-bite-ink transition-colors hover:bg-bite-surface" href="/auth/register">Sign up</Link><Link className="inline-flex min-h-8 items-center rounded-full border border-bite-tomato bg-bite-tomato px-3 text-xs font-semibold text-white transition-colors hover:bg-bite-tomato-hover" href="/auth/login">Log in</Link></div>}
          </div>
        </header>
      )}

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
                  className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full text-xs font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    active
                      ? "bg-bite-tomato pl-1 pr-4"
                      : "px-1 hover:bg-white/10"
                  }`}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-bite-ink">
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
