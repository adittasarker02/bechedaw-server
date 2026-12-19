import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env.js";
import { verifyToken } from "../../middlewares/auth.js";
import { ApiError, ok, validate } from "../../utils/http.js";

const router = Router();

router.post("/", verifyToken, async (req, res) => {
  const { image } = validate(
    z.object({
      image: z
        .string()
        .regex(/^data:image\/(jpeg|png|webp);base64,/, "Only JPG, PNG or WEBP images are allowed")
        .max(1500000, "Image is too large"),
    }),
    req.body
  );
  // Without an ImgBB key the compressed image is stored inline in MongoDB.
  if (!env.imgbbKey) return ok(res, { url: image });

  const body = new URLSearchParams({ image: image.split(",")[1] });
  const response = await fetch(`https://api.imgbb.com/1/upload?key=${env.imgbbKey}`, { method: "POST", body });
  const data = await response.json().catch(() => ({}));
  if (!data.success) throw new ApiError(502, "Image upload failed. Please try again.");
  ok(res, { url: data.data.url });
});

export default router;
