import { connection } from "next/server";
import {
  handleAdminAppendOfferAvailability,
  handleAdminListOfferAvailability,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminListOfferAvailability(request, id);
}

export async function POST(request, context) {
  const { id } = await context.params;
  return handleAdminAppendOfferAvailability(request, id);
}
