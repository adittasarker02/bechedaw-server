import { Router } from "express";
import { adminOnly, buyerOnly, sellerOnly, verifyToken } from "../../middlewares/auth.js";
import * as c from "./orders.controller.js";

const router = Router();

router.post("/", buyerOnly, c.create);
router.get("/my", buyerOnly, c.myOrders);
router.get("/sales", sellerOnly, c.mySales);
router.get("/admin", adminOnly, c.adminOrders);
router.get("/:id", verifyToken, c.details);
router.patch("/:id/action", buyerOnly, c.act);
router.patch("/:id/refund", adminOnly, c.refundDecision);

export default router;
