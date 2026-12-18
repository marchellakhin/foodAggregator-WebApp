import { connection } from "next/server";
import {
  handleAdminCreateCategory,
  handleAdminListCategories,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET() {
  await connection();
  return handleAdminListCategories();
}

export async function POST(request) {
  return handleAdminCreateCategory(request);
}
