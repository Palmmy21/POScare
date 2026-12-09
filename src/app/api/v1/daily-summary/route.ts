import { NextResponse } from "next/server";
import { one, query } from "@/lib/db";
import { sha256 } from "@/lib/auth";

/**
 * Accounting sync: GET /api/v1/daily-summary?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Header: x-api-key: <key generated in Settings>
 * Excludes unpaid (PENDING) and cancelled bills.
 */
export async function GET(req: Request) {
  const key = req.headers.get("x-api-key") ?? "";
  if (!key) return NextResponse.json({ error: "missing x-api-key" }, { status: 401 });
  const store = await one<{ id: string; name: string; slug: string }>("select id, name, slug from stores where api_key_hash = $1", [sha256(key)]);
  if (!store) return NextResponse.json({ error: "invalid api key" }, { status: 401 });

  const url = new URL(req.url);
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const to = url.searchParams.get("to") ?? new Date().toISOString().slice(0, 10);
  const from = url.searchParams.get("from") ?? to;
  if (!re.test(from) || !re.test(to)) return NextResponse.json({ error: "from/to must be YYYY-MM-DD" }, { status: 400 });
  if ((Date.parse(to) - Date.parse(from)) / 86400000 > 366) return NextResponse.json({ error: "range too large (max 366 days)" }, { status: 400 });

  const days = await query(
    `select business_date::text as date, order_count::int, revenue::float8, cogs::float8, gross_profit::float8,
            cash_sales::float8, promptpay_sales::float8, qr_orders::int, pos_orders::int
       from daily_sales_summary where store_id = $1 and business_date between $2 and $3 order by business_date`,
    [store.id, from, to],
  );
  return NextResponse.json({ store, currency: "THB", from, to, days });
}
