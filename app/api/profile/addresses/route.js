import { connection } from "next/server";
import {
  handleCreateAddress,
  handleListAddresses,
} from "@/lib/server/sprint3/personal-route-handler";

export async function GET() {
  await connection();
  return handleListAddresses();
}

export async function POST(request) {
  return handleCreateAddress(request);
}
