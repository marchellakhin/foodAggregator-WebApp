import { Suspense } from "react";
import type { ReactNode } from "react";
import { io } from "next/cache";
import AdminSidebar from "@/components/layout/admin-sidebar";
import { getCurrentUser, getUserRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import LoadingState from "@/components/ui/loading-state";
import Link from "next/link";
import { LayoutDashboard } from "lucide-react";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<LoadingState label="Memeriksa akses admin..." />}>
      <AuthorizedAdminLayout>{children}</AuthorizedAdminLayout>
    </Suspense>
  );
}

async function AuthorizedAdminLayout({ children }: { children: ReactNode }) {
  await io();
  const user = await getCurrentUser();
  if (!user) redirect("/auth/login?next=%2Fadmin");

  const role = await getUserRole(user.id);
  if (role !== "admin") redirect("/access-denied?from=admin");

  return (
    <div className="min-h-screen bg-background md:flex">
      <AdminSidebar />
      <div className="min-w-0 flex-1">
        <main className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
      <Link href="/admin" aria-label="Back to dashboard" title="Back to dashboard" className="fixed bottom-24 right-5 z-[70] flex size-12 items-center justify-center rounded-full bg-bite-tomato text-white shadow-lg transition hover:bg-bite-tomato-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-ink md:bottom-7 md:right-7"><LayoutDashboard size={20}/></Link>
    </div>
  );
}
