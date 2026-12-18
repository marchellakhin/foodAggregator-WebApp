import type {
  AuthService,
  AuthServiceResult,
  LoginInput,
  RegisterInput,
  VerifyEmailInput,
} from "./auth-service";

interface ApiResponse {
  data?: {
    role?: "user" | "admin" | null;
    requiresEmailVerification?: boolean;
    user?: { email?: string | null };
    sent?: boolean;
  };
  error?: { code?: string; message?: string };
}

async function post(path: string, body: object): Promise<ApiResponse> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  let payload: ApiResponse;
  try {
    payload = (await response.json()) as ApiResponse;
  } catch {
    throw new Error("The server returned an unreadable response.");
  }

  if (!response.ok) {
    return {
      error: {
        code: payload.error?.code,
        message: translateAuthError(payload.error?.message ?? "The request could not be completed."),
      },
    };
  }

  return payload;
}

function translateAuthError(message: string): string {
  const known: Record<string, string> = {
    "Email dan password wajib diisi": "Email and password are required.",
    "Email belum diverifikasi. Silakan cek email verifikasi Anda.":
      "Your email is not verified. Check your inbox for the verification email.",
    "Email atau password salah": "Incorrect email or password.",
    "Email wajib diisi": "Email is required.",
    "Password minimal 6 karakter": "Password must be at least 6 characters.",
  };
  return known[message] ?? message;
}

function failure(error?: ApiResponse["error"]): AuthServiceResult {
  return {
    success: false,
    code: error?.code,
    message: translateAuthError(error?.message ?? "Something went wrong. Please try again."),
  };
}

function networkFailure(): AuthServiceResult {
  return {
    success: false,
    message: "Could not connect to the server. Check your connection and try again.",
  };
}

export const authService: AuthService = {
  async login({ email, password }: LoginInput) {
    try {
      const response = await post("/api/auth/login", { email, password });
      if (response.error) return failure(response.error);

      if (!response.data?.role) {
        return failure({
          code: "ROLE_MISSING",
          message: "Your account was verified, but no role is available. Contact an administrator.",
        });
      }

      return {
        success: true,
        email: response.data?.user?.email ?? email,
        role: response.data?.role ?? null,
        message: "Signed in successfully.",
      };
    } catch {
      return networkFailure();
    }
  },

  async register({ name, email, password }: RegisterInput) {
    try {
      const response = await post("/api/auth/register", {
        email,
        password,
        fullName: name,
      });
      if (response.error) return failure(response.error);

      const requiresEmailVerification = Boolean(
        response.data?.requiresEmailVerification,
      );

      if (requiresEmailVerification) {
        return {
          success: true,
          email: response.data?.user?.email ?? email,
          requiresEmailVerification: true,
          message: "Your account was created. Check your email to complete verification.",
        };
      }

      const session = await fetch("/api/auth/me", { credentials: "same-origin" });
      if (!session.ok) {
        return {
          success: true,
          email: response.data?.user?.email ?? email,
          requiresEmailVerification: false,
          message: "Your account was created. Sign in to continue.",
        };
      }

      const sessionData = (await session.json()) as ApiResponse;
      if (!sessionData.data?.role) {
        return {
          success: true,
          email: response.data?.user?.email ?? email,
          requiresEmailVerification: false,
          message: "Your account was created, but no role is available. Contact an administrator before signing in.",
        };
      }
      return {
        success: true,
        email: response.data?.user?.email ?? email,
        role: sessionData.data?.role ?? null,
        requiresEmailVerification: false,
        message: "Your account is ready.",
      };
    } catch {
      return networkFailure();
    }
  },

  async requestVerification({ email }: VerifyEmailInput) {
    try {
      const response = await post("/api/auth/resend-verification", { email });
      if (response.error) return failure(response.error);
      return {
        success: true,
        email,
        message: "A verification email was requested. Check your inbox.",
      };
    } catch {
      return networkFailure();
    }
  },
};
