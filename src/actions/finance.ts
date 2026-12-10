"use server";
import { revalidatePath } from "next/cache";
import { query, rpc } from "@/lib/db";
import { canManage, requireStore } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/utils";
import type { Expense, ProfitLoss } from "@/lib/types";

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

const monthRange = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
};
const isMonth = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

export async function fetchFinance(ym: string): Promise<{
  pl: ProfitLoss;
  expenses: Expense[];
  trend: { month: string; revenue: number; cogs: number; expenses: number; net: number }[];
}> {
  const { store, role } = await requireStore();
  if (!canManage(role)) throw new Error("forbidden");
  if (!isMonth(ym)) throw new Error("bad month");
  const { from, to } = monthRange(ym);
  const months: string[] = [];
  const [y, m] = ym.split("-").map(Number);
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    months.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  const [pl, expenses, trendRows] = await Promise.all([
    rpc<ProfitLoss>("profit_and_loss", { p_store_id: store.id, p_from: from, p_to: to }),
    query<Expense>(
      "select id, spent_on::text, category, amount::float8, note from expenses where store_id = $1 and spent_on between $2 and $3 order by spent_on desc, created_at desc",
      [store.id, from, to],
    ),
    query<{ month: string; r: ProfitLoss }>(
      `select to_char(m, 'YYYY-MM') as month,
              profit_and_loss($1, m::date, (m + interval '1 month' - interval '1 day')::date) as r
         from unnest($2::date[]) m`,
      [store.id, `{${months.map((x) => x + "-01").join(",")}}`],
    ),
  ]);
  return {
    pl,
    expenses,
    trend: trendRows.map((t) => ({ month: t.month, revenue: Number(t.r.revenue), cogs: Number(t.r.cogs), expenses: Number(t.r.expenses), net: Number(t.r.net_profit) })),
  };
}

export async function saveExpense(input: { spent_on: string; category: string; amount: number; note?: string }): Promise<Result> {
  const { store, role, userId } = await requireStore();
  if (!canManage(role)) return { ok: false, error: "เฉพาะผู้จัดการร้าน" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.spent_on)) return { ok: false, error: "วันที่ไม่ถูกต้อง" };
  if (!(input.amount > 0)) return { ok: false, error: "จำนวนเงินต้องมากกว่า 0" };
  if (!input.category.trim()) return { ok: false, error: "เลือกหมวดค่าใช้จ่าย" };
  try {
    await query("insert into expenses (store_id, spent_on, category, amount, note, created_by) values ($1, $2, $3, $4, nullif(trim($5), ''), $6)", [
      store.id, input.spent_on, input.category.trim().slice(0, 40), input.amount, input.note ?? "", userId,
    ]);
    revalidatePath("/finance");
    return { ok: true, data: null };
  } catch (e) {
    return { ok: false, error: rpcErrorMessage(e as Error) };
  }
}

export async function deleteExpense(id: string): Promise<Result> {
  const { store, role } = await requireStore();
  if (!canManage(role)) return { ok: false, error: "เฉพาะผู้จัดการร้าน" };
  await query("delete from expenses where id = $1 and store_id = $2", [id, store.id]);
  revalidatePath("/finance");
  return { ok: true, data: null };
}
