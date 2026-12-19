import { createRemoteJWKSet, jwtVerify } from "jose";
import { env } from "../config/env.js";
import { col } from "../config/db.js";
import { ApiError, toId } from "../utils/http.js";

// Public keys published by BetterAuth's JWT plugin on the frontend.
const jwks = createRemoteJWKSet(new URL(`${env.clientUrl}/api/auth/jwks`));

async function readUser(req) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) return null;

  let payload;
  try {
    ({ payload } = await jwtVerify(header.slice(7), jwks, {
      issuer: env.clientUrl,
      audience: env.clientUrl,
    }));
  } catch {
    throw new ApiError(401, "Your session token is invalid or expired");
  }

  // Role and ban state come from the database, so admin changes apply immediately.
  const user = await col("users").findOne({ _id: toId(payload.sub, "user") });
  if (!user) throw new ApiError(401, "Account not found");
  if (user.isBanned) throw new ApiError(403, "Your account has been banned");
  return user;
}

export async function verifyToken(req, res, next) {
  req.user = await readUser(req);
  if (!req.user) throw new ApiError(401, "Please log in to continue");
  next();
}

export async function optionalAuth(req, res, next) {
  req.user = await readUser(req).catch(() => null);
  next();
}

export const requireRole =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user?.role)) {
      throw new ApiError(403, "You do not have permission to do this");
    }
    next();
  };

export function requireApprovedSeller(req, res, next) {
  if (req.user?.role !== "seller" || req.user.sellerStatus !== "approved") {
    throw new ApiError(403, "Only approved sellers can do this");
  }
  next();
}

export const adminOnly = [verifyToken, requireRole("admin")];
export const sellerOnly = [verifyToken, requireApprovedSeller];
export const buyerOnly = [verifyToken, requireRole("user", "seller")];
