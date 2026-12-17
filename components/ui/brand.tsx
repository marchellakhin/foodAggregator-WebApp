import Link from "next/link";
import Image from "next/image";

interface BrandProps {
  href?: string | null;
  size?: "small" | "large";
  className?: string;
}

export default function Brand({
  className = "",
  href = "/",
  size = "small",
}: BrandProps) {
  const image = (
    <Image
      src="/bitenbyte-logotype.png"
      alt="Bite N Byte"
      width={size === "large" ? 64 : 52}
      height={size === "large" ? 64 : 52}
      sizes="64px"
      className={`${size === "large" ? "size-16" : "size-[52px]"} object-contain`}
      priority
    />
  );

  return href === null ? (
    <span aria-label="Bite N Byte" className={`inline-flex w-fit items-center ${className}`}>{image}</span>
  ) : (
    <Link
      href={href}
      aria-label="Bite N Byte, halaman utama"
      className={`group inline-flex w-fit items-center ${className}`}
    >
      {image}
    </Link>
  );
}
