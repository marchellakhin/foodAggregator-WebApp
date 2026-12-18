"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import Alert from "@/components/ui/alert";
import Button from "@/components/ui/button";
import Card from "@/components/ui/card";
import Input from "@/components/ui/input";
import { authService } from "@/features/auth/services";
import type { AuthServiceResult } from "@/features/auth/services/auth-service";
import {
  validateEmail,
  validateName,
  validatePassword,
  validatePasswordConfirmation,
} from "@/lib/validation/auth";

interface RegisterErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmation?: string;
}

export default function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [errors, setErrors] = useState<RegisterErrors>({});
  const [result, setResult] = useState<AuthServiceResult>();
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = {
      name: validateName(name),
      email: validateEmail(email),
      password: validatePassword(password),
      confirmation: validatePasswordConfirmation(password, confirmation),
    };

    setErrors(nextErrors);
    setResult(undefined);

    if (Object.values(nextErrors).some(Boolean)) {
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await authService.register({ name, email, password });
      setResult(response);
      if (response.success && !response.requiresEmailVerification && response.role) {
        router.replace(response.role === "admin" ? "/admin" : "/explore");
        router.refresh();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="p-6 sm:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
          Create an account
        </h1>
        <p className="mt-1.5 text-sm leading-6 text-bite-muted">
          Create an account to access your profile and personal features.
        </p>
      </div>

      {result ? (
        <Alert className="mb-5" variant={result.success ? "success" : "error"}>
          {result.message}
          {result.success && result.requiresEmailVerification ? (
            <>
              {" "}
              <Link
                className="font-semibold underline underline-offset-2"
                href={`/auth/verify-email?email=${encodeURIComponent(result.email)}`}
              >
                Continue verification
              </Link>
            </>
          ) : null}
        </Alert>
      ) : null}

      <form className="space-y-4" noValidate onSubmit={handleSubmit}>
        <Input
          autoComplete="name"
          enterKeyHint="next"
          error={errors.name}
          id="register-name"
          label="Full name"
          name="name"
          onChange={(event) => setName(event.target.value)}
          placeholder="Enter your full name"
          required
          type="text"
          value={name}
        />
        <Input
          autoComplete="username"
          enterKeyHint="next"
          error={errors.email}
          id="register-email"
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
          autoComplete="new-password"
          enterKeyHint="next"
          error={errors.password}
          hint="At least 6 characters."
          id="register-password"
          label="Password"
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Create a password"
          required
          type="password"
          value={password}
        />
        <Input
          autoComplete="new-password"
          enterKeyHint="done"
          error={errors.confirmation}
          id="register-confirmation"
          label="Confirm password"
          name="confirmation"
          onChange={(event) => setConfirmation(event.target.value)}
          placeholder="Re-enter your password"
          required
          type="password"
          value={confirmation}
        />
        <div className="pt-1">
          <Button className="w-full" isLoading={isSubmitting} type="submit">
            Sign up
          </Button>
        </div>
      </form>

      <p className="mt-6 text-center text-sm text-bite-muted">
        Already have an account?{" "}
        <Link
          className="font-semibold text-bite-tomato hover:underline"
          href="/auth/login"
        >
          Sign in
        </Link>
      </p>
    </Card>
  );
}
