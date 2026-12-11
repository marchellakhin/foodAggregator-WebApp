"use client";

import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export default function Input({
  className = "",
  error,
  hint,
  id,
  label,
  type = "text",
  ...props
}: InputProps) {
  const [showPassword, setShowPassword] = useState(false);
  const isPasswordField = type === "password";
  const resolvedType = isPasswordField && showPassword ? "text" : type;

  const hintId = hint && !error ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      <label
        className="block text-sm font-medium text-foreground"
        htmlFor={id}
      >
        {label}
      </label>
      <div className="relative">
        <input
          className={cn(
            "min-h-11 w-full rounded-xl border bg-white px-3.5 py-2.5 text-base text-foreground outline-none transition placeholder:text-rasora-muted/70 focus:border-rasora-red focus:ring-2 focus:ring-rasora-red/15 disabled:cursor-not-allowed disabled:bg-rasora-surface disabled:text-rasora-muted sm:text-sm",
            isPasswordField ? "pr-11" : "",
            error
              ? "border-red-500 focus:border-red-600 focus:ring-red-500/15"
              : "border-rasora-border",
            className,
          )}
          id={id}
          type={resolvedType}
          aria-describedby={describedBy}
          aria-invalid={Boolean(error)}
          {...props}
        />
        {isPasswordField ? (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-pressed={showPassword}
            aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-rasora-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rasora-red"
          >
            {showPassword ? (
              <EyeOff aria-hidden="true" size={18} strokeWidth={1.8} />
            ) : (
              <Eye aria-hidden="true" size={18} strokeWidth={1.8} />
            )}
          </button>
        ) : null}
      </div>
      {hint && !error ? (
        <p id={hintId} className="text-xs leading-5 text-rasora-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs leading-5 text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
