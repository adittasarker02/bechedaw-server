# Bechedaw.com (Server)

Express + MongoDB REST API for **Bechedaw.com - Community Buy & Sell Marketplace for Pre-Owned Goods**.

- **Live API:** `https://bechedaw-client-livid.vercel.app/`
- **Client repository:** see `https://github.com/adittasarker02/bechedaw-client`

## Purpose

Provides verified-seller workflows, moderated listings, search, orders, SSLCommerz payments, reviews, aggregated analytics and the AI shopping assistant for the Bechedaw.com front end.

## Test credentials (after `npm run seed`)

Password for all: `Demo@1234`. Admin `admin@bechedaw.com`, Seller `seller@bechedaw.com`, Buyer `buyer@bechedaw.com`, Pending seller `pending@bechedaw.com`.

## Key features

- **Modular layout**: `src/modules/<feature>/{routes,controller,service}`.
- **Challenge 3 - JWT + RBAC**: BetterAuth (on the client) issues JWTs; this API verifies them with `jose` against the public JWKS at `CLIENT_URL/api/auth/jwks`, then loads the user from MongoDB so bans and role changes apply immediately. Middleware: `verifyToken`, `requireRole`, `requireApprovedSeller`. Pending sellers are blocked from seller APIs. Every order/listing action checks ownership.
- **Challenge 2 - search**: `GET /api/v1/listings` supports `search`, `category`, `minPrice`, `maxPrice`, `condition`, `location`, `sort` (`newest`, `price_asc`, `price_desc`, `popular`), `page`, `limit`, all via MongoDB operators.
- **Challenge 4 - aggregation**: `/stats/admin|seller|user` use `$match`, `$group`, `$project`, `$lookup`, `$sort`, `$facet` for revenue, order and listing trends, status distribution, popular categories and approval trends.
- **Payments (SSLCommerz)**: amount always read from the database, unique transaction ID, server-side validation with the gateway, idempotent callback, partial unique index so an order can have only one paid payment, no payment for cancelled orders.
- **Challenge 1 - AI**: `POST /api/v1/ai/chat` finds candidate listings in MongoDB, sends only public fields to Gemini, and returns cards built from database records so listings cannot be invented. The key stays in the server environment. If the AI is down, a basic search answer is returned.
- Reviews only for delivered orders and once per order (unique index). Soft-deleted listings keep order history intact. Notifications collection (8th collection).

## Collections

`users`, `categories`, `listings`, `orders`, `payments`, `reviews`, `sellerApplications`, `notifications` (plus BetterAuth's `session`, `account`, `verification`, `jwks`).

## Run locally

```bash
cp .env.example .env     # fill in values
npm install
npm run seed             # demo data (wipes the database named in MONGODB_DB)
npm run dev              # http://localhost:5000
```

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI`, `MONGODB_DB` | MongoDB connection (use the same DB as the client) |
| `CLIENT_URL` | Front-end URL, used for CORS, JWKS and payment redirects |
| `SERVER_URL` | This API's public URL, used for gateway callbacks |
| `SSLCZ_STORE_ID`, `SSLCZ_STORE_PASSWORD`, `SSLCZ_IS_LIVE` | SSLCommerz sandbox credentials |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI assistant |
| `IMGBB_API_KEY` | Optional image host. Without it images are stored compressed in MongoDB |

## Deploy to Vercel

Import the repository, add the variables above, deploy. `vercel.json` routes every path to `api/index.js`, which exports the Express app.

## API overview

`/users`, `/seller-applications`, `/categories`, `/listings`, `/orders`, `/payments`, `/reviews`, `/notifications`, `/stats`, `/ai`, `/uploads` under `/api/v1`.

## npm packages used

`express`, `cors`, `dotenv`, `mongodb`, `jose`, `zod`, `better-auth` (password hashing for the seed script).
