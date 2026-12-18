"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";

export default function AdminHeader() {
  const pathname = usePathname();
  return (
    <header className="border-b border-bite-border bg-white">
      <div className="flex min-h-14 items-center justify-end px-4 sm:px-6 lg:px-8">
        {pathname === "/admin" ? <Link className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-foreground transition-colors hover:bg-bite-surface" href="/explore">
          Lihat Explore <ArrowUpRight aria-hidden="true" size={15}/>
        </Link> : null}
      </div>
    </header>
  );
}
