import { connection } from "next/server";
import {
  handleAdminCreateRestaurant,
  handleAdminListRestaurants,
} from "@/lib/server/catalog/admin-route-handler";

export async function GET(request) {
  await connection();
  return handleAdminListRestaurants(request);
}

export async function POST(request) {
  return handleAdminCreateRestaurant(request);
}
