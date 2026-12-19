import { z } from "zod";
import { col } from "../../config/db.js";
import { ApiError, ok, toId, validate, escapeRegex, paging, pageMeta } from "../../utils/http.js";
import { notify } from "../notifications/notifications.service.js";
import { PUBLIC_FILTER } from "../listings/listings.service.js";

const person = (from, as, fields) => [
  { $lookup: { from: "users", localField: from, foreignField: "_id", pipeline: [{ $project: fields }], as } },
  { $unwind: { path: `$${as}`, preserveNullAndEmptyArrays: true } },
];

const joins = [
  ...person("buyerId", "buyer", { name: 1, email: 1, phone: 1 }),
  ...person("sellerId", "seller", { name: 1, email: 1, phone: 1, businessName: 1 }),
  { $lookup: { from: "reviews", localField: "_id", foreignField: "orderId", as: "review" } },
  { $unwind: { path: "$review", preserveNullAndEmptyArrays: true } },
];

async function listOrders(filter, query) {
  const page = paging(query, 10);
  if (query.status) filter.status = String(query.status);
  if (query.paymentStatus) filter.paymentStatus = String(query.paymentStatus);
  const [items, total] = await Promise.all([
    col("orders")
      .aggregate([{ $match: filter }, { $sort: { createdAt: -1 } }, { $skip: page.skip }, { $limit: page.limit }, ...joins])
      .toArray(),
    col("orders").countDocuments(filter),
  ]);
  return { items, meta: pageMeta(total, page) };
}

const send = (res, { items, meta }) => ok(res, items, meta);

export const myOrders = async (req, res) => send(res, await listOrders({ buyerId: req.user._id }, req.query));
export const mySales = async (req, res) =>
  send(res, await listOrders({ sellerId: req.user._id, paymentStatus: { $in: ["paid", "refunded"] } }, req.query));

export async function adminOrders(req, res) {
  const filter = {};
  const { search, from, to } = req.query;
  if (search) {
    if (/^[a-f0-9]{24}$/i.test(search)) filter._id = toId(search);
    else {
      const regex = { $regex: escapeRegex(search), $options: "i" };
      const users = await col("users").find({ $or: [{ name: regex }, { email: regex }] }).project({ _id: 1 }).toArray();
      const ids = users.map((u) => u._id);
      filter.$or = [{ buyerId: { $in: ids } }, { sellerId: { $in: ids } }, { listingTitle: regex }];
    }
  }
  const start = new Date(from);
  const end = new Date(`${to}T23:59:59.999Z`);
  if (!isNaN(start) || !isNaN(end)) {
    filter.createdAt = {};
    if (!isNaN(start)) filter.createdAt.$gte = start;
    if (!isNaN(end)) filter.createdAt.$lte = end;
  }
  if (req.query.refund) filter["refundRequest.status"] = String(req.query.refund);
  send(res, await listOrders(filter, req.query));
}

export async function create(req, res) {
  const data = validate(
    z.object({
      listingId: z.string(),
      shippingAddress: z.object({
        name: z.string().trim().min(2, "Enter the receiver's name").max(60),
        phone: z.string().trim().regex(/^[0-9+\- ]{6,20}$/, "Enter a valid phone number"),
        address: z.string().trim().min(5, "Enter the full address").max(200),
        city: z.string().trim().min(2).max(60),
      }),
    }),
    req.body
  );
  const listing = await col("listings").findOne({ _id: toId(data.listingId), ...PUBLIC_FILTER });
  if (!listing) throw new ApiError(404, "This item is no longer available");
  if (listing.sellerId.equals(req.user._id)) throw new ApiError(400, "You cannot buy your own listing");

  const now = new Date();
  // Price and seller always come from the database, never from the request.
  const fields = {
    sellerId: listing.sellerId,
    listingTitle: listing.title,
    listingImage: listing.images[0],
    amount: listing.price,
    shippingAddress: data.shippingAddress,
    updatedAt: now,
  };
  const order = await col("orders").findOneAndUpdate(
    { buyerId: req.user._id, listingId: listing._id, status: "pending", paymentStatus: { $in: ["unpaid", "failed"] } },
    { $set: fields, $setOnInsert: { paymentStatus: "unpaid", createdAt: now } },
    { upsert: true, returnDocument: "after" }
  );
  ok(res, order, {}, 201);
}

async function accessible(req) {
  const [order] = await col("orders").aggregate([{ $match: { _id: toId(req.params.id) } }, ...joins]).toArray();
  if (!order) throw new ApiError(404, "Order not found");
  const isBuyer = order.buyerId.equals(req.user._id);
  const isSeller = order.sellerId.equals(req.user._id);
  const isAdmin = req.user.role === "admin";
  if (!isBuyer && !isSeller && !isAdmin) throw new ApiError(403, "This order belongs to someone else");
  return { order, isBuyer, isSeller, isAdmin };
}

export async function details(req, res) {
  const { order, isBuyer, isSeller } = await accessible(req);
  const [listing, payments] = await Promise.all([
    col("listings").findOne({ _id: order.listingId }),
    col("payments").find({ orderId: order._id }).project({ gatewayResponse: 0 }).sort({ createdAt: -1 }).toArray(),
  ]);
  ok(res, { ...order, listing, payments, viewer: { isBuyer, isSeller } });
}

const ACTIONS = {
  ship: { from: ["confirmed"], to: "shipped", who: ["seller"], note: "Your order is on the way" },
  deliver: { from: ["shipped"], to: "delivered", who: ["buyer", "seller"], note: "Order marked as delivered" },
  cancel: { from: ["pending"], to: "cancelled", who: ["buyer"], note: "An order was cancelled" },
};

export async function act(req, res) {
  const { action, reason } = validate(
    z.object({ action: z.enum(["ship", "deliver", "cancel", "refund"]), reason: z.string().trim().max(300).optional() }),
    req.body
  );
  const { order, isBuyer, isSeller } = await accessible(req);
  const history = { at: new Date() };

  if (action === "refund") {
    if (!isBuyer || order.paymentStatus !== "paid" || order.refundRequest) {
      throw new ApiError(400, "A refund cannot be requested for this order");
    }
    await col("orders").updateOne(
      { _id: order._id },
      { $set: { refundRequest: { status: "requested", reason: reason || "", ...history }, updatedAt: new Date() } }
    );
    const admins = await col("users").find({ role: "admin" }).project({ _id: 1 }).toArray();
    await notify(admins.map((a) => a._id), "Refund requested", order.listingTitle, "/dashboard/admin/orders");
    return ok(res, null);
  }

  const rule = ACTIONS[action];
  const allowed = (rule.who.includes("buyer") && isBuyer) || (rule.who.includes("seller") && isSeller);
  if (!allowed) throw new ApiError(403, "You cannot perform this action");

  const result = await col("orders").updateOne(
    { _id: order._id, status: { $in: rule.from } },
    { $set: { status: rule.to, [`${rule.to}At`]: history.at, updatedAt: history.at } }
  );
  if (!result.modifiedCount) throw new ApiError(409, `An order that is ${order.status} cannot be ${rule.to}`);

  const other = isBuyer ? order.sellerId : order.buyerId;
  const path = isBuyer ? "/dashboard/seller/sales" : `/dashboard/user/orders/${order._id}`;
  await notify(other, rule.note, order.listingTitle, path);
  ok(res, null);
}

export async function refundDecision(req, res) {
  const { decision } = validate(z.object({ decision: z.enum(["approved", "rejected"]) }), req.body);
  const _id = toId(req.params.id);
  const approved = decision === "approved";
  const order = await col("orders").findOneAndUpdate(
    { _id, "refundRequest.status": "requested" },
    {
      $set: {
        "refundRequest.status": decision,
        updatedAt: new Date(),
        ...(approved && { status: "refunded", paymentStatus: "refunded" }),
      },
    },
    { returnDocument: "after" }
  );
  if (!order) throw new ApiError(404, "No open refund request for this order");
  if (approved) {
    await col("payments").updateOne({ orderId: _id, status: "paid" }, { $set: { status: "refunded" } });
    // Relist the item only if this order was the one that sold it.
    await col("listings").updateOne({ _id: order.listingId, soldOrderId: _id }, { $set: { status: "active" } });
  }
  await notify(order.buyerId, `Refund ${decision}`, order.listingTitle, `/dashboard/user/orders/${_id}`);
  ok(res, order);
}
