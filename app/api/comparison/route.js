import { handleComparePrices } from "@/lib/server/sprint3/comparison-route-handler";

export async function POST(request) {
  return handleComparePrices(request);
}
