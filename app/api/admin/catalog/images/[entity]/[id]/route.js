import { connection } from "next/server";
import {
  handleDeleteCatalogImage,
  handleUploadCatalogImage,
} from "@/lib/server/catalog/catalog-image-route-handler";

export async function POST(request, context) {
  await connection();
  const { entity, id } = await context.params;
  return handleUploadCatalogImage(request, entity, id);
}

export async function DELETE(_request, context) {
  await connection();
  const { entity, id } = await context.params;
  return handleDeleteCatalogImage(entity, id);
}
