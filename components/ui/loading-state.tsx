import { cn } from "@/lib/utils/cn";

interface LoadingStateProps {
  label?: string;
  className?: string;
}

export default function LoadingState({
  className = "",
  label = "Memuat...",
}: LoadingStateProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-3 py-8 text-sm text-rasora-muted",
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <span
        aria-hidden="true"
        className="size-5 animate-spin rounded-full border-2 border-rasora-green/20 border-t-rasora-green motion-reduce:animate-none"
      />
      {label}
    </div>
  );
}
