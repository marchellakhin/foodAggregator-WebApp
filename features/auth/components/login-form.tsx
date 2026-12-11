"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import { authService } from "@/features/auth/services";
import type { AuthServiceResult } from "@/features/auth/services/auth-service";
import { validateEmail, validatePassword } from "@/lib/validation/auth";

interface LoginErrors {
  email?: string;
  password?: string;
}

export default function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<LoginErrors>({});
  const [result, setResult] = useState<AuthServiceResult>();
  const [googleNotice, setGoogleNotice] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = {
      email: validateEmail(email),
      password: validatePassword(password),
    };

    setErrors(nextErrors);
    setResult(undefined);
    setGoogleNotice(undefined);

    if (nextErrors.email || nextErrors.password) {
      return;
    }

    setIsSubmitting(true);
    try {
      setResult(await authService.login({ email, password }));
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleGoogleSignInPreview() {
    setResult(undefined);
    setGoogleNotice(
      "Masuk dengan Google belum tersedia pada Sprint 1. Silakan gunakan akun demo email dan password.",
    );
  }

  return (
    <Card className="p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Masuk ke Rasora
        </h1>
        <p className="mt-1.5 text-sm leading-6 text-rasora-muted">
          Masuk dengan akun simulasi untuk mencoba alur autentikasi.
        </p>
      </div>

      <Alert className="mb-5 text-xs leading-5" variant="info">
        Akun demo: <strong>demo@rasora.test</strong> · Password:{" "}
        <strong>Rasora123!</strong>
      </Alert>

      {result ? (
        <Alert className="mb-5" variant={result.success ? "success" : "error"}>
          {result.message}
        </Alert>
      ) : null}

      {googleNotice ? (
        <Alert className="mb-5" variant="info">
          {googleNotice}
        </Alert>
      ) : null}

      <form className="space-y-4" noValidate onSubmit={handleSubmit}>
        <Input
          autoComplete="username"
          enterKeyHint="next"
          error={errors.email}
          id="login-email"
          label="Email"
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="nama@email.com"
          required
          spellCheck={false}
          type="email"
          value={email}
        />
        <Input
          autoComplete="current-password"
          enterKeyHint="done"
          error={errors.password}
          id="login-password"
          label="Password"
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Masukkan password"
          required
          type="password"
          value={password}
        />
        <div className="pt-1">
          <Button className="w-full" isLoading={isSubmitting} type="submit">
            Masuk
          </Button>
        </div>
      </form>

      <div className="my-5 flex items-center gap-3" role="separator">
        <span className="h-px flex-1 bg-rasora-border" />
        <span className="text-xs font-medium text-rasora-muted">atau</span>
        <span className="h-px flex-1 bg-rasora-border" />
      </div>

      <Button
        className="w-full"
        onClick={handleGoogleSignInPreview}
        type="button"
        variant="secondary"
      >
        <Image
          src="/logos/google.png"
          alt=""
          width={18}
          height={18}
          className="size-[18px] shrink-0 object-contain"
        />
        Masuk dengan Google
      </Button>

      <p className="mt-6 text-center text-sm text-rasora-muted">
        Belum punya akun?{" "}
        <Link
          className="font-semibold text-rasora-red hover:underline"
          href="/auth/register"
        >
          Daftar sekarang
        </Link>
      </p>
    </Card>
  );
}
