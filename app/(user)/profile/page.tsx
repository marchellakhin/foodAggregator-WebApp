import { Suspense } from "react";
import { redirect } from "next/navigation";
import LoadingState from "@/components/ui/loading-state";
import ProfileHome from "@/features/profile/components/profile-home";
import { getProfileOverview } from "@/features/profile/services";

export default function ProfilePage() {
  return <Suspense fallback={<LoadingState label="Memuat profil..." />}><ProfileContent /></Suspense>;
}

async function ProfileContent() {
  const profile = await getProfileOverview();
  if (!profile) redirect("/auth/login?next=%2Fprofile");
  return <ProfileHome profile={profile} />;
}
