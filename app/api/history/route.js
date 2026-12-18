import { connection } from "next/server";
import {
  handleCreateHistory,
  handleListHistory,
} from "@/lib/server/sprint3/personal-route-handler";

export async function GET(request) {
  await connection();
  return handleListHistory(request);
}

export async function POST(request) {
  return handleCreateHistory(request);
}
