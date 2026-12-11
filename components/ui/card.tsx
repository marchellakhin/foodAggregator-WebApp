import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
}

export default function Card({
  children,
  className = "",
  ...props
}: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[20px] border border-rasora-border/75 bg-white p-5 shadow-[0_4px_20px_rgba(31,26,23,0.05)] sm:p-6",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
