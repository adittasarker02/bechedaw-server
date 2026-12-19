import { z } from "zod";
import { col } from "../../config/db.js";
import { ApiError, ok, toId, validate } from "../../utils/http.js";

const schema = z.object({
  name: z.string().trim().min(2).max(50),
  description: z.string().trim().max(300).default(""),
  image: z.string().trim().min(1, "An image is required"),
  isActive: z.boolean().default(true),
});

const withCounts = (match) =>
  col("categories")
    .aggregate([
      { $match: match },
      {
        $lookup: {
          from: "listings",
          localField: "_id",
          foreignField: "categoryId",
          pipeline: [{ $match: { status: "active", isDeleted: { $ne: true }, sellerActive: { $ne: false } } }],
          as: "items",
        },
      },
      { $addFields: { listingCount: { $size: "$items" } } },
      { $project: { items: 0 } },
      { $sort: { name: 1 } },
    ])
    .toArray();

export const listPublic = async (req, res) => ok(res, await withCounts({ isActive: true }));
export const listAll = async (req, res) => ok(res, await withCounts({}));

export async function create(req, res) {
  const data = validate(schema, req.body);
  const doc = { ...data, createdAt: new Date() };
  await col("categories").insertOne(doc);
  ok(res, doc, {}, 201);
}

export async function update(req, res) {
  const data = validate(schema, req.body);
  const doc = await col("categories").findOneAndUpdate(
    { _id: toId(req.params.id) },
    { $set: data },
    { returnDocument: "after" }
  );
  if (!doc) throw new ApiError(404, "Category not found");
  ok(res, doc);
}

export async function remove(req, res) {
  const _id = toId(req.params.id);
  if (await col("listings").countDocuments({ categoryId: _id })) {
    throw new ApiError(409, "This category has listings. Deactivate it instead of deleting.");
  }
  const result = await col("categories").deleteOne({ _id });
  if (!result.deletedCount) throw new ApiError(404, "Category not found");
  ok(res, null);
}
