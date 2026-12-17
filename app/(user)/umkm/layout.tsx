import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser, getUserRole } from "@/lib/auth";

export default async function UmkmLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/login?next=%2Fumkm");
  const role = await getUserRole(user.id);
  if (role !== "user") redirect(role === "admin" ? "/admin" : "/access-denied?from=umkm");
  return children;
}
