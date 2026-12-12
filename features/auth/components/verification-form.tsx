"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import { authService } from "@/features/auth/services";
import type { AuthServiceResult } from "@/features/auth/services/auth-service";
import { validateEmail } from "@/lib/validation/auth";

interface VerificationFormProps {
  initialEmail?: string;
}

export default function VerificationForm({
  initialEmail = "",
}: VerificationFormProps) {
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<AuthServiceResult>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextError = validateEmail(email);
    setError(nextError);
    setResult(undefined);

    if (nextError) {
      return;
    }

    setIsSubmitting(true);
    try {
      setResult(await authService.requestVerification({ email }));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Verifikasi Email
        </h1>
        <p className="mt-1.5 text-sm leading-6 text-rasora-muted">
          Masukkan email terdaftar untuk menguji simulasi pengiriman tautan
          verifikasi.
        </p>
      </div>

      {result ? (
        <Alert className="mb-5" variant={result.success ? "success" : "error"}>
          {result.message}
        </Alert>
      ) : null}

      <form className="space-y-4" noValidate onSubmit={handleSubmit}>
        <Input
          autoComplete="username"
          enterKeyHint="done"
          error={error}
          id="verification-email"
          label="Email"
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="nama@email.com"
          required
          spellCheck={false}
          type="email"
          value={email}
        />
        <div className="pt-1">
          <Button className="w-full" isLoading={isSubmitting} type="submit">
            Kirim Simulasi Verifikasi
          </Button>
        </div>
      </form>

      <p className="mt-6 text-center text-sm text-rasora-muted">
        Kembali ke{" "}
        <Link
          className="font-semibold text-rasora-red hover:underline"
          href="/auth/login"
        >
          halaman masuk
        </Link>
      </p>
    </Card>
  );
}
