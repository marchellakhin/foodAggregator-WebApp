import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import LoadingState from "@/components/ui/loading-state";
import ProfileHome from "@/features/profile/components/profile-home";
import { getProfileOverview } from "@/features/profile/services";
import { getCurrentUser, getUserRole } from "@/lib/auth";

export default function ProfilePage() {
  return (
    <Suspense fallback={<LoadingState label="Loading profile..." />}>
      <ProfileContent />
    </Suspense>
  );
}

async function ProfileContent() {
  await connection();

  const profile = await getProfileOverview();

  if (!profile) {
    redirect("/auth/login?next=%2Fprofile");
  }

  const user = await getCurrentUser();
  const role = user ? await getUserRole(user.id) : null;
  return <ProfileHome profile={profile} isAdmin={role === "admin"} />;
}
