import { Router } from "express";
import { adminOnly, buyerOnly, verifyToken } from "../../middlewares/auth.js";
import * as c from "./users.controller.js";

const router = Router();

router.get("/me", verifyToken, c.me);
router.patch("/me", verifyToken, c.updateMe);
router.get("/wishlist", buyerOnly, c.wishlist);
router.post("/wishlist/:listingId", buyerOnly, c.toggleWishlist);
router.get("/", adminOnly, c.list);
router.get("/:id", adminOnly, c.details);
router.patch("/:id/ban", adminOnly, c.setBan);
router.patch("/:id/promote", adminOnly, c.promote);
router.patch("/:id/suspend", adminOnly, c.suspend);

export default router;
