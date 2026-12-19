import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { notFound, errorHandler } from "./middlewares/error.js";
import routes from "./routes.js";

const app = express();

// Unknown origins get no CORS headers. They are not rejected outright,
// because the payment gateway posts back to us from its own origin.
app.use(cors({ origin: [env.clientUrl], credentials: true }));
app.use(express.json({ limit: "3mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => res.json({ success: true, message: "Bechedaw API is running" }));

app.use("/api/v1", async (req, res, next) => {
  await connectDB();
  next();
});
app.use("/api/v1", routes);

app.use(notFound);
app.use(errorHandler);

export default app;
