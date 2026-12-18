import { cn } from "@/lib/utils/cn";

interface LoadingStateProps {
  label?: string;
  className?: string;
}

export default function LoadingState({
  className = "",
  label = "Loading...",
}: LoadingStateProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-3 py-8 text-sm text-bite-muted",
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <span
        aria-hidden="true"
        className="size-5 animate-spin rounded-full border-2 border-bite-green/20 border-t-bite-green motion-reduce:animate-none"
      />
      {label}
    </div>
  );
}
