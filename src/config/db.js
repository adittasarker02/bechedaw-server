import { MongoClient } from "mongodb";
import { env } from "./env.js";

let client;
let ready;

// Cached so that serverless invocations reuse one connection.
export function connectDB() {
  if (!ready) {
    if (!env.mongoUri) return Promise.reject(new Error("MONGODB_URI is not set"));
    client = new MongoClient(env.mongoUri);
    ready = client
      .connect()
      .then(createIndexes)
      .catch((error) => {
        ready = undefined;
        throw error;
      });
  }
  return ready;
}

export const col = (name) => client.db(env.dbName).collection(name);
export const closeDB = () => client?.close();

async function createIndexes() {
  await Promise.all([
    col("categories").createIndex({ name: 1 }, { unique: true }),
    col("listings").createIndex({ status: 1, categoryId: 1, price: 1 }),
    col("listings").createIndex({ sellerId: 1 }),
    col("orders").createIndex({ buyerId: 1 }),
    col("orders").createIndex({ sellerId: 1 }),
    col("payments").createIndex({ transactionId: 1 }, { unique: true }),
    col("payments").createIndex(
      { orderId: 1 },
      { unique: true, partialFilterExpression: { status: "paid" }, name: "one_paid_per_order" }
    ),
    col("reviews").createIndex({ orderId: 1 }, { unique: true }),
    col("notifications").createIndex({ userId: 1, createdAt: -1 }),
  ]);
}
