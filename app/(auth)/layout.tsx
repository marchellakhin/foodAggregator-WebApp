import type { ReactNode } from "react";
import Brand from "@/components/ui/brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh bg-background lg:grid lg:grid-cols-[0.9fr_1.1fr]">
      <aside className="hidden flex-col justify-between bg-bite-surface px-10 py-9 lg:flex xl:px-16">
        <Brand href="/" size="large" />
        <div className="my-auto max-w-lg py-16">
          <p className="text-sm font-semibold text-bite-tomato">WHERE BITE MEETS BYTE</p>
          <h2 className="mt-5 text-4xl font-extrabold leading-tight tracking-[-0.04em] text-bite-ink">
            Find the right dish, then compare your options.
          </h2>
          <p className="mt-5 max-w-md text-base leading-7 text-bite-muted">
            Bite N Byte helps you compare restaurant details and menu prices on
            GoFood dan GrabFood before opening the delivery app.
          </p>
        </div>
        <p className="max-w-sm text-xs leading-5 text-bite-muted">
          Bite N Byte does not process food orders or payments.
        </p>
      </aside>

      <main className="flex min-h-svh flex-col items-center justify-center px-4 py-9 sm:px-6 lg:px-10">
        <div className="w-full max-w-[440px]">
          <div className="mb-8 flex flex-col items-center text-center lg:hidden">
            <Brand href="/" size="large" />
            <p className="mt-2 text-sm text-bite-muted">WHERE BITE MEETS BYTE</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
