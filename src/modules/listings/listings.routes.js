import { Router } from "express";
import { adminOnly, sellerOnly, verifyToken, optionalAuth } from "../../middlewares/auth.js";
import * as c from "./listings.controller.js";

const router = Router();

router.get("/", c.browse);
router.get("/featured", c.featured);
router.get("/locations", c.locations);
router.get("/mine", sellerOnly, c.mine);
router.get("/admin", adminOnly, c.adminList);
router.get("/:id", optionalAuth, c.details);
router.post("/", sellerOnly, c.create);
router.patch("/:id", sellerOnly, c.update);
router.delete("/:id", verifyToken, c.remove);
router.patch("/:id/status", adminOnly, c.moderate);
router.patch("/:id/feature", adminOnly, c.feature);

export default router;
