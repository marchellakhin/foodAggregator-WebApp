import { connection } from "next/server";
import {
  handleAdminCreateVariantOption,
  handleAdminListVariantOptions,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminListVariantOptions(id);
}

export async function POST(request, context) {
  const { id } = await context.params;
  return handleAdminCreateVariantOption(request, id);
}
