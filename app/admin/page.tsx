import { ArrowUpRight, Info } from "lucide-react";
import Badge from "@/components/ui/badge";
import Card from "@/components/ui/card";
import { adminDashboardService } from "@/features/admin-dashboard/services";

export default async function AdminDashboardPage() {
  const overview = await adminDashboardService.getOverview();

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground sm:text-3xl">
            Ringkasan Katalog Rasora
          </h1>
          <p className="mt-1.5 max-w-xl text-sm leading-6 text-rasora-muted">
            Tampilan awal ruang kerja admin untuk memantau data restoran dan
            perbandingan harga GoFood & GrabFood.
          </p>
        </div>
        <Badge variant="neutral">Data simulasi · Sprint 1</Badge>
      </div>

      <section aria-labelledby="metric-title">
        <Card className="overflow-hidden p-0 sm:p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rasora-border px-5 py-4 sm:px-6">
            <h2
              id="metric-title"
              className="text-base font-semibold text-foreground"
            >
              Ringkasan data pratinjau
            </h2>
            <span className="text-xs text-rasora-muted">
              Angka statis dari mock service
            </span>
          </div>
          <div className="grid sm:grid-cols-3">
            {overview.metrics.map((metric, index) => (
              <div
                key={metric.id}
                className={`relative px-5 py-5 sm:px-6 sm:py-6 ${
                  index > 0
                    ? "border-t border-rasora-border sm:border-l sm:border-t-0"
                    : ""
                }`}
              >
                <p className="text-xs font-medium text-rasora-muted">
                  {metric.label}
                </p>
                <p className="mt-2.5 text-3xl font-bold tabular-nums tracking-tight text-foreground">
                  {metric.value}
                </p>
                <p className="mt-1.5 text-xs text-rasora-muted">
                  {metric.note}
                </p>
                <ArrowUpRight
                  aria-hidden="true"
                  className="absolute right-5 top-5 text-rasora-muted/60 sm:right-6 sm:top-6"
                  size={16}
                />
              </div>
            ))}
          </div>
        </Card>
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <Card className="flex flex-col justify-between p-6">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Struktur dasar panel admin
            </h2>
            <p className="mt-2 text-sm leading-6 text-rasora-muted">
              Halaman ini hanya menampilkan kerangka visual dan angka simulasi.
              Fitur pengelolaan data restoran, menu, dan harga antarplatform
              akan ditambahkan pada sprint selanjutnya.
            </p>
          </div>
          <div className="mt-6 flex items-center gap-2 border-t border-rasora-border pt-4 text-xs text-rasora-muted">
            <Info
              aria-hidden="true"
              className="shrink-0 text-rasora-red"
              size={15}
            />
            <span>Belum terhubung ke database atau API produksi.</span>
          </div>
        </Card>

        <Card className="bg-rasora-surface/75 p-6">
          <h2 className="text-lg font-semibold text-foreground">
            Area yang disiapkan
          </h2>
          <ul className="mt-4 divide-y divide-rasora-border">
            {overview.focusAreas.map((area, index) => (
              <li
                key={area}
                className="flex items-center gap-3 py-3 text-sm font-medium text-foreground"
              >
                <span className="text-xs font-semibold tabular-nums text-rasora-orange">
                  0{index + 1}
                </span>
                <span>{area}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-5 text-rasora-muted">
            Tindakan CRUD belum tersedia di Sprint 1.
          </p>
        </Card>
      </section>
    </section>
  );
}
