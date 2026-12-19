import { z } from "zod";
import { col } from "../../config/db.js";
import { ApiError, ok, toId, validate, paging, pageMeta } from "../../utils/http.js";
import { notify } from "../notifications/notifications.service.js";
import { PUBLIC_FILTER, joinStages, buildFilter, findListings } from "./listings.service.js";

const schema = z.object({
  title: z.string().trim().min(5, "Title needs at least 5 characters").max(100),
  description: z.string().trim().min(20, "Description needs at least 20 characters").max(3000),
  categoryId: z.string().min(1, "Select a category"),
  condition: z.enum(["new", "like-new", "used", "refurbished"]),
  price: z.coerce.number().positive("Price must be greater than 0").max(100000000),
  location: z.string().trim().min(2).max(80),
  images: z
    .array(z.string().regex(/^(https:\/\/|\/|data:image\/(jpeg|png|webp);base64,)/, "Invalid image"))
    .min(1, "Add at least one image")
    .max(4),
});

async function activeCategory(id) {
  const category = await col("categories").findOne({ _id: toId(id, "category"), isActive: true });
  if (!category) throw new ApiError(400, "Select a valid category");
  return category;
}

export async function browse(req, res) {
  const page = paging(req.query, 9);
  const { items, total } = await findListings(buildFilter(req.query, PUBLIC_FILTER), {
    ...page,
    sort: req.query.sort,
  });
  ok(res, items, pageMeta(total, page));
}

export async function featured(req, res) {
  const { items } = await findListings({ ...PUBLIC_FILTER, isFeatured: true }, { limit: 8 });
  ok(res, items);
}

export async function locations(req, res) {
  ok(res, (await col("listings").distinct("location", PUBLIC_FILTER)).sort());
}

export async function details(req, res) {
  const _id = toId(req.params.id);
  const [listing] = await col("listings").aggregate([{ $match: { _id } }, ...joinStages]).toArray();
  if (!listing) throw new ApiError(404, "Listing not found");

  const isOwner = req.user && listing.sellerId.equals(req.user._id);
  const isAdmin = req.user?.role === "admin";
  const visible = !listing.isDeleted && listing.sellerActive !== false && ["active", "sold"].includes(listing.status);
  if (!visible && !isOwner && !isAdmin) throw new ApiError(404, "Listing not found");

  if (!isOwner && !isAdmin) await col("listings").updateOne({ _id }, { $inc: { views: 1 } });

  const [rating] = await col("reviews")
    .aggregate([
      { $match: { sellerId: listing.sellerId } },
      { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
    ])
    .toArray();
  const { items: related } = await findListings(
    { ...PUBLIC_FILTER, categoryId: listing.categoryId, _id: { $ne: _id } },
    { limit: 4 }
  );
  ok(res, { ...listing, sellerRating: rating || { average: 0, count: 0 }, related });
}

export async function mine(req, res) {
  const page = paging(req.query, 10);
  const base = { sellerId: req.user._id, isDeleted: { $ne: true } };
  if (req.query.status) base.status = String(req.query.status);
  const { items, total } = await findListings(buildFilter(req.query, base), { ...page, sort: req.query.sort });
  ok(res, items, pageMeta(total, page));
}

export async function adminList(req, res) {
  const page = paging(req.query, 10);
  const base = { isDeleted: { $ne: true } };
  if (req.query.status) base.status = String(req.query.status);
  const { items, total } = await findListings(buildFilter(req.query, base), { ...page, sort: req.query.sort });
  ok(res, items, pageMeta(total, page));
}

export async function create(req, res) {
  const data = validate(schema, req.body);
  await activeCategory(data.categoryId);
  const now = new Date();
  const listing = {
    ...data,
    categoryId: toId(data.categoryId),
    sellerId: req.user._id,
    status: "pending",
    isFeatured: false,
    sellerActive: true,
    views: 0,
    createdAt: now,
    updatedAt: now,
  };
  await col("listings").insertOne(listing);
  const admins = await col("users").find({ role: "admin" }).project({ _id: 1 }).toArray();
  await notify(admins.map((a) => a._id), "New listing to review", listing.title, "/dashboard/admin/listings");
  ok(res, listing, {}, 201);
}

async function ownListing(req) {
  const listing = await col("listings").findOne({ _id: toId(req.params.id), isDeleted: { $ne: true } });
  if (!listing) throw new ApiError(404, "Listing not found");
  if (!listing.sellerId.equals(req.user._id)) throw new ApiError(403, "This listing belongs to another seller");
  return listing;
}

export async function update(req, res) {
  const listing = await ownListing(req);
  const data = validate(schema, req.body);
  const committed = await col("orders").countDocuments({
    listingId: listing._id,
    status: { $in: ["confirmed", "shipped", "delivered"] },
  });
  if (listing.status === "sold" || committed) {
    throw new ApiError(409, "This item already has a paid order, so it can no longer be edited");
  }
  await activeCategory(data.categoryId);

  // Changes to what the item *is* go back to moderation; price or location do not.
  const needsReview =
    listing.status !== "active" ||
    data.title !== listing.title ||
    data.description !== listing.description ||
    data.categoryId !== String(listing.categoryId) ||
    data.condition !== listing.condition ||
    JSON.stringify(data.images) !== JSON.stringify(listing.images);

  const changes = {
    ...data,
    categoryId: toId(data.categoryId),
    status: needsReview ? "pending" : "active",
    updatedAt: new Date(),
  };
  await col("listings").updateOne({ _id: listing._id }, { $set: changes });

  if (data.price < listing.price) {
    const fans = await col("users").find({ wishlist: listing._id }).project({ _id: 1 }).toArray();
    await notify(
      fans.map((f) => f._id),
      "Price drop on your wishlist",
      `${data.title} is now ৳${data.price} (was ৳${listing.price})`,
      `/listings/${listing._id}`
    );
  }
  ok(res, { ...listing, ...changes });
}

// Soft delete keeps past orders, payments and reviews intact.
async function softDelete(listing) {
  await col("listings").updateOne({ _id: listing._id }, { $set: { isDeleted: true, updatedAt: new Date() } });
  await col("users").updateMany({ wishlist: listing._id }, { $pull: { wishlist: listing._id } });
}

export async function remove(req, res) {
  let listing;
  if (req.user.role === "admin") {
    listing = await col("listings").findOne({ _id: toId(req.params.id) });
    if (!listing) throw new ApiError(404, "Listing not found");
    await notify(listing.sellerId, "Listing removed", `${listing.title} was removed by an admin`, "/dashboard/seller/listings");
  } else {
    if (req.user.role !== "seller" || req.user.sellerStatus !== "approved") {
      throw new ApiError(403, "Only approved sellers can do this");
    }
    listing = await ownListing(req);
  }
  await softDelete(listing);
  ok(res, null);
}

export async function moderate(req, res) {
  const { status } = validate(z.object({ status: z.enum(["approved", "rejected"]) }), req.body);
  const next = status === "approved" ? "active" : "rejected";
  const listing = await col("listings").findOneAndUpdate(
    { _id: toId(req.params.id), status: { $ne: "sold" }, isDeleted: { $ne: true } },
    { $set: { status: next, updatedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!listing) throw new ApiError(404, "Listing not found or already sold");
  await notify(
    listing.sellerId,
    status === "approved" ? "Listing approved" : "Listing rejected",
    listing.title,
    "/dashboard/seller/listings"
  );
  ok(res, listing);
}

export async function feature(req, res) {
  const { isFeatured } = validate(z.object({ isFeatured: z.boolean() }), req.body);
  const result = await col("listings").updateOne({ _id: toId(req.params.id) }, { $set: { isFeatured } });
  if (!result.matchedCount) throw new ApiError(404, "Listing not found");
  ok(res, null);
}
