import { getCurrentUser, getUserRole, toPublicUser } from "@/lib/auth";
import type { ProfileOverview } from "./profile-service";

export async function getProfileOverview(): Promise<ProfileOverview | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const role = await getUserRole(user.id);
  const publicUser = toPublicUser(user);
  if (!publicUser) return null;
  const displayName = publicUser.fullName || publicUser.email || "Pengguna";

  return {
    displayName,
    email: publicUser.email ?? "",
    initials: displayName
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part: string) => part[0]?.toUpperCase())
      .join(""),
    memberSince: publicUser.createdAt
      ? new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(
          new Date(publicUser.createdAt),
        )
      : "Date unavailable",
    accountLabel: role === "admin" ? "Administrator" : "Bite N Byte account",
  };
}
