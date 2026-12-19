import { col } from "../../config/db.js";
import { notify } from "../notifications/notifications.service.js";
import { validatePayment } from "./sslcommerz.js";

// Called by both the browser redirect and the IPN, so it must be safe to run twice.
export async function confirmPayment({ tran_id, val_id }) {
  const payment = await col("payments").findOne({ transactionId: String(tran_id) });
  if (!payment) return { ok: false };
  if (["paid", "refunded"].includes(payment.status)) return { ok: true, orderId: payment.orderId };
  if (!val_id) return { ok: false, orderId: payment.orderId };

  const result = await validatePayment(String(val_id));
  const paidAmount = Number(result.currency_amount ?? result.amount);
  const valid =
    ["VALID", "VALIDATED"].includes(result.status) &&
    result.tran_id === payment.transactionId &&
    (result.currency_type ?? "BDT") === "BDT" &&
    Math.abs(paidAmount - payment.amount) < 0.01;
  if (!valid) return { ok: false, orderId: payment.orderId };

  try {
    const claimed = await col("payments").updateOne(
      { _id: payment._id, status: { $nin: ["paid", "refunded"] } },
      { $set: { status: "paid", method: result.card_type || "sslcommerz", gatewayResponse: result } }
    );
    if (!claimed.modifiedCount) return { ok: true, orderId: payment.orderId };
  } catch (error) {
    if (error.code !== 11000) throw error;
    // A second successful charge for the same order: keep a record for manual refund.
    await col("payments").updateOne(
      { _id: payment._id },
      { $set: { status: "failed", note: "Duplicate charge, refund required", gatewayResponse: result } }
    );
    return { ok: true, orderId: payment.orderId };
  }

  const order = await col("orders").findOne({ _id: payment.orderId });
  const sold = await col("listings").updateOne(
    { _id: order.listingId, status: "active", isDeleted: { $ne: true } },
    { $set: { status: "sold", soldOrderId: order._id, updatedAt: new Date() } }
  );
  const available = sold.modifiedCount === 1 && order.status === "pending";

  await col("orders").updateOne(
    { _id: order._id },
    {
      $set: {
        paymentStatus: "paid",
        status: available ? "confirmed" : "cancelled",
        confirmedAt: new Date(),
        updatedAt: new Date(),
        ...(!available && {
          refundRequest: { status: "requested", reason: "Item was no longer available", at: new Date() },
        }),
      },
    }
  );

  await notify(order.buyerId, "Payment successful", order.listingTitle, `/dashboard/user/orders/${order._id}`);
  if (available) await notify(order.sellerId, "You have a new order", order.listingTitle, "/dashboard/seller/sales");
  return { ok: true, orderId: order._id };
}

export async function failPayment(tranId) {
  const payment = await col("payments").findOneAndUpdate(
    { transactionId: String(tranId), status: "pending" },
    { $set: { status: "failed" } }
  );
  if (payment) {
    await col("orders").updateOne(
      { _id: payment.orderId, paymentStatus: "unpaid" },
      { $set: { paymentStatus: "failed", updatedAt: new Date() } }
    );
  }
  return payment?.orderId;
}
