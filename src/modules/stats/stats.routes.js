import { Router } from "express";
import { col } from "../../config/db.js";
import { adminOnly, buyerOnly, sellerOnly } from "../../middlewares/auth.js";
import { ok } from "../../utils/http.js";

const router = Router();

const month = { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "Asia/Dhaka" } };
const run = (name, pipeline) => col(name).aggregate(pipeline).toArray();
const countBy = (name, match, field) =>
  run(name, [
    { $match: match },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
    { $project: { _id: 0, name: "$_id", count: 1 } },
  ]);
const monthly = (name, match, extra = {}) =>
  run(name, [
    { $match: match },
    { $group: { _id: month, count: { $sum: 1 }, ...extra } },
    { $sort: { _id: -1 } },
    { $limit: 6 },
    { $sort: { _id: 1 } },
    { $addFields: { month: "$_id" } },
    { $project: { _id: 0 } },
  ]);
const total = async (name, match, field = "amount") =>
  (await run(name, [{ $match: match }, { $group: { _id: null, sum: { $sum: `$${field}` } } }]))[0]?.sum || 0;

const popularCategories = (match) =>
  run("listings", [
    { $match: match },
    { $group: { _id: "$categoryId", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 6 },
    { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
    { $unwind: "$category" },
    { $project: { _id: 0, name: "$category.name", count: 1 } },
  ]);

router.get("/admin", adminOnly, async (req, res) => {
  const live = { isDeleted: { $ne: true } };
  const paid = { paymentStatus: "paid" };
  const [
    totalUsers, roles, sellerStatuses, listingStatus, totalOrders, revenue,
    listingTrend, orderTrend, revenueTrend, categories, applications, approvalTrend,
  ] = await Promise.all([
    col("users").countDocuments({}),
    countBy("users", {}, "role"),
    countBy("users", { role: "seller" }, "sellerStatus"),
    countBy("listings", live, "status"),
    col("orders").countDocuments({}),
    total("payments", { status: "paid" }),
    monthly("listings", live),
    monthly("orders", {}),
    monthly("orders", paid, { revenue: { $sum: "$amount" } }),
    popularCategories(live),
    countBy("sellerApplications", {}, "status"),
    run("sellerApplications", [
      {
        $group: {
          _id: month,
          approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
        },
      },
      { $sort: { _id: -1 } },
      { $limit: 6 },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, month: "$_id", approved: 1, rejected: 1, pending: 1 } },
    ]),
  ]);
  ok(res, {
    totalUsers,
    totalSellers: roles.find((r) => r.name === "seller")?.count || 0,
    sellerStatuses, listingStatus, totalOrders, revenue,
    listingTrend, orderTrend, revenueTrend, categories, applications, approvalTrend,
  });
});

router.get("/seller", sellerOnly, async (req, res) => {
  const sellerId = req.user._id;
  const listings = { sellerId, isDeleted: { $ne: true } };
  const sales = { sellerId, paymentStatus: "paid" };
  const [listingStatus, totalOrders, revenue, pendingShipments, orderTrend, categories, recentOrders, rating] =
    await Promise.all([
      countBy("listings", listings, "status"),
      col("orders").countDocuments(sales),
      total("orders", sales),
      col("orders").countDocuments({ sellerId, status: "confirmed" }),
      monthly("orders", sales, { revenue: { $sum: "$amount" } }),
      popularCategories(listings),
      col("orders").find(sales).sort({ createdAt: -1 }).limit(5).toArray(),
      run("reviews", [
        { $match: { sellerId } },
        { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
      ]),
    ]);
  ok(res, {
    totalListings: listingStatus.reduce((sum, s) => sum + s.count, 0),
    listingStatus, totalOrders, revenue, pendingShipments, orderTrend, categories, recentOrders,
    rating: rating[0] || { average: 0, count: 0 },
  });
});

router.get("/user", buyerOnly, async (req, res) => {
  const buyerId = req.user._id;
  const [totalOrders, spent, orderStatus, orderTrend, recentOrders, recentReviews] = await Promise.all([
    col("orders").countDocuments({ buyerId }),
    total("orders", { buyerId, paymentStatus: "paid" }),
    countBy("orders", { buyerId }, "status"),
    monthly("orders", { buyerId }),
    col("orders").find({ buyerId }).sort({ createdAt: -1 }).limit(5).toArray(),
    col("reviews").find({ reviewerId: buyerId }).sort({ createdAt: -1 }).limit(3).toArray(),
  ]);
  ok(res, {
    totalOrders, spent, orderStatus, orderTrend, recentOrders, recentReviews,
    wishlistCount: req.user.wishlist?.length || 0,
  });
});

export default router;
