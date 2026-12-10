import {
  AuthError,
  getUserRole,
  requireAuth,
  toPublicUser,
} from "@/lib/auth";
import { jsonError, jsonOk } from "@/lib/api/response";

export async function GET() {
  try {
    const user = await requireAuth();
    const role = await getUserRole(user.id);

    return jsonOk({
      user: toPublicUser(user),
      role,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return jsonError(error.code, error.message, error.status);
    }

    return jsonError(
      "INTERNAL_ERROR",
      "Gagal mengambil data pengguna",
      500
    );
  }
}
