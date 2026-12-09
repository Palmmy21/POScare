/**
 * Forecasting helpers (pure functions, unit-testable).
 *  • Sales: day-of-week moving average — forecast for a weekday = mean of the last N same weekdays.
 *  • Ingredients: average daily usage over the last 7–14 days → days of cover + suggested order qty.
 */

export interface DailyPoint { date: string; revenue: number; orders: number }

const DOW_TH = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const dow = (iso: string) => new Date(iso + "T00:00:00Z").getUTCDay();

/**
 * @param history daily totals (missing days = no sales = 0)
 * @param today   YYYY-MM-DD (store local)
 * @param weeks   how many same-weekdays to average
 */
export function forecastSales(history: DailyPoint[], today: string, horizon = 7, weeks = 4) {
  const byDate = new Map(history.map((h) => [h.date, h]));
  const out: { date: string; label: string; revenue: number; orders: number; samples: number }[] = [];

  for (let i = 0; i < horizon; i++) {
    const target = addDays(today, i);
    let rev = 0, ord = 0, n = 0;
    for (let w = 1; w <= weeks; w++) {
      const past = addDays(target, -7 * w);
      if (past >= today) continue; // only use fully past days
      const p = byDate.get(past);
      // count days before the store had any data as "no sample", not as zero sales
      if (!p && past < (history[0]?.date ?? today)) continue;
      rev += p?.revenue ?? 0;
      ord += p?.orders ?? 0;
      n++;
    }
    out.push({
      date: target,
      label: `${DOW_TH[dow(target)]} ${target.slice(8)}/${target.slice(5, 7)}`,
      revenue: n ? Math.round(rev / n) : 0,
      orders: n ? Math.round(ord / n) : 0,
      samples: n,
    });
  }
  return out;
}

export interface IngredientForecastInput {
  id: string;
  name: string;
  unit: string;
  current_stock: number;
  min_stock: number;
  cost_per_unit: number;
  usage: { day: string; used: number }[]; // daily net usage
}

export interface IngredientForecast {
  id: string;
  name: string;
  unit: string;
  current_stock: number;
  min_stock: number;
  avg_daily_usage: number;
  days_left: number | null; // null = no usage
  suggested_order: number;
  suggested_cost: number;
  status: "out" | "critical" | "low" | "ok" | "idle";
}

/**
 * @param lookbackDays window used for the average (7–14)
 * @param coverDays    how many days the next purchase should last
 */
export function forecastIngredients(items: IngredientForecastInput[], lookbackDays = 14, coverDays = 7): IngredientForecast[] {
  return items
    .map((it) => {
      const total = it.usage.reduce((s, u) => s + Math.max(0, u.used), 0);
      const avg = total / lookbackDays;
      const daysLeft = avg > 0 ? it.current_stock / avg : null;
      // order enough for coverDays of usage + safety stock (min_stock), minus what we have
      const target = avg * coverDays + it.min_stock;
      const suggested = Math.max(0, Math.ceil(target - it.current_stock));
      let status: IngredientForecast["status"] = "ok";
      if (it.current_stock <= 0) status = "out";
      else if (daysLeft !== null && daysLeft < 2) status = "critical";
      else if (it.current_stock <= it.min_stock || (daysLeft !== null && daysLeft < coverDays)) status = "low";
      else if (avg === 0) status = "idle";
      return {
        id: it.id,
        name: it.name,
        unit: it.unit,
        current_stock: it.current_stock,
        min_stock: it.min_stock,
        avg_daily_usage: avg,
        days_left: daysLeft,
        suggested_order: suggested,
        suggested_cost: suggested * it.cost_per_unit,
        status,
      };
    })
    .sort((a, b) => (a.days_left ?? Infinity) - (b.days_left ?? Infinity));
}
