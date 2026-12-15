import { connection } from "next/server";

import {
  handleMidtransWebhookRequest,
} from "@/lib/server/payment/midtrans-webhook-route-handler";

export async function POST(request) {
  await connection();

  return handleMidtransWebhookRequest(request);
}
