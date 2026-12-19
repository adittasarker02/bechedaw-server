import { col } from "../../config/db.js";

// Hide a seller's listings while they are banned or not approved.
export async function syncSellerListings(userId) {
  const user = await col("users").findOne({ _id: userId });
  const active = Boolean(user && !user.isBanned && user.role === "seller" && user.sellerStatus === "approved");
  await col("listings").updateMany({ sellerId: userId }, { $set: { sellerActive: active } });
}
