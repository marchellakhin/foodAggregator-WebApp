export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface VerifyEmailInput {
  email: string;
}

export type AuthServiceResult =
  | {
      success: true;
      message: string;
      email: string;
      role?: "user" | "admin" | null;
      requiresEmailVerification?: boolean;
    }
  | {
      success: false;
      message: string;
      code?: string;
    };

export interface AuthService {
  login(input: LoginInput): Promise<AuthServiceResult>;
  register(input: RegisterInput): Promise<AuthServiceResult>;
  requestVerification(
    input: VerifyEmailInput,
  ): Promise<AuthServiceResult>;
}
