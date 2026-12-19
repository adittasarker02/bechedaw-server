import { Router } from "express";
import { z } from "zod";
import { col } from "../../config/db.js";
import { env } from "../../config/env.js";
import { ApiError, ok, validate } from "../../utils/http.js";
import { askGemini, findCandidates } from "./ai.service.js";

const router = Router();

// Small per-instance limiter to protect the free AI quota.
const hits = new Map();
function limit(req, res, next) {
  const key = req.headers["x-forwarded-for"] || req.socket.remoteAddress;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (recent.length >= 12) throw new ApiError(429, "You are sending messages too quickly. Wait a minute.");
  hits.set(key, [...recent, now]);
  next();
}

const card = ({ _id, title, price, location, images, condition }) => ({
  _id, title, price, location, condition, image: images[0],
});

router.post("/chat", limit, async (req, res) => {
  const { messages } = validate(
    z.object({
      messages: z
        .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().trim().min(1).max(600) }))
        .min(1)
        .max(12),
    }),
    req.body
  );
  const asked = messages.filter((m) => m.role === "user").slice(-3).map((m) => m.text).join(" ");
  const { matched, candidates, budget } = await findCandidates(asked);

  try {
    if (!env.gemini.key) throw new Error("GEMINI_API_KEY is not set");
    const categories = (await col("categories").find({ isActive: true }).toArray()).map((c) => c.name);
    const answer = await askGemini(messages, candidates, categories);
    // Cards are built from database records, so only real listings can be shown.
    const listings = (answer.listingIds || [])
      .map((id) => candidates.find((l) => String(l._id) === id))
      .filter(Boolean)
      .slice(0, 4)
      .map(card);
    ok(res, { reply: answer.reply, listings });
  } catch (error) {
    console.error("Assistant error:", error.message);
    const listings = matched.slice(0, 4).map(card);
    ok(res, {
      fallback: true,
      listings,
      reply: listings.length
        ? `The AI service is unavailable right now, so here is a basic search${budget ? ` under ৳${budget}` : ""}.`
        : "The AI service is unavailable right now. Try the search on the Browse Listings page.",
    });
  }
});

export default router;
