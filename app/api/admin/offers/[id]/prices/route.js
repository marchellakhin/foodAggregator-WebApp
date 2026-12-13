import { connection } from "next/server";
import {
  handleAdminAppendOfferPrice,
  handleAdminListOfferPrices,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminListOfferPrices(request, id);
}

export async function POST(request, context) {
  const { id } = await context.params;
  return handleAdminAppendOfferPrice(request, id);
}
