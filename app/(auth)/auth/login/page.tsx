import { Suspense } from "react";
import LoginForm from "@/features/auth/components/login-form";
import LoadingState from "@/components/ui/loading-state";

interface LoginPageProps {
  searchParams: Promise<{ error?: string | string[] }>;
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <Suspense fallback={<LoadingState label="Menyiapkan halaman masuk..." />}>
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginContent({ searchParams }: LoginPageProps) {
  const { error } = await searchParams;
  return <LoginForm oauthError={typeof error === "string" ? error : undefined} />;
}
