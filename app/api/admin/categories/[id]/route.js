import { connection } from "next/server";
import {
  handleAdminDeleteCategory,
  handleAdminGetCategory,
  handleAdminUpdateCategory,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminGetCategory(id);
}

export async function PATCH(request, context) {
  const { id } = await context.params;
  return handleAdminUpdateCategory(request, id);
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  return handleAdminDeleteCategory(id);
}
