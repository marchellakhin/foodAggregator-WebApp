import { connection } from "next/server";
import {
  handleAdminDeleteOfferOverride,
  handleAdminGetOfferOverride,
  handleAdminPutOfferOverride,
} from "@/lib/server/catalog/sync/admin-sync-route-handler";

export async function GET(request, context) {
  await connection();
  const { id } = await context.params;
  return handleAdminGetOfferOverride(request, id);
}

export async function PUT(request, context) {
  const { id } = await context.params;
  return handleAdminPutOfferOverride(request, id);
}

export async function DELETE(request, context) {
  const { id } = await context.params;
  return handleAdminDeleteOfferOverride(request, id);
}
