import { Suspense } from "react";
import LoadingState from "@/components/ui/loading-state";
import VerificationForm from "@/features/auth/components/verification-form";

interface VerifyEmailPageProps {
  searchParams: Promise<{ email?: string | string[] }>;
}

export default function VerifyEmailPage({ searchParams }: VerifyEmailPageProps) {
  return (
    <Suspense fallback={<LoadingState label="Menyiapkan verifikasi..." />}>
      <VerificationContent searchParams={searchParams} />
    </Suspense>
  );
}

async function VerificationContent({
  searchParams,
}: VerifyEmailPageProps) {
  const { email } = await searchParams;

  return (
    <VerificationForm initialEmail={typeof email === "string" ? email : ""} />
  );
}
