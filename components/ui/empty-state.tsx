import type { ReactNode } from "react";
import { Compass } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  illustration?: ReactNode;
  className?: string;
}

export default function EmptyState({
  action,
  className = "",
  description,
  illustration,
  title,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-dashed border-rasora-border bg-rasora-surface px-5 py-9 text-center sm:px-8",
        className,
      )}
    >
      {illustration ?? (
        <div
          aria-hidden="true"
          className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-rasora-soft-green text-rasora-green"
        >
          <Compass size={22} strokeWidth={1.7} />
        </div>
      )}
      <h2 className="mt-4 text-base font-semibold text-foreground">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-rasora-muted">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
