import "dotenv/config";

const trim = (url) => (url || "").replace(/\/+$/, "");

export const env = {
  port: process.env.PORT || 5000,
  mongoUri: process.env.MONGODB_URI,
  dbName: process.env.MONGODB_DB || "bechedaw",
  clientUrl: trim(process.env.CLIENT_URL || "http://localhost:3000"),
  serverUrl: trim(process.env.SERVER_URL || "http://localhost:5000"),
  sslcz: {
    storeId: process.env.SSLCZ_STORE_ID,
    password: process.env.SSLCZ_STORE_PASSWORD,
    baseUrl:
      trim(process.env.SSLCZ_BASE_URL) ||
      (process.env.SSLCZ_IS_LIVE === "true"
        ? "https://securepay.sslcommerz.com"
        : "https://sandbox.sslcommerz.com"),
  },
  gemini: {
    key: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL || "gemini-flash-latest",
  },
  imgbbKey: process.env.IMGBB_API_KEY,
};
