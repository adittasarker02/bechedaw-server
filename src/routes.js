import { Router } from "express";
import users from "./modules/users/users.routes.js";
import sellerApplications from "./modules/sellerApplications/sellerApplications.routes.js";
import categories from "./modules/categories/categories.routes.js";
import listings from "./modules/listings/listings.routes.js";
import orders from "./modules/orders/orders.routes.js";
import payments from "./modules/payments/payments.routes.js";
import reviews from "./modules/reviews/reviews.routes.js";
import notifications from "./modules/notifications/notifications.routes.js";
import stats from "./modules/stats/stats.routes.js";
import ai from "./modules/ai/ai.routes.js";
import uploads from "./modules/uploads/uploads.routes.js";

const router = Router();

router.use("/users", users);
router.use("/seller-applications", sellerApplications);
router.use("/categories", categories);
router.use("/listings", listings);
router.use("/orders", orders);
router.use("/payments", payments);
router.use("/reviews", reviews);
router.use("/notifications", notifications);
router.use("/stats", stats);
router.use("/ai", ai);
router.use("/uploads", uploads);

export default router;
