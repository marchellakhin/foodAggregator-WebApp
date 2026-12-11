import Image from "next/image";
import Link from "next/link";

interface BrandProps {
  href?: string;
  size?: "small" | "large";
  className?: string;
  showWordmark?: boolean;
}

export default function Brand({
  className = "",
  href = "/",
  showWordmark = true,
  size = "small",
}: BrandProps) {
  const markSize = size === "large" ? 36 : 32;

  return (
    <Link
      href={href}
      aria-label="Rasora — halaman utama"
      className={`group inline-flex w-fit items-center gap-2.5 ${className}`}
    >
      <Image
        src="/rasora-mark.svg"
        alt=""
        width={markSize}
        height={markSize}
        className="shrink-0 transition-transform duration-200 motion-reduce:transition-none group-hover:scale-[1.03]"
      />
      {showWordmark ? (
        <span
          className={`font-bold tracking-[-0.025em] text-foreground ${
            size === "large" ? "text-xl" : "text-lg"
          }`}
        >
          Rasora
        </span>
      ) : null}
    </Link>
  );
}
