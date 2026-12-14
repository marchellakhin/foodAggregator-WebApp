import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import Card from "@/components/ui/card";

const areas = [
  { href: "/admin/restaurants", label: "Restoran", description: "Katalog restoran" },
  { href: "/admin/menus", label: "Menu", description: "Produk dan harga" },
  { href: "/admin/submissions", label: "Pengajuan", description: "Pengajuan UMKM" },
  { href: "/admin/promotions", label: "Promosi", description: "Penayangan promosi" },
  { href: "/admin/notifications", label: "Notifikasi", description: "Pembaruan operasional" },
];

export default function AdminDashboardPage() {
  return (
    <section className="mx-auto max-w-6xl space-y-7">
      <div>
        <p className="text-sm font-semibold text-bite-tomato">Ruang kerja admin</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-[-0.04em] text-bite-ink">
          Ringkasan
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-bite-muted">
          Bagian administrasi sudah memiliki navigasi Sprint 1. Data ringkasan
          belum ditampilkan karena endpoint statistik belum tersedia.
        </p>
      </div>

      <Card className="p-5 sm:p-7">
        <h2 className="text-lg font-bold text-bite-ink">Bagian admin</h2>
        <ul className="mt-4 divide-y divide-bite-border">
          {areas.map((area) => (
            <li key={area.href}>
              <Link
                className="flex min-h-14 items-center gap-4 py-3 text-bite-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato"
                href={area.href}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{area.label}</span>
                  <span className="mt-0.5 block text-xs text-bite-muted">{area.description}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-bite-tomato">
                  Buka <ArrowUpRight aria-hidden="true" size={14} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
