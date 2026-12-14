import {
  handleAdminDeleteVoucher,
  handleAdminGetVoucher,
  handleAdminUpdateVoucher,
} from "@/lib/server/sprint3/voucher-route-handler";

export async function GET(_request, context) {
  const { id } = await context.params;
  return handleAdminGetVoucher(id);
}

export async function PATCH(request, context) {
  const { id } = await context.params;
  return handleAdminUpdateVoucher(request, id);
}

export async function DELETE(_request, context) {
  const { id } = await context.params;
  return handleAdminDeleteVoucher(id);
}
