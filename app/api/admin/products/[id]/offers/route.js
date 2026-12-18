import { connection } from "next/server";
import {
  handleAdminCreateOffer,
  handleAdminListProductOffers,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminListProductOffers(id);
}

export async function POST(request, context) {
  const { id } = await context.params;
  return handleAdminCreateOffer(request, id);
}
