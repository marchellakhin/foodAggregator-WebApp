import { Suspense } from "react";
import type { ReactNode } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import LoadingState from "@/components/ui/loading-state";
import { getCurrentUser, getUserRole } from "@/lib/auth";

export default function UmkmLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<LoadingState label="Memeriksa akses UMKM..." />}>
      <AuthorizedUmkmLayout>{children}</AuthorizedUmkmLayout>
    </Suspense>
  );
}

async function AuthorizedUmkmLayout({ children }: { children: ReactNode }) {
  // Auth and role checks use request-time Supabase calls. Keep them outside
  // the prerendered shell, matching the admin layout's Cache Components flow.
  await io();

  const user = await getCurrentUser();
  if (!user) redirect("/auth/login?next=%2Fumkm");

  const role = await getUserRole(user.id);
  if (role !== "user") {
    redirect(role === "admin" ? "/admin" : "/access-denied?from=umkm");
  }

  return children;
}
