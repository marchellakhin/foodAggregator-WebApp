import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import Brand from "@/components/ui/brand";

export default function LandingExperience() {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Brand href="/" size="large" />
        <Link
          href="/auth/login"
          className="inline-flex min-h-9 items-center rounded-full border border-bite-border bg-white px-4 text-sm font-semibold text-bite-ink transition-colors hover:bg-bite-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato"
        >
          Masuk
        </Link>
      </header>

      <main className="mx-auto flex min-h-[calc(100svh-76px)] max-w-7xl items-center px-5 pb-16 pt-8 sm:px-8 lg:px-12">
        <section className="grid w-full items-center gap-8 sm:gap-12 lg:grid-cols-[0.85fr_1fr] lg:gap-20">
          <div className="relative mx-auto aspect-square w-full max-w-[min(76vw,27rem)] lg:max-w-none">
            <Image
              src="/bitenbyte-brandmark.png"
              alt=""
              fill
              priority
              sizes="(max-width: 1023px) 76vw, 42vw"
              className="object-contain"
            />
          </div>

          <div className="mx-auto max-w-2xl text-center lg:mx-0 lg:text-left">
            <p className="text-sm font-semibold tracking-wide text-bite-tomato">
              WHERE BITE MEETS BYTE
            </p>
            <h1 className="mt-5 text-4xl font-extrabold leading-[1.04] tracking-[-0.055em] text-bite-ink sm:text-6xl lg:text-7xl">
              Pilih enaknya. Bandingkan harganya.
            </h1>
            <p className="mx-auto mt-6 max-w-lg text-base leading-7 text-bite-muted sm:text-lg sm:leading-8 lg:mx-0">
              Temukan restoran dan lihat perbandingan harga menu GoFood dan
              GrabFood sebelum melanjutkan ke aplikasi pilihanmu.
            </p>
            <Link
              href="/explore"
              className="mt-8 inline-flex min-h-9 items-center gap-2 rounded-lg bg-bite-tomato px-4 text-xs font-bold text-white transition-colors hover:bg-bite-tomato-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-ink focus-visible:ring-offset-2"
            >
              Explore Menu
              <ArrowRight aria-hidden="true" size={17} />
            </Link>
            <p className="mt-5 text-sm text-bite-muted">
              Perbandingan saja. Pemesanan dilakukan di aplikasi layanan
              pengantaran.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
