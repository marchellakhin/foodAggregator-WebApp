"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import { authService } from "@/features/auth/services";
import type { AuthServiceResult } from "@/features/auth/services/auth-service";
import { validateEmail, validatePassword } from "@/lib/validation/auth";

const rememberedEmailKey = "bite-n-byte:remembered-email";

interface LoginErrors {
  email?: string;
  password?: string;
}

export default function LoginForm({
  oauthError,
  nextPath,
}: {
  oauthError?: string;
  nextPath?: string;
}) {
  const router = useRouter();
  const backHref =
    nextPath &&
    (nextPath === "/explore" ||
      nextPath.startsWith("/explore/") ||
      nextPath.startsWith("/explore?"))
      ? nextPath
      : "/explore";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberEmail, setRememberEmail] = useState(false);
  const [errors, setErrors] = useState<LoginErrors>({});
  const [result, setResult] = useState<AuthServiceResult>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const savedEmail = window.localStorage.getItem(rememberedEmailKey);
        if (savedEmail) {
          setEmail(savedEmail);
          setRememberEmail(true);
        }
      } catch {
        // Private browsing may disable local storage; login still works.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = {
      email: validateEmail(email),
      password: validatePassword(password),
    };
    setErrors(nextErrors);
    setResult(undefined);
    if (nextErrors.email || nextErrors.password) return;

    setIsSubmitting(true);
    const response = await authService.login({ email, password });
    setResult(response);
    setIsSubmitting(false);

    if (response.success) {
      try {
        if (rememberEmail) {
          window.localStorage.setItem(rememberedEmailKey, email.trim());
        } else {
          window.localStorage.removeItem(rememberedEmailKey);
        }
      } catch {
        // Remember email is optional and never stores credentials.
      }
      if (response.role) {
        const roleHome = response.role === "admin" ? "/admin" : "/explore";
        const destination =
          nextPath &&
          !(response.role !== "admin" && nextPath.startsWith("/admin"))
            ? nextPath
            : roleHome;
        router.replace(destination);
        router.refresh();
      }
    }
  }

  const needsVerification = !result?.success && result?.code === "EMAIL_NOT_VERIFIED";

  return (
    <Card className="p-6 sm:p-8">
      <Link
        href={backHref}
        replace
        aria-label="Back"
        className="mb-5 flex size-11 items-center justify-center rounded-full bg-white text-bite-ink shadow-sm ring-1 ring-bite-border"
      >
        <ArrowLeft size={20} />
      </Link>
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Sign in to your account
        </h1>
        <p className="mt-2 text-sm leading-6 text-bite-muted">
          Discover menus and compare prices.
        </p>
      </div>

      {oauthError ? (
        <Alert className="mb-5" variant="error">
          {oauthError === "google_unavailable"
            ? "Google sign-in is unavailable. The provider is not configured."
            : "Google sign-in failed. Try again or use your email and password."}
        </Alert>
      ) : null}
      {result && !result.success ? (
        <Alert className="mb-5" variant="error">
          {result.message}
          {needsVerification ? (
            <>
              {" "}
              <Link
                className="font-semibold underline underline-offset-2"
                href={`/auth/verify-email?email=${encodeURIComponent(email)}`}
              >
                Resend verification email
              </Link>
            </>
          ) : null}
        </Alert>
      ) : null}

      <form className="space-y-4" noValidate onSubmit={handleSubmit}>
        <Input
          autoComplete="email"
          enterKeyHint="next"
          error={errors.email}
          id="login-email"
          label="Email"
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@example.com"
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
          placeholder="Enter your password"
          required
          type="password"
          value={password}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-bite-muted">
            <input
              checked={rememberEmail}
              className="size-4 accent-bite-tomato"
              onChange={(event) => setRememberEmail(event.target.checked)}
              type="checkbox"
            />
          Remember my email
          </label>
          <Link
            className="inline-flex min-h-11 items-center font-semibold text-bite-tomato hover:underline"
            href="/auth/forgot-password"
          >
            Forgot password?
          </Link>
        </div>
        <Button className="w-full" isLoading={isSubmitting} type="submit">
          Continue
        </Button>
      </form>

      <div className="my-5 flex items-center gap-3" role="separator">
        <span className="h-px flex-1 bg-bite-border" />
        <span className="text-xs font-medium text-bite-muted">or</span>
        <span className="h-px flex-1 bg-bite-border" />
      </div>

      <form action="/api/auth/google" method="get">
        <input name="next" type="hidden" value={nextPath ?? "/explore"} />
        <Button className="w-full" type="submit" variant="secondary">
          <Image
            src="/logos/google.png"
            alt=""
            width={18}
            height={18}
            className="size-[18px] shrink-0 object-contain"
          />
          Continue with Google
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-bite-muted">
        Don’t have an account?{" "}
        <Link className="font-semibold text-bite-tomato hover:underline" href="/auth/register">
          Sign up
        </Link>
      </p>
    </Card>
  );
}
