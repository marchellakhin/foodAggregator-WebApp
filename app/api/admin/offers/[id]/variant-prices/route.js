import { connection } from "next/server";
import {
  handleAdminAppendVariantPrice,
  handleAdminListVariantPrices,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminListVariantPrices(request, id);
}

export async function POST(request, context) {
  const { id } = await context.params;
  return handleAdminAppendVariantPrice(request, id);
}
