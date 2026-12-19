import { z } from "zod";
import { col } from "../../config/db.js";
import { ApiError, ok, toId, validate, escapeRegex, paging, pageMeta } from "../../utils/http.js";
import { notify } from "../notifications/notifications.service.js";
import { findListings, PUBLIC_FILTER } from "../listings/listings.service.js";
import { syncSellerListings } from "./users.service.js";

export const me = (req, res) => ok(res, req.user);

export async function updateMe(req, res) {
  const data = validate(
    z.object({
      name: z.string().trim().min(2).max(60),
      phone: z.string().trim().regex(/^[0-9+\- ]{0,20}$/, "Enter a valid phone number").default(""),
      address: z.string().trim().max(200).default(""),
      profileImage: z.string().regex(/^(|https:\/\/.*|data:image\/(jpeg|png|webp);base64,.*)$/).optional(),
      businessName: z.string().trim().max(80).optional(),
      businessDescription: z.string().trim().max(500).optional(),
    }),
    req.body
  );
  if (req.user.role !== "seller") {
    delete data.businessName;
    delete data.businessDescription;
  }
  const user = await col("users").findOneAndUpdate(
    { _id: req.user._id },
    { $set: { ...data, updatedAt: new Date() } },
    { returnDocument: "after" }
  );
  ok(res, user);
}

export async function wishlist(req, res) {
  const ids = req.user.wishlist || [];
  const { items } = await findListings({ ...PUBLIC_FILTER, _id: { $in: ids } }, { limit: 50 });
  ok(res, items);
}

export async function toggleWishlist(req, res) {
  const listingId = toId(req.params.listingId);
  const saved = (req.user.wishlist || []).some((id) => id.equals(listingId));
  if (!saved && !(await col("listings").countDocuments({ _id: listingId, ...PUBLIC_FILTER }))) {
    throw new ApiError(404, "Listing not found");
  }
  await col("users").updateOne(
    { _id: req.user._id },
    saved ? { $pull: { wishlist: listingId } } : { $addToSet: { wishlist: listingId } }
  );
  ok(res, { saved: !saved });
}

export async function list(req, res) {
  const page = paging(req.query, 10);
  const filter = {};
  const { search, role, sellerStatus } = req.query;
  if (search) {
    const regex = { $regex: escapeRegex(search), $options: "i" };
    filter.$or = [{ name: regex }, { email: regex }];
  }
  if (role) filter.role = String(role);
  if (sellerStatus) filter.sellerStatus = String(sellerStatus);
  const [items, total] = await Promise.all([
    col("users").find(filter).sort({ createdAt: -1 }).skip(page.skip).limit(page.limit).toArray(),
    col("users").countDocuments(filter),
  ]);
  ok(res, items, pageMeta(total, page));
}

export async function details(req, res) {
  const _id = toId(req.params.id);
  const user = await col("users").findOne({ _id });
  if (!user) throw new ApiError(404, "User not found");
  const [orders, listings, sales] = await Promise.all([
    col("orders").find({ buyerId: _id }).sort({ createdAt: -1 }).limit(20).toArray(),
    col("listings").find({ sellerId: _id, isDeleted: { $ne: true } }).sort({ createdAt: -1 }).limit(20).toArray(),
    col("orders").find({ sellerId: _id }).sort({ createdAt: -1 }).limit(20).toArray(),
  ]);
  ok(res, { user, orders, listings, sales });
}

async function target(req) {
  const user = await col("users").findOne({ _id: toId(req.params.id) });
  if (!user) throw new ApiError(404, "User not found");
  if (user.role === "admin") throw new ApiError(403, "Admin accounts cannot be changed here");
  return user;
}

export async function setBan(req, res) {
  const { isBanned } = validate(z.object({ isBanned: z.boolean() }), req.body);
  const user = await target(req);
  await col("users").updateOne({ _id: user._id }, { $set: { isBanned, updatedAt: new Date() } });
  if (isBanned) await col("session").deleteMany({ userId: user._id });
  await syncSellerListings(user._id);
  ok(res, null);
}

export async function promote(req, res) {
  const user = await target(req);
  await col("users").updateOne(
    { _id: user._id },
    { $set: { role: "seller", sellerStatus: "approved", updatedAt: new Date() } }
  );
  await col("sellerApplications").updateMany(
    { userId: user._id, status: "pending" },
    { $set: { status: "approved", reviewedBy: req.user._id, reviewedAt: new Date() } }
  );
  await syncSellerListings(user._id);
  await notify(user._id, "You are now a seller", "An admin approved your seller account", "/dashboard/seller");
  ok(res, null);
}

export async function suspend(req, res) {
  const user = await target(req);
  if (user.role !== "seller") throw new ApiError(400, "This account is not a seller");
  await col("users").updateOne(
    { _id: user._id },
    { $set: { role: "user", sellerStatus: "rejected", updatedAt: new Date() } }
  );
  await syncSellerListings(user._id);
  await notify(user._id, "Seller access suspended", "Contact support for details", "/contact");
  ok(res, null);
}
