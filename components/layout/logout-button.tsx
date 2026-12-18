"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

export default function LogoutButton({
  className = "",
  iconOnly = false,
  quiet = false,
  textOnly = false,
}: {
  className?: string;
  iconOnly?: boolean;
  quiet?: boolean;
  textOnly?: boolean;
}) {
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

      if (!response.ok) {
        throw new Error("Sign out failed. Please try again.");
      }

      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to sign out right now."
      );
      setPending(false);
    }
  }

  return (
    <div className={className}>
      <button
        aria-label={iconOnly ? "Sign out" : undefined}
        title={iconOnly ? "Sign out" : undefined}
        className={`inline-flex min-h-8 items-center gap-1.5 ${
          textOnly
            ? "w-full border-0 bg-transparent px-0 hover:bg-transparent hover:text-bite-tomato"
            : quiet
              ? "w-full rounded-lg border-0 px-2.5 hover:bg-bite-surface"
              : "rounded-full border border-bite-border px-3 hover:bg-bite-surface"
        } text-xs font-semibold text-bite-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato disabled:opacity-60 ${
          iconOnly ? "size-9 justify-center px-0" : ""
        }`}
        disabled={pending}
        onClick={logout}
        type="button"
      >
        <LogOut aria-hidden="true" size={14} />
        {!iconOnly ? (pending ? "Signing out…" : "Sign out") : null}
      </button>

      {error ? (
        <p className="mt-2 text-xs text-red-700" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
