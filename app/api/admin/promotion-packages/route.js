import { connection } from "next/server";
import {
  handleCreatePromotionPackage,
  handleListPromotionPackagesForAdmin,
} from "@/lib/server/promotion/admin-package-route-handler";

export async function GET() {
  await connection();
  return handleListPromotionPackagesForAdmin();
}

export async function POST(request) {
  await connection();
  return handleCreatePromotionPackage(request);
}
