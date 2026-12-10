# POS Care

Restaurant POS + QR ordering + recipe-level costing. Next.js 15 (App Router) · Tailwind · **Neon Postgres** · Recharts · PromptPay QR.

## Run locally (no setup)

```bash
npm install
npm run dev        # http://localhost:3000
```

Without `DATABASE_URL` the app uses an embedded **PGlite** Postgres in `./.pglite`, migrates itself and creates a demo store
(login `demo@poscare.local` / `demo1234`, customer menu at `/s/chicken-care`). Delete `.pglite/` to reset.

## Use Neon

1. Create a Neon project and copy the **pooled** connection string.
2. `.env.local` → `DATABASE_URL=postgresql://...` (see `.env.example`)
3. `npm run db:migrate` (applies `db/migrations/*.sql`)
4. Deploy to Vercel with the same `DATABASE_URL`, then sign up and create the store at `/onboarding`.

## Where things are

| Area | Path |
|---|---|
| Schema, transactional functions (create_order, void_order, restock WAC, …) | `db/migrations/001_init.sql` |
| Demo data + 3 weeks of simulated sales | `db/migrations/002_demo_seed.sql` |
| Product sizes (price + recipe per size), `save_product` | `db/migrations/003_product_sizes.sql` |
| Customer QR menu / order tracking | `src/app/s/[slug]` |
| POS, queue, inventory, menu & BOM, dashboard, settings | `src/app/(staff)/*` |
| Server actions (all DB writes, scoped to the session's store) | `src/actions/*` |
| Forecasting (day-of-week moving average, days of cover) | `src/lib/forecast.ts` |
| Accounting API `GET /api/v1/daily-summary?from&to` (`x-api-key`) | `src/app/api/v1` |

`npm run db:test` runs SQL tests in memory: seed, void + stock return, stock guard, modifier validation, and sizes (migrating an existing store, per-size price / stock / COGS, size validation, tenant checks).

## Design notes

- **Sizes**: a menu item can have sizes (S/M/L, 16oz/22oz …). Each size has its own price and its own recipe, so stock deduction, cost and margin are exact per size. The menu editor shows cost, profit and margin per size and a side-by-side size comparison; sales reports list each size separately.

- **Neon instead of Supabase** → own auth (scrypt + DB sessions, httpOnly cookie); status updates by 3‑second polling only while the tab is visible; menu images stored as ≤100KB WebP in Postgres and served with immutable cache headers.
- **Stock integrity**: every order is one plpgsql call that locks the ingredient rows in id order, checks stock, snapshots COGS at weighted-average cost and deducts — atomically. A trigger blocks any stock change made outside these functions.
- **Multi-tenant**: every table has `store_id`; server code always takes the store from the session, never from the client.
- Out of scope (phase 1): thermal printers, full tax invoices, staff/time tracking.
