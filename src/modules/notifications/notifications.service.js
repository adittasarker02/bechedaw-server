import { col } from "../../config/db.js";

export async function notify(userIds, title, message, link = "/dashboard") {
  const list = [userIds].flat().filter(Boolean);
  if (!list.length) return;
  const createdAt = new Date();
  await col("notifications").insertMany(
    list.map((userId) => ({ userId, title, message, link, isRead: false, createdAt }))
  );
}
