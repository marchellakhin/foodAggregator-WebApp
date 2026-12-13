import { connection } from "next/server";
import {
  handleAdminDeleteOffer,
  handleAdminGetOffer,
  handleAdminUpdateOffer,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminGetOffer(id);
}

export async function PATCH(request, context) {
  const { id } = await context.params;
  return handleAdminUpdateOffer(request, id);
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  return handleAdminDeleteOffer(id);
}
