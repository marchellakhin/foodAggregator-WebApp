import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

type AlertVariant = "success" | "error" | "info";

interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  variant?: AlertVariant;
}

const variantClasses: Record<AlertVariant, string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  error: "border-red-200 bg-red-50 text-red-900",
  info: "border-bite-border bg-bite-surface text-bite-ink",
};

export default function Alert({
  children,
  className = "",
  role,
  variant = "info",
  ...props
}: AlertProps) {
  return (
    <div
      className={cn(
        "rounded-xl border px-4 py-3 text-sm leading-6",
        variantClasses[variant],
        className,
      )}
      role={role ?? (variant === "error" ? "alert" : "status")}
      {...props}
    >
      {children}
    </div>
  );
}
