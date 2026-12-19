import { Router } from "express";
import { z } from "zod";
import { col } from "../../config/db.js";
import { adminOnly, verifyToken, requireRole } from "../../middlewares/auth.js";
import { ApiError, ok, toId, validate, paging, pageMeta } from "../../utils/http.js";
import { notify } from "../notifications/notifications.service.js";
import { syncSellerListings } from "../users/users.service.js";

const router = Router();

router.get("/me", verifyToken, async (req, res) => {
  const latest = await col("sellerApplications").find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(1).next();
  ok(res, latest);
});

router.post("/", verifyToken, requireRole("user"), async (req, res) => {
  const data = validate(
    z.object({
      businessName: z.string().trim().min(3).max(80),
      businessDescription: z.string().trim().min(20, "Describe your business in at least 20 characters").max(500),
      nidOrDocument: z
        .string()
        .regex(/^(https:\/\/|data:image\/(jpeg|png|webp);base64,)/, "Upload your NID or document image")
        .max(1500000),
    }),
    req.body
  );
  if (await col("sellerApplications").countDocuments({ userId: req.user._id, status: "pending" })) {
    throw new ApiError(409, "You already have an application under review");
  }
  const doc = { ...data, userId: req.user._id, status: "pending", reviewedBy: null, reviewedAt: null, createdAt: new Date() };
  await col("sellerApplications").insertOne(doc);
  const admins = await col("users").find({ role: "admin" }).project({ _id: 1 }).toArray();
  await notify(admins.map((a) => a._id), "New seller application", data.businessName, "/dashboard/admin/sellers");
  ok(res, doc, {}, 201);
});

router.get("/", adminOnly, async (req, res) => {
  const page = paging(req.query, 10);
  const filter = req.query.status ? { status: String(req.query.status) } : {};
  const [items, total] = await Promise.all([
    col("sellerApplications")
      .aggregate([
        { $match: filter },
        { $sort: { createdAt: -1 } },
        { $skip: page.skip },
        { $limit: page.limit },
        {
          $lookup: {
            from: "users",
            localField: "userId",
            foreignField: "_id",
            pipeline: [{ $project: { name: 1, email: 1 } }],
            as: "user",
          },
        },
        { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
      ])
      .toArray(),
    col("sellerApplications").countDocuments(filter),
  ]);
  ok(res, items, pageMeta(total, page));
});

router.patch("/:id", adminOnly, async (req, res) => {
  const { decision } = validate(z.object({ decision: z.enum(["approved", "rejected"]) }), req.body);
  const application = await col("sellerApplications").findOneAndUpdate(
    { _id: toId(req.params.id), status: "pending" },
    { $set: { status: decision, reviewedBy: req.user._id, reviewedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!application) throw new ApiError(404, "Pending application not found");

  const approved = decision === "approved";
  await col("users").updateOne(
    { _id: application.userId, role: { $ne: "admin" } },
    {
      $set: approved
        ? {
            role: "seller",
            sellerStatus: "approved",
            businessName: application.businessName,
            businessDescription: application.businessDescription,
          }
        : { role: "user", sellerStatus: "rejected" },
    }
  );
  await syncSellerListings(application.userId);
  await notify(
    application.userId,
    approved ? "Seller application approved" : "Seller application rejected",
    approved ? "You can now create listings" : "You can update your details and apply again",
    approved ? "/dashboard/seller" : "/dashboard/user/become-seller"
  );
  ok(res, application);
});

export default router;
