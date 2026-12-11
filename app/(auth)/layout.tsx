import type { ReactNode } from "react";
import Brand from "@/components/ui/brand";
import FoodPhoto from "@/components/ui/food-photo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-2">
      <aside className="hidden flex-col justify-between border-r border-rasora-border bg-rasora-surface p-10 lg:flex xl:p-14">
        <Brand href="/" size="large" />

        <div className="my-auto max-w-md space-y-6 py-8">
          <h2 className="text-3xl font-bold leading-tight tracking-[-0.03em] text-foreground">
            Temukan restoran dan bandingkan harga menu sebelum memesan.
          </h2>
          <p className="text-sm leading-6 text-rasora-muted">
            Lihat pilihan menu dari berbagai restoran beserta perbandingan harga
            GoFood dan GrabFood dalam satu tempat.
          </p>

          <div className="overflow-hidden rounded-[22px] border border-rasora-border/80 bg-white p-3 shadow-[0_12px_32px_rgba(31,26,23,0.08)]">
            <div className="relative h-56 overflow-hidden rounded-2xl bg-rasora-surface">
              <FoodPhoto
                alt="Hidangan restoran di Rasora"
                className="absolute inset-0"
                imageUrl="https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=1000&q=85"
                position="center"
              />
            </div>
            <div className="flex items-center justify-between px-2 pt-3 text-xs text-rasora-muted">
              <span className="font-semibold text-foreground">Dapur Pagi</span>
              <span>GoFood & GrabFood</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-rasora-muted">
          Rasora tidak memproses checkout atau pembayaran.
        </p>
      </aside>

      <main className="flex min-h-screen flex-col items-center justify-center px-4 py-10 sm:px-6 lg:px-10">
        <div className="w-full max-w-[420px]">
          <div className="mb-6 flex flex-col items-center text-center lg:hidden">
            <Brand href="/" size="large" />
            <p className="mt-2 text-sm text-rasora-muted">
              Temukan restoran dan bandingkan harga menu.
            </p>
          </div>

          {children}

          <p className="mt-6 text-center text-xs leading-5 text-rasora-muted lg:hidden">
            Rasora hanya menampilkan perbandingan harga. Pemesanan tetap
            dilakukan di platform tujuan.
          </p>
        </div>
      </main>
    </div>
  );
}
