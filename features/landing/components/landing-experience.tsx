import Link from "next/link";
import {
  ArrowRight,
  Check,
  Compass,
  ExternalLink,
  MapPin,
  Scale,
  Star,
} from "lucide-react";
import Brand from "@/components/ui/brand";
import FoodPhoto from "@/components/ui/food-photo";
import PlatformPriceComparison from "@/components/ui/platform-price-comparison";

const features = [
  {
    icon: Compass,
    title: "Temukan restoran lebih cepat",
    description:
      "Jelajahi daftar restoran berdasarkan kategori dan lihat menu yang tersedia dalam satu katalog.",
  },
  {
    icon: Scale,
    title: "Bandingkan harga GoFood & GrabFood",
    description:
      "Lihat harga kedua platform berdampingan pada setiap menu sebelum menentukan pilihan.",
  },
  {
    icon: ExternalLink,
    title: "Pesan langsung di platform pilihanmu",
    description:
      "Rasora tidak memproses checkout atau pembayaran. Pemesanan tetap dilakukan di GoFood atau GrabFood.",
  },
];

const steps = [
  {
    number: "01",
    title: "Pilih restoran",
    description:
      "Temukan restoran yang sesuai dengan selera dari katalog Rasora.",
  },
  {
    number: "02",
    title: "Cek daftar menu",
    description:
      "Buka restoran untuk melihat menu lengkap beserta harga GoFood dan GrabFood.",
  },
  {
    number: "03",
    title: "Pesan di aplikasi pilihanmu",
    description:
      "Pilih platform dengan harga terbaik dan lanjutkan pemesanan di sana.",
  },
];

export default function LandingExperience() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-rasora-border/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-5 px-4 sm:px-6 lg:px-8">
          <Brand href="/" size="large" />
          <nav
            aria-label="Navigasi landing page"
            className="hidden items-center gap-8 text-sm font-medium text-rasora-muted md:flex"
          >
            <a
              className="transition-colors hover:text-foreground"
              href="#keunggulan"
            >
              Keunggulan
            </a>
            <a
              className="transition-colors hover:text-foreground"
              href="#cara-kerja"
            >
              Cara kerja
            </a>
          </nav>
          <div className="flex items-center gap-2.5">
            <Link
              className="hidden min-h-9 items-center rounded-full border border-rasora-border bg-white px-4 text-sm font-semibold text-foreground transition-colors hover:bg-rasora-surface sm:inline-flex"
              href="/auth/login"
            >
              Masuk
            </Link>
            <Link
              className="group inline-flex min-h-9 items-center gap-2 rounded-full bg-rasora-red px-4 text-sm font-semibold text-white transition-colors hover:bg-rasora-red-hover"
              href="/explore"
            >
              Jelajahi
              <ArrowRight
                aria-hidden="true"
                className="transition-transform motion-reduce:transition-none group-hover:translate-x-0.5"
                size={15}
              />
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="bg-background">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-20">
            <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
              <div className="max-w-xl rise-in">
                <h1 className="text-3xl font-bold leading-[1.12] tracking-[-0.03em] text-foreground sm:text-5xl lg:text-[3.25rem]">
                  Temukan restoran. Bandingkan harga GoFood dan GrabFood.
                </h1>
                <p className="mt-5 max-w-lg text-base leading-7 text-rasora-muted">
                  Pilih restoran, cek daftar menunya, dan lihat perbedaan harga
                  antara GoFood dan GrabFood sebelum kamu memesan.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    className="group inline-flex min-h-12 items-center gap-2.5 rounded-xl bg-rasora-red px-6 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-rasora-red-hover"
                    href="/explore"
                  >
                    Jelajahi Restoran
                    <ArrowRight
                      aria-hidden="true"
                      className="transition-transform motion-reduce:transition-none group-hover:translate-x-0.5"
                      size={17}
                    />
                  </Link>
                  <a
                    className="inline-flex min-h-12 items-center rounded-xl border border-rasora-border bg-white px-5 text-sm font-semibold text-foreground transition-colors hover:bg-rasora-surface"
                    href="#cara-kerja"
                  >
                    Lihat cara kerja
                  </a>
                </div>

                <div className="mt-7 flex items-start gap-2.5 border-t border-rasora-border pt-5 text-xs leading-5 text-rasora-muted sm:items-center">
                  <Check
                    aria-hidden="true"
                    className="mt-0.5 shrink-0 text-rasora-red sm:mt-0"
                    size={16}
                    strokeWidth={2.2}
                  />
                  <span>
                    Tanpa checkout atau pembayaran di Rasora. Pemesanan tetap
                    dilakukan di GoFood atau GrabFood.
                  </span>
                </div>
              </div>

              <div className="rise-in-delay">
                <div className="overflow-hidden rounded-[22px] border border-rasora-border/80 bg-white shadow-[0_14px_40px_rgba(31,26,23,0.08)]">
                  <div className="relative h-52 sm:h-56">
                    <FoodPhoto
                      alt="Contoh menu restoran di Rasora"
                      className="absolute inset-0"
                      imageUrl="https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=1200&q=85"
                      position="center"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
                    <span className="absolute left-4 top-4 rounded-full bg-rasora-ink/85 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                      Contoh menu restoran
                    </span>
                    <div className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-2">
                      <div className="min-w-0 text-white">
                        <h2 className="truncate text-lg font-bold tracking-tight">
                          Ayam Panggang Sambal Matah
                        </h2>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-white/85">
                          <MapPin aria-hidden="true" size={12} />
                          <span>Dapur Pagi · 1,2 km</span>
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-foreground shadow-xs">
                        <Star
                          aria-hidden="true"
                          className="fill-rasora-gold text-rasora-gold"
                          size={13}
                        />
                        4,8
                      </span>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5">
                    <PlatformPriceComparison
                      prices={{
                        grabfood: {
                          price: "Rp29.500",
                          isCheapest: true,
                          note: "Hemat Rp2.500",
                          subNote: "Ongkir Rp4.000",
                        },
                        gofood: {
                          price: "Rp32.000",
                          strikethrough: true,
                          note: "Harga normal",
                          subNote: "Ongkir Rp6.000",
                        },
                        actionLabel: "Pratinjau GrabFood (Rp29.500)",
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="keunggulan"
          className="border-y border-rasora-border bg-white py-14 sm:py-18"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-bold tracking-[-0.025em] text-foreground sm:text-3xl">
                Kenapa menggunakan Rasora
              </h2>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {features.map((feature) => {
                const Icon = feature.icon;

                return (
                  <article
                    key={feature.title}
                    className="rounded-[20px] border border-rasora-border/80 bg-background p-6"
                  >
                    <div className="flex size-10 items-center justify-center rounded-xl bg-rasora-orange-soft text-rasora-red">
                      <Icon aria-hidden="true" size={20} strokeWidth={1.8} />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-foreground">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-rasora-muted">
                      {feature.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="cara-kerja" className="bg-background py-14 sm:py-18">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-bold tracking-[-0.025em] text-foreground sm:text-3xl">
                Cara kerja
              </h2>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {steps.map((step) => (
                <article
                  key={step.number}
                  className="rounded-[20px] border border-rasora-border/80 bg-white p-6 shadow-[0_2px_12px_rgba(31,26,23,0.04)]"
                >
                  <span className="text-xs font-bold tracking-wider text-rasora-orange">
                    {step.number}
                  </span>
                  <h3 className="mt-3 text-base font-semibold text-foreground">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-rasora-muted">
                    {step.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-background pb-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col items-start justify-between gap-6 rounded-[22px] border border-rasora-border/80 bg-white p-6 shadow-[0_4px_20px_rgba(31,26,23,0.05)] sm:flex-row sm:items-center sm:p-10">
              <div className="max-w-xl">
                <h2 className="text-2xl font-bold tracking-[-0.02em] text-foreground">
                  Lihat daftar restoran di Rasora
                </h2>
                <p className="mt-2 text-sm leading-6 text-rasora-muted">
                  Pilih restoran dan bandingkan harga menunya di GoFood dan
                  GrabFood.
                </p>
              </div>
              <Link
                className="group inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-rasora-red px-5 text-sm font-semibold text-white transition-colors hover:bg-rasora-red-hover"
                href="/explore"
              >
                Buka Explore
                <ArrowRight
                  aria-hidden="true"
                  className="transition-transform motion-reduce:transition-none group-hover:translate-x-0.5"
                  size={16}
                />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-rasora-border bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Brand href="/" />
            <span className="hidden h-4 w-px bg-rasora-border sm:block" />
            <p className="text-xs text-rasora-muted">
              Temukan restoran dan bandingkan harga menu GoFood & GrabFood.
            </p>
          </div>
          <p className="text-xs text-rasora-muted">
            Rasora bukan layanan checkout. Pemesanan dilakukan di platform
            terkait.
          </p>
        </div>
      </footer>
    </div>
  );
}
