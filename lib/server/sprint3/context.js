import {
  ADMIN_ROLE,
  AuthError,
  getCurrentUser,
  getUserRole,
} from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object ?? {}, key);
}

async function resolveContext(override = {}) {
  const supabaseClient =
    override?.supabaseClient ?? (await createClient());
  const user = hasOwn(override, "user")
    ? override.user
    : await getCurrentUser(supabaseClient);

  return { supabaseClient, user };
}

export async function getUserContext(override = {}) {
  const context = await resolveContext(override);

  if (!context.user) {
    throw new AuthError("Autentikasi diperlukan", {
      status: 401,
      code: "UNAUTHENTICATED",
    });
  }

  return context;
}

export async function getOptionalUserContext(override = {}) {
  return resolveContext(override);
}

export async function getAdminContext(override = {}) {
  const context = await resolveContext(override);

  if (!context.user) {
    throw new AuthError("Autentikasi diperlukan", {
      status: 401,
      code: "UNAUTHENTICATED",
    });
  }

  const role = hasOwn(override, "role")
    ? override.role
    : await getUserRole(context.user.id, context.supabaseClient);

  if (role !== ADMIN_ROLE) {
    throw new AuthError("Akses khusus Admin", {
      status: 403,
      code: "FORBIDDEN",
    });
  }

  return { ...context, role };
}
