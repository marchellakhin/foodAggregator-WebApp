import { Suspense } from "react";
import LoginForm from "@/features/auth/components/login-form";
import LoadingState from "@/components/ui/loading-state";
import { getSafeRedirectPath } from "@/lib/auth/url";

interface LoginPageProps {
  searchParams: Promise<{ error?: string | string[]; next?: string | string[] }>;
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <Suspense fallback={<LoadingState label="Menyiapkan halaman masuk..." />}>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginContent({ searchParams }: LoginPageProps) {
  const { error, next } = await searchParams;
  const requestedNext = typeof next === "string" ? next : undefined;
  const safeNext = requestedNext
    ? getSafeRedirectPath(requestedNext, "/explore")
    : undefined;
  const nextPath = safeNext?.startsWith("/auth/") ? "/explore" : safeNext;

  return (
    <LoginForm
      oauthError={typeof error === "string" ? error : undefined}
      nextPath={nextPath}
    />
  );
}
