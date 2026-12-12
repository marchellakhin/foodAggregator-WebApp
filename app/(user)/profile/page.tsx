import Link from "next/link";
import {
  ArrowUpRight,
  Bell,
  ChevronRight,
  CircleUserRound,
  LockKeyhole,
} from "lucide-react";
import Badge from "@/components/ui/badge";
import Card from "@/components/ui/card";
import { profileService } from "@/features/profile/services";

const accountSections = [
  {
    icon: CircleUserRound,
    title: "Informasi akun",
    description: "Nama dan detail profil dasar",
    status: "Pratinjau",
  },
  {
    icon: LockKeyhole,
    title: "Keamanan akun",
    description: "Pengaturan kata sandi dan akses",
    status: "Belum tersedia",
  },
  {
    icon: Bell,
    title: "Preferensi notifikasi",
    description: "Atur pengingat dan pembaruan",
    status: "Belum tersedia",
  },
];

export default async function ProfilePage() {
  const profile = await profileService.getProfileOverview();

  return (
    <section className="mx-auto max-w-5xl">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground sm:text-3xl">
            Profil
          </h1>
          <p className="mt-1 text-sm text-rasora-muted">
            Informasi akun pengguna Rasora
          </p>
        </div>
        <Badge variant="neutral">Data simulasi</Badge>
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
        <Card className="flex flex-col justify-between p-6 sm:p-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-rasora-muted">
              {profile.accountLabel}
            </p>
            <div className="mt-6 flex items-center gap-4">
              <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-rasora-red text-base font-bold text-white">
                {profile.initials}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold text-foreground">
                  {profile.displayName}
                </h2>
                <p className="mt-0.5 truncate text-sm text-rasora-muted">
                  {profile.email}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-7 border-t border-rasora-border pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="text-rasora-muted">Status akun</span>
              <span className="rounded-full border border-rasora-border bg-rasora-surface px-3 py-1 font-medium text-foreground">
                {profile.memberSince}
              </span>
            </div>
            <p className="mt-3 text-xs leading-5 text-rasora-muted">
              Halaman ini menampilkan data profil contoh untuk Sprint 1 dan
              belum terhubung ke backend.
            </p>
          </div>
        </Card>

        <Card className="overflow-hidden p-0 sm:p-0">
          <div className="border-b border-rasora-border px-5 py-4 sm:px-6">
            <h2 className="text-base font-semibold text-foreground">
              Pengaturan akun
            </h2>
          </div>
          <ul className="divide-y divide-rasora-border">
            {accountSections.map((item) => {
              const Icon = item.icon;

              return (
                <li
                  key={item.title}
                  className="flex items-center gap-3.5 px-5 py-4 sm:px-6"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-rasora-orange-soft text-rasora-red">
                    <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-foreground">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-rasora-muted">
                      {item.description}
                    </p>
                  </div>
                  <span className="hidden text-xs font-medium text-rasora-muted sm:inline">
                    {item.status}
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="shrink-0 text-rasora-muted"
                    size={16}
                  />
                </li>
              );
            })}
          </ul>
          <div className="border-t border-rasora-border bg-rasora-surface/70 px-5 py-3.5 sm:px-6">
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rasora-red transition-colors hover:text-rasora-red-hover"
            >
              Buka halaman masuk
              <ArrowUpRight aria-hidden="true" size={14} />
            </Link>
          </div>
        </Card>
      </div>

      <p className="mt-5 text-center text-xs text-rasora-muted">
        Fitur favorit, riwayat, dan pengelolaan alamat belum termasuk dalam
        Sprint 1.
      </p>
    </section>
  );
}
