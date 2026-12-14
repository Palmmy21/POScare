# CareVix POS

Restaurant POS + QR ordering + floor plan + pay-first / pay-later bills + recipe-level costing + stock (with AI receipt OCR) + P&L + CRM. Next.js 15 (App Router) · Tailwind · **Neon Postgres** · Recharts · PromptPay QR.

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
5. Optional: SMS for the sign-up OTP — `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_FROM`, or `SMS_WEBHOOK_URL` (+ `SMS_WEBHOOK_TOKEN`) for any other provider. Without them sign-up runs in **test mode** and shows the code on screen.
6. Optional: automatic slip check — `SLIPOK_API_KEY` + `SLIPOK_BRANCH_ID`, or `EASYSLIP_API_KEY`. Customers attach their PromptPay slip and the order is marked paid when the bank confirms the transfer. Without them staff confirm PromptPay payments by hand.
7. Optional: set `ANTHROPIC_API_KEY` on Vercel to turn on **AI receipt OCR** (Inventory → สแกนบิล AI). Without it the rest of the app works and the dialog explains what to set.

## Where things are

| Area | Path |
|---|---|
| Schema, transactional functions (create_order, void_order, restock WAC, …) | `db/migrations/001_init.sql` |
| Demo data + 3 weeks of simulated sales | `db/migrations/002_demo_seed.sql` |
| Product sizes (price + recipe per size), `save_product` | `db/migrations/003_product_sizes.sql` |
| Floor plan, pay-later tabs, new-order alerts, CRM customers, expenses + P&L, bulk restock | `db/migrations/004_tables_paylater_crm_finance.sql` |
| Phone OTP sign-up, store theme / logo / QR design columns | `db/migrations/005_signup_otp_branding.sql` |
| Sign-up wizard (phone → OTP → account → store → payment → look) | `src/components/onboarding/wizard.tsx`, `src/actions/auth.ts` |
| Customer-page theme, decorated table QR (SVG → PNG / print) | `src/lib/theme.ts`, `src/components/branding/*`, `src/app/(staff)/branding` |
| AI receipt OCR (Claude, structured JSON output) | `src/lib/receipt-ocr.ts` |
| New-order pulse (polled by the staff shell: sound, vibration, notification, red banner) | `src/app/api/staff/pulse`, `src/components/staff/pulse.tsx` |
| Customer QR menu / order tracking | `src/app/s/[slug]` |
| Online order link `/s/{slug}?mode=online` (pickup / delivery, name + phone required), share card in Settings | `src/lib/link-order.ts`, `src/app/s/[slug]/customer-menu.tsx`, `src/app/(staff)/settings` |
| Automatic slip check (SlipOK / EasySlip), one transfer pays once (`payment_slips`, `pay_order_by_slip`) | `src/lib/slip-verify.ts`, `src/components/slip-upload.tsx`, `db/migrations/007_link_order_slips.sql` |
| POS, tables, queue, inventory, customers, menu & BOM, P&L, dashboard, settings | `src/app/(staff)/*` |
| Server actions (all DB writes, scoped to the session's store) | `src/actions/*` |
| Forecasting (day-of-week moving average, days of cover) | `src/lib/forecast.ts` |
| Accounting API `GET /api/v1/daily-summary?from&to` (`x-api-key`) | `src/app/api/v1` |

`npm run db:test` runs SQL tests in memory: seed, void + stock return, stock guard, modifier validation, sizes (migrating an existing store, per-size price / stock / COGS, size validation, tenant checks), and tables / pay-later / CRM / P&L (`scripts/test-tables.mjs`).

## Design notes

- **Floor plan & alerts**: managers draw the plan (drag on a 24×24 grid, zones, shapes). A QR order is "unseen" until a staff member accepts it; the staff shell polls `/api/staff/pulse` (4s visible / 15s hidden) and rings, vibrates, shows a browser notification and a flashing red banner, and the table blinks red on the plan.
- **Sign-up**: 7-step wizard. A 4-digit OTP (hashed, 5-minute expiry, 5 attempts, 60 s resend cooldown, per-phone and per-IP hourly limits) proves the phone; the verified state lives in a short-lived httpOnly cookie that account creation consumes. Login accepts email or phone.
- **Branding**: one base colour generates the `brand-50…900` scale for the customer pages (very light colours are darkened so white text stays readable). Table QR cards are SVG (error-correction H when the logo is on), exported as PNG or printed 4 per A4 page.
- **Pay first / pay later**: per store (`BEFORE`, `AFTER`, `BOTH`). A pay-later order goes straight to the kitchen and stays open on its table; `settle_orders` pays every bill of a table in one transaction.
- **P&L**: revenue − COGS (snapshotted at sale) − waste − stock shrinkage − operating expenses = net profit, per month.
- **CRM**: customers keyed by phone; visits, spend, points and segments (VIP, regulars, new, lapsed) are computed from paid orders.

- **Online order link**: `?mode=online` hides the table picker and asks for pickup or delivery (address goes in the order note), name and phone. The order's table column reads "รับที่ร้าน · name" / "ส่ง · name". Payment: PromptPay now, or pay on pickup / delivery (a pay-later bill) when the store's payment mode allows it.
- **Slip check**: the slip's QR is read in the customer's browser (jsQR); only its text is sent. The server asks SlipOK / EasySlip for the bank's record and pays the order only when the amount equals the bill, the receiver matches the store's PromptPay ID (masked digits), the transfer is not older than the order, and the reference has never paid before. Anything else → staff confirm by hand as before.

- **Sizes**: a menu item can have sizes (S/M/L, 16oz/22oz …). Each size has its own price and its own recipe, so stock deduction, cost and margin are exact per size. The menu editor shows cost, profit and margin per size and a side-by-side size comparison; sales reports list each size separately.

- **Neon instead of Supabase** → own auth (scrypt + DB sessions, httpOnly cookie); status updates by 3‑second polling only while the tab is visible; menu images stored as ≤100KB WebP in Postgres and served with immutable cache headers.
- **Stock integrity**: every order is one plpgsql call that locks the ingredient rows in id order, checks stock, snapshots COGS at weighted-average cost and deducts — atomically. A trigger blocks any stock change made outside these functions.
- **Multi-tenant**: every table has `store_id`; server code always takes the store from the session, never from the client.
- Out of scope (phase 1): thermal printers, full tax invoices, staff/time tracking.
