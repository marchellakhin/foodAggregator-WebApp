import { Suspense } from "react";
import type { ReactNode } from "react";
import { io } from "next/cache";
import AdminHeader from "@/components/layout/admin-header";
import AdminSidebar from "@/components/layout/admin-sidebar";
import { getCurrentUser, getUserRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import LoadingState from "@/components/ui/loading-state";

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
        <AdminHeader />
        <main className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
