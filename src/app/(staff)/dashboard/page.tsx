import { redirect } from "next/navigation";
import { canManage, requireStore } from "@/lib/auth";
import { query } from "@/lib/db";
import { forecastIngredients, forecastSales, type DailyPoint } from "@/lib/forecast";
import { bangkokToday } from "@/lib/utils";
import Dashboard from "./dashboard";

export const metadata = { title: "แดชบอร์ด" };

const RANGES = { "1": 1, "7": 7, "30": 30 } as const;

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { store, role } = await requireStore();
  if (!canManage(role)) redirect("/pos");
  const r = (await searchParams).r;
  const days = RANGES[(r ?? "7") as keyof typeof RANGES] ?? 7;
  const today = bangkokToday();
  const from = addDays(today, -(days - 1));
  const prevFrom = addDays(from, -days);
  const histFrom = addDays(today, -56);

  const [summary, products, history, ingredients, usage] = await Promise.all([
    query<{ business_date: string; order_count: number; revenue: number; cogs: number; gross_profit: number; cash_sales: number; promptpay_sales: number; qr_orders: number; pos_orders: number }>(
      `select business_date::text, order_count::int, revenue::float8, cogs::float8, gross_profit::float8, cash_sales::float8,
              promptpay_sales::float8, qr_orders::int, pos_orders::int
         from daily_sales_summary where store_id = $1 and business_date between $2 and $3 order by business_date`,
      [store.id, prevFrom, today],
    ),
    query<{ product_id: string; product_name: string; quantity: number; revenue: number; cogs: number; gross_profit: number; margin_pct: number | null }>(
      `select product_id, product_name, quantity::int, revenue::float8, cogs::float8, gross_profit::float8, margin_pct::float8
         from product_performance($1, $2, $3)`,
      [store.id, from, today],
    ),
    query<DailyPoint>(
      `select business_date::text as date, revenue::float8 as revenue, order_count::int as orders
         from daily_sales_summary where store_id = $1 and business_date between $2 and $3 order by business_date`,
      [store.id, histFrom, addDays(today, -1)],
    ),
    query<{ id: string; name: string; unit: string; current_stock: number; min_stock: number; cost_per_unit: number }>(
      "select id, name, unit, current_stock::float8, min_stock::float8, cost_per_unit::float8 from ingredients where store_id = $1",
      [store.id],
    ),
    query<{ ingredient_id: string; day: string; used: number }>(
      "select ingredient_id, day::text, used::float8 from ingredient_usage($1, 14)",
      [store.id],
    ),
  ]);

  const cur = summary.filter((s) => s.business_date >= from);
  const prev = summary.filter((s) => s.business_date < from);
  const sum = (rows: typeof summary, k: keyof (typeof summary)[number]) => rows.reduce((a, x) => a + Number(x[k]), 0);
  const kpi = (rows: typeof summary) => ({
    revenue: sum(rows, "revenue"),
    cogs: sum(rows, "cogs"),
    profit: sum(rows, "gross_profit"),
    orders: sum(rows, "order_count"),
    cash: sum(rows, "cash_sales"),
    promptpay: sum(rows, "promptpay_sales"),
    qr: sum(rows, "qr_orders"),
    pos: sum(rows, "pos_orders"),
  });

  // continuous daily series (days with no sales = 0)
  const byDate = new Map(cur.map((s) => [s.business_date, s]));
  const series = Array.from({ length: days }, (_, i) => {
    const d = addDays(from, i);
    const s = byDate.get(d);
    return { date: d, label: `${d.slice(8)}/${d.slice(5, 7)}`, revenue: s?.revenue ?? 0, cogs: s?.cogs ?? 0, profit: s?.gross_profit ?? 0, orders: s?.order_count ?? 0 };
  });

  const salesForecast = forecastSales(history, today, 7, 4);
  const ingForecast = forecastIngredients(
    ingredients.map((i) => ({ ...i, usage: usage.filter((u) => u.ingredient_id === i.id) })),
    14,
    7,
  );

  return (
    <Dashboard
      range={String(days)}
      current={kpi(cur)}
      previous={kpi(prev)}
      series={series}
      products={products}
      salesForecast={salesForecast}
      ingredientForecast={ingForecast}
    />
  );
}
