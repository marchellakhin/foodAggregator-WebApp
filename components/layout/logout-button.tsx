"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

export default function LogoutButton({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function logout() {
    setError(undefined);
    setPending(true);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("Logout belum berhasil. Coba lagi.");
      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Tidak dapat keluar saat ini.");
      setPending(false);
    }
  }

  return (
    <div className={className}>
      <button
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-bite-border px-4 text-sm font-semibold text-bite-ink transition-colors hover:bg-bite-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato disabled:opacity-60"
        disabled={pending}
        onClick={logout}
        type="button"
      >
        <LogOut aria-hidden="true" size={16} />
        {pending ? "Keluar..." : "Keluar"}
      </button>
      {error ? <p className="mt-2 text-xs text-red-700" role="alert">{error}</p> : null}
    </div>
  );
}
