import { connection } from "next/server";
import {
  handleAdminCreateVoucher,
  handleAdminListVouchers,
} from "@/lib/server/sprint3/voucher-route-handler";

export async function GET(request) {
  await connection();
  return handleAdminListVouchers(request);
}

export async function POST(request) {
  return handleAdminCreateVoucher(request);
}
