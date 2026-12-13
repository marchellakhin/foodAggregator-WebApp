import { connection } from "next/server";
import {
  handleAdminDeleteProduct,
  handleAdminGetProduct,
  handleAdminUpdateProduct,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminGetProduct(id);
}

export async function PATCH(request, context) {
  const { id } = await context.params;
  return handleAdminUpdateProduct(request, id);
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  return handleAdminDeleteProduct(id);
}
