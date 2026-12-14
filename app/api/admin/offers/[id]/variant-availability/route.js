import { connection } from "next/server";
import {
  handleAdminAppendVariantAvailability,
  handleAdminListVariantAvailability,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminListVariantAvailability(request, id);
}

export async function POST(request, context) {
  const { id } = await context.params;
  return handleAdminAppendVariantAvailability(request, id);
}
