import { Router } from "express";
import { z } from "zod";
import { col } from "../../config/db.js";
import { adminOnly, buyerOnly } from "../../middlewares/auth.js";
import { ApiError, ok, toId, validate, paging, pageMeta } from "../../utils/http.js";
import { notify } from "../notifications/notifications.service.js";

const router = Router();

const withNames = (match, skip, limit) =>
  col("reviews")
    .aggregate([
      { $match: match },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $lookup: {
          from: "users",
          localField: "reviewerId",
          foreignField: "_id",
          pipeline: [{ $project: { name: 1, profileImage: 1 } }],
          as: "reviewer",
        },
      },
      { $lookup: { from: "listings", localField: "listingId", foreignField: "_id", pipeline: [{ $project: { title: 1 } }], as: "listing" } },
      { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
    ])
    .toArray();

async function paged(match, req, res) {
  const page = paging(req.query, 10);
  const [items, total] = await Promise.all([
    withNames(match, page.skip, page.limit),
    col("reviews").countDocuments(match),
  ]);
  ok(res, items, pageMeta(total, page));
}

router.get("/testimonials", async (req, res) => ok(res, await withNames({ rating: { $gte: 4 } }, 0, 3)));
router.get("/seller/:id", (req, res) => paged({ sellerId: toId(req.params.id) }, req, res));
router.get("/my", buyerOnly, (req, res) => paged({ reviewerId: req.user._id }, req, res));
router.get("/admin", adminOnly, (req, res) =>
  paged(req.query.rating ? { rating: Number(req.query.rating) } : {}, req, res)
);

router.post("/", buyerOnly, async (req, res) => {
  const data = validate(
    z.object({
      orderId: z.string(),
      rating: z.coerce.number().int().min(1).max(5),
      comment: z.string().trim().min(5, "Write at least 5 characters").max(500),
    }),
    req.body
  );
  const order = await col("orders").findOne({ _id: toId(data.orderId), buyerId: req.user._id });
  if (!order) throw new ApiError(404, "Order not found");
  if (order.status !== "delivered") throw new ApiError(409, "You can review only after delivery");
  if (await col("reviews").countDocuments({ orderId: order._id })) {
    throw new ApiError(409, "You have already reviewed this order");
  }
  const review = {
    orderId: order._id,
    reviewerId: req.user._id,
    sellerId: order.sellerId,
    listingId: order.listingId,
    rating: data.rating,
    comment: data.comment,
    createdAt: new Date(),
  };
  await col("reviews").insertOne(review);
  await notify(order.sellerId, "You received a review", `${data.rating}/5 for ${order.listingTitle}`, "/dashboard/seller");
  ok(res, review, {}, 201);
});

router.delete("/:id", adminOnly, async (req, res) => {
  const result = await col("reviews").deleteOne({ _id: toId(req.params.id) });
  if (!result.deletedCount) throw new ApiError(404, "Review not found");
  ok(res, null);
});

export default router;
