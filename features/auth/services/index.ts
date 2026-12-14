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
    throw new Error("Server mengirim respons yang tidak dapat dibaca.");
  }

  if (!response.ok) {
    return {
      error: {
        code: payload.error?.code,
        message: payload.error?.message ?? "Permintaan belum berhasil.",
      },
    };
  }

  return payload;
}

function failure(error?: ApiResponse["error"]): AuthServiceResult {
  return {
    success: false,
    code: error?.code,
    message: error?.message ?? "Terjadi kesalahan. Silakan coba lagi.",
  };
}

function networkFailure(): AuthServiceResult {
  return {
    success: false,
    message: "Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.",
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
          message: "Akun berhasil diverifikasi, tetapi role belum tersedia. Hubungi administrator.",
        });
      }

      return {
        success: true,
        email: response.data?.user?.email ?? email,
        role: response.data?.role ?? null,
        message: "Berhasil masuk.",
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
          message: "Akun dibuat. Periksa email untuk menyelesaikan verifikasi.",
        };
      }

      const session = await fetch("/api/auth/me", { credentials: "same-origin" });
      if (!session.ok) {
        return {
          success: true,
          email: response.data?.user?.email ?? email,
          requiresEmailVerification: false,
          message: "Akun dibuat. Silakan masuk untuk melanjutkan.",
        };
      }

      const sessionData = (await session.json()) as ApiResponse;
      if (!sessionData.data?.role) {
        return {
          success: true,
          email: response.data?.user?.email ?? email,
          requiresEmailVerification: false,
          message: "Akun dibuat. Role akun belum tersedia, silakan masuk kembali setelah dibantu administrator.",
        };
      }
      return {
        success: true,
        email: response.data?.user?.email ?? email,
        role: sessionData.data?.role ?? null,
        requiresEmailVerification: false,
        message: "Akun dibuat dan siap digunakan.",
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
        message: "Email verifikasi telah diminta. Periksa kotak masuk Anda.",
      };
    } catch {
      return networkFailure();
    }
  },
};
