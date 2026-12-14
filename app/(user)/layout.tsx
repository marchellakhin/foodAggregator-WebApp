import { Suspense } from "react";
import type { ReactNode } from "react";
import UserBottomNavigation from "@/components/layout/user-bottom-navigation";
import UserHeader from "@/components/layout/user-header";

export default function UserLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <Suspense fallback={<div aria-hidden="true" className="h-[68px]" />}>
        <UserHeader />
      </Suspense>
      <main className="mx-auto w-full max-w-7xl px-4 pb-28 pt-8 sm:px-6 md:pb-12 lg:px-8">
        {children}
      </main>
      <Suspense fallback={null}>
        <UserBottomNavigation />
      </Suspense>
    </div>
  );
}
