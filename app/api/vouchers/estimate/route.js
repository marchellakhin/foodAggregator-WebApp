import { handleEstimateVoucher } from "@/lib/server/sprint3/voucher-route-handler";

export async function POST(request) {
  return handleEstimateVoucher(request);
}
