import { Router } from "express";
import { adminOnly } from "../../middlewares/auth.js";
import * as c from "./categories.controller.js";

const router = Router();

router.get("/", c.listPublic);
router.get("/admin", adminOnly, c.listAll);
router.post("/", adminOnly, c.create);
router.patch("/:id", adminOnly, c.update);
router.delete("/:id", adminOnly, c.remove);

export default router;
