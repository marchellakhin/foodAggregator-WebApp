import { connection } from "next/server";
import {
  handleGetProfile,
  handleUpdateProfile,
} from "@/lib/server/sprint3/personal-route-handler";

export async function GET() {
  await connection();
  return handleGetProfile();
}

export async function PATCH(request) {
  return handleUpdateProfile(request);
}
