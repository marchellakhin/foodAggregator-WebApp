import { connection } from "next/server";
import {
  handleAdminDeleteRestaurant,
  handleAdminGetRestaurant,
  handleAdminUpdateRestaurant,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminGetRestaurant(id);
}

export async function PATCH(request, context) {
  const { id } = await context.params;
  return handleAdminUpdateRestaurant(request, id);
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  return handleAdminDeleteRestaurant(id);
}
