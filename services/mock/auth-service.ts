import type {
  AuthService,
  AuthServiceResult,
  LoginInput,
  RegisterInput,
  VerifyEmailInput,
} from "@/features/auth/services/auth-service";
import { mockDemoAccount, mockExistingEmails } from "@/mocks/auth/accounts";

const pendingVerificationEmails = new Map<string, string>();

function waitBriefly(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 350);
  });
}

function success(email: string, message: string): AuthServiceResult {
  return { success: true, email, message };
}

function failure(message: string): AuthServiceResult {
  return { success: false, message };
}

export const mockAuthService: AuthService = {
  async login({ email, password }: LoginInput) {
    await waitBriefly();

    if (
      email.trim().toLowerCase() === mockDemoAccount.email &&
      password === mockDemoAccount.password
    ) {
      return success(
        mockDemoAccount.email,
        "Simulasi login berhasil. Session backend belum dibuat.",
      );
    }

    return failure(
      "Simulasi login gagal. Periksa kembali email dan password demo.",
    );
  },

  async register({ name, email }: RegisterInput) {
    await waitBriefly();
    const normalizedEmail = email.trim().toLowerCase();

    if (
      mockExistingEmails.includes(normalizedEmail) ||
      pendingVerificationEmails.has(normalizedEmail)
    ) {
      return failure(
        "Email ini sudah digunakan pada simulasi. Coba alamat email lain.",
      );
    }

    pendingVerificationEmails.set(normalizedEmail, name.trim());
    return success(
      normalizedEmail,
      `Pendaftaran simulasi untuk ${name.trim()} berhasil. Lanjutkan ke verifikasi email.`,
    );
  },

  async requestVerification({ email }: VerifyEmailInput) {
    await waitBriefly();
    const normalizedEmail = email.trim().toLowerCase();

    if (!pendingVerificationEmails.has(normalizedEmail)) {
      return failure(
        "Email belum terdaftar pada simulasi. Mulai dari halaman register.",
      );
    }

    return success(
      normalizedEmail,
      "Permintaan verifikasi simulasi berhasil. Tidak ada email sungguhan yang dikirim.",
    );
  },
};
