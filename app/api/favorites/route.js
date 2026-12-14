import { connection } from "next/server";
import {
  handleAddFavorite,
  handleListFavorites,
} from "@/lib/server/sprint3/personal-route-handler";

export async function GET() {
  await connection();
  return handleListFavorites();
}

export async function POST(request) {
  return handleAddFavorite(request);
}
