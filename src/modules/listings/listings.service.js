import { col } from "../../config/db.js";
import { escapeRegex, toId } from "../../utils/http.js";

export const PUBLIC_FILTER = { status: "active", isDeleted: { $ne: true }, sellerActive: { $ne: false } };

// Joins the category and the safe part of the seller profile.
export const joinStages = [
  { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
  {
    $lookup: {
      from: "users",
      localField: "sellerId",
      foreignField: "_id",
      pipeline: [{ $project: { name: 1, businessName: 1, profileImage: 1, createdAt: 1 } }],
      as: "seller",
    },
  },
  { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
  { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
];

const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  price_asc: { price: 1, createdAt: -1 },
  price_desc: { price: -1, createdAt: -1 },
  popular: { views: -1, createdAt: -1 },
};

export function buildFilter(query, base = {}) {
  const filter = { ...base };
  const text = (value) => (typeof value === "string" ? value.trim().slice(0, 80) : "");

  if (text(query.search)) {
    const regex = { $regex: escapeRegex(text(query.search)), $options: "i" };
    filter.$or = [{ title: regex }, { description: regex }];
  }
  if (text(query.category)) filter.categoryId = toId(query.category, "category");
  if (text(query.condition)) filter.condition = { $in: text(query.condition).split(",") };
  if (text(query.location)) filter.location = { $regex: escapeRegex(text(query.location)), $options: "i" };

  const min = Number(query.minPrice);
  const max = Number(query.maxPrice);
  if (min > 0 || max > 0) {
    filter.price = {};
    if (min > 0) filter.price.$gte = min;
    if (max > 0) filter.price.$lte = max;
  }
  return filter;
}

export async function findListings(filter, { sort = "newest", skip = 0, limit = 9 } = {}) {
  const [items, total] = await Promise.all([
    col("listings")
      .aggregate([
        { $match: filter },
        { $sort: { ...(SORTS[sort] || SORTS.newest), _id: 1 } },
        { $skip: skip },
        { $limit: limit },
        ...joinStages,
      ])
      .toArray(),
    col("listings").countDocuments(filter),
  ]);
  return { items, total };
}
