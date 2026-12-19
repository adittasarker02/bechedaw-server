import { Router } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { col } from "../../config/db.js";
import { env } from "../../config/env.js";
import { adminOnly, buyerOnly, sellerOnly } from "../../middlewares/auth.js";
import { ApiError, ok, toId, validate, paging, pageMeta, escapeRegex } from "../../utils/http.js";
import { PUBLIC_FILTER } from "../listings/listings.service.js";
import { createSession } from "./sslcommerz.js";
import { confirmPayment, failPayment } from "./payments.service.js";

const router = Router();

router.post("/init", buyerOnly, async (req, res) => {
  const { orderId } = validate(z.object({ orderId: z.string() }), req.body);
  const order = await col("orders").findOne({ _id: toId(orderId), buyerId: req.user._id });
  if (!order) throw new ApiError(404, "Order not found");
  if (order.paymentStatus === "paid") throw new ApiError(409, "This order is already paid");
  if (order.status !== "pending") throw new ApiError(409, "This order cannot be paid");

  const listing = await col("listings").findOne({ _id: order.listingId, ...PUBLIC_FILTER });
  if (!listing) throw new ApiError(409, "This item is no longer available");
  if (listing.price !== order.amount) {
    await col("orders").updateOne({ _id: order._id }, { $set: { amount: listing.price } });
    order.amount = listing.price;
  }

  const transactionId = `BD${Date.now().toString(36)}${randomBytes(4).toString("hex")}`.toUpperCase();
  await col("payments").insertOne({
    orderId: order._id,
    transactionId,
    amount: order.amount,
    method: "sslcommerz",
    status: "pending",
    gatewayResponse: null,
    createdAt: new Date(),
  });
  const url = await createSession({ transactionId, amount: order.amount, order, user: req.user });
  ok(res, { url });
});

const back = (res, result, orderId) =>
  res.redirect(303, `${env.clientUrl}/payment/${result}${orderId ? `?orderId=${orderId}` : ""}`);

router.post("/success", async (req, res) => {
  const result = await confirmPayment(req.body);
  back(res, result.ok ? "success" : "fail", result.orderId);
});
router.post("/fail", async (req, res) => back(res, "fail", await failPayment(req.body.tran_id)));
router.post("/cancel", async (req, res) => back(res, "cancel", await failPayment(req.body.tran_id)));
router.post("/ipn", async (req, res) => {
  if (["VALID", "VALIDATED"].includes(req.body.status)) await confirmPayment(req.body);
  ok(res, null);
});

async function history(orderFilter, req, res) {
  const page = paging(req.query, 10);
  const match = {};
  if (req.query.status) match.status = String(req.query.status);
  if (req.query.search) match.transactionId = { $regex: escapeRegex(req.query.search), $options: "i" };
  const user = (from, as) => [
    {
      $lookup: {
        from: "users",
        localField: from,
        foreignField: "_id",
        pipeline: [{ $project: { name: 1, email: 1 } }],
        as,
      },
    },
    { $unwind: { path: `$${as}`, preserveNullAndEmptyArrays: true } },
  ];
  const [result] = await col("payments")
    .aggregate([
      { $match: match },
      { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order" } },
      { $unwind: "$order" },
      { $match: orderFilter },
      { $sort: { createdAt: -1 } },
      {
        $facet: {
          items: [
            { $skip: page.skip },
            { $limit: page.limit },
            ...user("order.buyerId", "buyer"),
            ...user("order.sellerId", "seller"),
            { $project: { gatewayResponse: 0 } },
          ],
          total: [{ $count: "n" }],
          revenue: [{ $match: { status: "paid" } }, { $group: { _id: null, sum: { $sum: "$amount" } } }],
        },
      },
    ])
    .toArray();
  ok(res, result.items, {
    ...pageMeta(result.total[0]?.n || 0, page),
    revenue: result.revenue[0]?.sum || 0,
  });
}

router.get("/my", buyerOnly, (req, res) => history({ "order.buyerId": req.user._id }, req, res));
router.get("/sales", sellerOnly, (req, res) => history({ "order.sellerId": req.user._id }, req, res));
router.get("/admin", adminOnly, (req, res) => history({}, req, res));

export default router;
