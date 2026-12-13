import { Suspense } from "react";
import { redirect } from "next/navigation";
import { BadgeCheck, Clock3, Heart, MapPin, UserRound } from "lucide-react";
import Card from "@/components/ui/card";
import LogoutButton from "@/components/layout/logout-button";
import LoadingState from "@/components/ui/loading-state";
import { getProfileOverview } from "@/features/profile/services";

export default function ProfilePage() {
  return (
    <Suspense fallback={<LoadingState label="Memuat profil..." />}>
      <ProfileContent />
    </Suspense>
  );
}

async function ProfileContent() {
  const profile = await getProfileOverview();
  if (!profile) redirect("/auth/login?next=%2Fprofile");

  const accountSections = [
    { icon: UserRound, title: "Informasi akun", status: "Dari sesi Supabase" },
    { icon: MapPin, title: "Alamat", status: "Belum tersedia di Sprint 1" },
    { icon: Heart, title: "Favorit", status: "Belum tersedia di Sprint 1" },
    { icon: Clock3, title: "Riwayat aktivitas", status: "Belum tersedia di Sprint 1" },
  ];

  return (
    <section className="mx-auto max-w-4xl">
      <div className="mb-7">
        <p className="text-sm font-semibold text-bite-tomato">Akunmu</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-[-0.04em] text-bite-ink">
          Profil
        </h1>
      </div>

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <Card className="p-6 sm:p-7">
          <div className="flex items-center gap-4">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-bite-tomato text-lg font-bold text-white">
              {profile.initials}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-bite-ink">
                {profile.displayName}
              </h2>
              <p className="truncate text-sm text-bite-muted">{profile.email}</p>
            </div>
          </div>

          <dl className="mt-7 space-y-3 border-t border-bite-border pt-5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-bite-muted">Akun</dt>
              <dd className="font-semibold text-bite-ink">{profile.accountLabel}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-bite-muted">Bergabung</dt>
              <dd className="font-semibold text-bite-ink">{profile.memberSince}</dd>
            </div>
          </dl>

          <LogoutButton className="mt-6" />
        </Card>

        <Card className="overflow-hidden p-0 sm:p-0">
          <div className="border-b border-bite-border px-5 py-4 sm:px-6">
            <h2 className="text-base font-bold text-bite-ink">Ruang personal</h2>
            <p className="mt-1 text-sm text-bite-muted">
              Informasi akunmu sudah terhubung ke sesi.
            </p>
          </div>
          <ul className="divide-y divide-bite-border">
            {accountSections.map(({ icon: Icon, title, status }) => (
              <li key={title} className="flex items-center gap-3.5 px-5 py-4 sm:px-6">
                <Icon aria-hidden="true" className="shrink-0 text-bite-tomato" size={18} />
                <span className="min-w-0 flex-1 text-sm font-semibold text-bite-ink">
                  {title}
                </span>
                <span className="text-right text-xs text-bite-muted">{status}</span>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-2 border-t border-bite-border bg-bite-surface/60 px-5 py-3.5 text-xs leading-5 text-bite-muted sm:px-6">
            <BadgeCheck aria-hidden="true" className="shrink-0 text-bite-green" size={16} />
            Sesi dan identitas akun dibaca dari backend.
          </div>
        </Card>
      </div>
    </section>
  );
}
