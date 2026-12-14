import Link from "next/link";
import Image from "next/image";

interface BrandProps {
  href?: string;
  size?: "small" | "large";
  className?: string;
}

export default function Brand({
  className = "",
  href = "/",
  size = "small",
}: BrandProps) {
  return (
    <Link
      href={href}
      aria-label="Bite N Byte, halaman utama"
      className={`group inline-flex w-fit items-center ${className}`}
    >
      <Image
        src="/bitenbyte-logotype.png"
        alt=""
        width={size === "large" ? 64 : 52}
        height={size === "large" ? 64 : 52}
        sizes="64px"
        className={`${size === "large" ? "size-16" : "size-[52px]"} object-contain transition-transform group-hover:scale-[1.03] group-focus-visible:scale-[1.03]`}
        priority
      />
    </Link>
  );
}
