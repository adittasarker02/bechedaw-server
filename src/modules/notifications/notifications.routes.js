import { Router } from "express";
import { col } from "../../config/db.js";
import { verifyToken } from "../../middlewares/auth.js";
import { ok } from "../../utils/http.js";

const router = Router();
router.use(verifyToken);

router.get("/", async (req, res) => {
  const mine = { userId: req.user._id };
  const [items, unread] = await Promise.all([
    col("notifications").find(mine).sort({ createdAt: -1 }).limit(15).toArray(),
    col("notifications").countDocuments({ ...mine, isRead: false }),
  ]);
  ok(res, items, { unread });
});

router.patch("/read-all", async (req, res) => {
  await col("notifications").updateMany({ userId: req.user._id }, { $set: { isRead: true } });
  ok(res, null);
});

export default router;
