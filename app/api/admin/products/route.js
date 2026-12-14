import { connection } from "next/server";
import {
  handleAdminCreateProduct,
  handleAdminListProducts,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request) {
  await connection();
  return handleAdminListProducts(request);
}

export async function POST(request) {
  return handleAdminCreateProduct(request);
}
