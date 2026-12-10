"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChevronLeft, ChevronRight, Plus, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { deleteExpense, saveExpense } from "@/actions/finance";
import { bangkokToday, cn, formatPct, formatTHB } from "@/lib/utils";
import type { Expense, ProfitLoss } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/card";
import { AffixInput, Field, Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";

const CATEGORIES = ["ค่าเช่า", "ค่าแรง", "ค่าน้ำ-ไฟ", "ค่าแก๊ส", "บรรจุภัณฑ์", "การตลาด", "ค่าธรรมเนียม/แอปเดลิเวอรี่", "ซ่อมบำรุง", "อื่น ๆ"];
const C_PROFIT = "#ea580c";
const C_COST = "#a8a29e";

const thMonth = (ym: string, short = false) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("th-TH", { month: short ? "short" : "long", year: short ? "2-digit" : "numeric", timeZone: "UTC" });
};
const shift = (ym: string, d: number) => {
  const [y, m] = ym.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1 + d, 1));
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}`;
};

export default function FinanceScreen({ month, pl, expenses, trend }: {
  month: string;
  pl: ProfitLoss;
  expenses: Expense[];
  trend: { month: string; revenue: number; cogs: number; expenses: number; net: number }[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const n = (v: number | string) => Number(v ?? 0);
  const revenue = n(pl.revenue);
  const net = n(pl.net_profit);
  const gm = revenue ? (n(pl.gross_profit) / revenue) * 100 : null;
  const nm = revenue ? (net / revenue) * 100 : null;
  const prev = trend[trend.length - 2];
  const isCurrent = month === bangkokToday().slice(0, 7);

  const rows: { label: string; value: number; sub?: string; strong?: boolean; minus?: boolean }[] = [
    { label: "รายได้จากการขาย", value: revenue, sub: `${n(pl.orders).toLocaleString("th-TH")} บิล`, strong: true },
    { label: "ต้นทุนวัตถุดิบที่ขาย (COGS)", value: -n(pl.cogs), minus: true, sub: revenue ? `${((n(pl.cogs) / revenue) * 100).toFixed(1)}% ของยอดขาย` : undefined },
    { label: "กำไรขั้นต้น", value: n(pl.gross_profit), strong: true, sub: gm != null ? `Gross margin ${formatPct(gm)}` : undefined },
    { label: "ของเสีย (Waste)", value: -n(pl.waste), minus: true },
    { label: "ผลต่างตรวจนับสต็อก", value: -n(pl.shrinkage), minus: true, sub: n(pl.shrinkage) < 0 ? "นับได้เกินระบบ" : undefined },
    { label: "ค่าใช้จ่ายดำเนินงาน", value: -n(pl.expenses), minus: true },
  ];

  return (
    <div className="mx-auto max-w-6xl p-3 sm:p-5">
      <PageHeader title="กำไร-ขาดทุน" subtitle="งบกำไรขาดทุนรายเดือน: ยอดขาย − ต้นทุนวัตถุดิบ − ของเสีย − ค่าใช้จ่าย">
        <div className="flex items-center gap-1 rounded-xl bg-white p-1 shadow-soft ring-1 ring-stone-200">
          <Button size="icon-sm" variant="ghost" aria-label="เดือนก่อน" onClick={() => router.push(`/finance?m=${shift(month, -1)}`)}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="min-w-28 text-center text-sm font-semibold">{thMonth(month)}</span>
          <Button size="icon-sm" variant="ghost" aria-label="เดือนถัดไป" disabled={isCurrent} onClick={() => router.push(`/finance?m=${shift(month, 1)}`)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> บันทึกค่าใช้จ่าย</Button>
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi label="ยอดขาย" value={formatTHB(revenue)} delta={prev && prev.revenue ? ((revenue - prev.revenue) / prev.revenue) * 100 : null} />
        <Kpi label="กำไรขั้นต้น" value={formatTHB(pl.gross_profit)} sub={gm != null ? `${formatPct(gm)} ของยอดขาย` : undefined} />
        <Kpi label="ค่าใช้จ่าย" value={formatTHB(pl.expenses)} sub={`${expenses.length} รายการ`} />
        <Kpi label="กำไรสุทธิ" value={formatTHB(net)} sub={nm != null ? `Net margin ${formatPct(nm)}` : undefined} tone={net < 0 ? "neg" : "pos"} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader><CardTitle>งบกำไรขาดทุน · {thMonth(month)}</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <dl className="divide-y divide-stone-100">
              {rows.map((r) => (
                <div key={r.label} className={cn("flex items-baseline justify-between gap-3 py-2.5", r.strong && "font-semibold")}>
                  <dt className="min-w-0">
                    <div className={cn(r.minus && "pl-3 text-stone-600")}>{r.label}</div>
                    {r.sub && <div className={cn("text-xs font-normal text-stone-500", r.minus && "pl-3")}>{r.sub}</div>}
                  </dt>
                  <dd className={cn("tabular shrink-0", r.minus && r.value < 0 && "text-stone-600")}>{r.minus && r.value < 0 ? `−${formatTHB(-r.value)}` : formatTHB(Math.abs(r.value) < 0.005 ? 0 : r.value)}</dd>
                </div>
              ))}
              <div className={cn("flex items-baseline justify-between rounded-2xl px-3 py-3 text-lg font-bold", net < 0 ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800")}>
                <dt>{net < 0 ? "ขาดทุนสุทธิ" : "กำไรสุทธิ"}</dt>
                <dd className="tabular">{formatTHB(net)}</dd>
              </div>
            </dl>
            {(n(pl.unpaid) > 0 || n(pl.purchases) > 0) && (
              <div className="mt-3 grid gap-2 text-xs text-stone-500 sm:grid-cols-2">
                {n(pl.unpaid) > 0 && <div className="rounded-xl bg-amber-50 px-3 py-2 text-amber-900">รวมบิลจ่ายทีหลังที่ยังไม่เก็บเงิน {formatTHB(pl.unpaid)}</div>}
                {n(pl.purchases) > 0 && <div className="rounded-xl bg-stone-50 px-3 py-2">ซื้อวัตถุดิบเข้าสต็อกเดือนนี้ {formatTHB(pl.purchases)} (เงินสดออก ไม่ใช่ต้นทุนขาย)</div>}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>ค่าใช้จ่ายตามหมวด</CardTitle></CardHeader>
          <CardContent className="space-y-2.5 pt-0">
            {pl.expenses_by_category.length === 0 && <p className="py-6 text-center text-sm text-stone-500">ยังไม่มีค่าใช้จ่ายเดือนนี้</p>}
            {pl.expenses_by_category.map((c) => (
              <div key={c.category}>
                <div className="flex justify-between text-sm"><span>{c.category}</span><span className="tabular font-medium">{formatTHB(c.amount)}</span></div>
                <div className="mt-1 h-2 rounded-full bg-stone-100">
                  <div className="h-2 rounded-full bg-stone-500" style={{ width: `${(n(c.amount) / n(pl.expenses)) * 100}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader><CardTitle>แนวโน้ม 6 เดือน</CardTitle></CardHeader>
          <CardContent className="pt-0">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend.map((t) => ({ ...t, label: thMonth(t.month, true), cost: t.cogs + t.expenses }))} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#e7e5e4" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#78716c", fontSize: 12 }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: "#78716c", fontSize: 12 }} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : v)} width={44} />
                  <Tooltip formatter={(v) => formatTHB(Number(v))} cursor={{ fill: "rgb(0 0 0 / 0.04)" }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="cost" name="ต้นทุน+ค่าใช้จ่าย" fill={C_COST} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="net" name="กำไรสุทธิ" fill={C_PROFIT} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>รายการค่าใช้จ่าย</CardTitle></CardHeader>
          <CardContent className="pt-0">
            {expenses.length === 0 ? (
              <button onClick={() => setAdding(true)} className="w-full rounded-2xl border border-dashed border-stone-300 p-6 text-sm text-stone-500">+ บันทึกค่าเช่า ค่าแรง ค่าน้ำไฟ เพื่อดูกำไรสุทธิที่แท้จริง</button>
            ) : (
              <ul className="max-h-72 divide-y divide-stone-100 overflow-y-auto">
                {expenses.map((e) => (
                  <li key={e.id} className="group flex items-center gap-2 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{e.category}</div>
                      <div className="truncate text-xs text-stone-500">{new Date(e.spent_on).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}{e.note ? ` · ${e.note}` : ""}</div>
                    </div>
                    <span className="tabular font-semibold">{formatTHB(e.amount)}</span>
                    <button aria-label="ลบ" className="rounded-lg p-1.5 text-stone-400 hover:bg-red-50 hover:text-red-600" onClick={async () => {
                      if (!confirm("ลบรายการนี้?")) return;
                      const r = await deleteExpense(e.id);
                      if (!r.ok) toast(r.error, "error");
                      router.refresh();
                    }}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <ExpenseDialog open={adding} month={month} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); router.refresh(); }} />
    </div>
  );
}

function Kpi({ label, value, sub, delta, tone }: { label: string; value: string; sub?: string; delta?: number | null; tone?: "pos" | "neg" }) {
  return (
    <div className={cn("rounded-2xl p-3.5 shadow-soft ring-1", tone === "neg" ? "bg-red-50 ring-red-200" : tone === "pos" ? "bg-emerald-50 ring-emerald-200" : "bg-white ring-stone-200/70")}>
      <div className="text-xs text-stone-500">{label}</div>
      <div className={cn("tabular text-xl font-bold sm:text-2xl", tone === "neg" && "text-red-700", tone === "pos" && "text-emerald-800")}>{value}</div>
      {delta != null && isFinite(delta) ? (
        <div className={cn("flex items-center gap-1 text-xs font-medium", delta >= 0 ? "text-emerald-700" : "text-red-600")}>
          {delta >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />} {delta >= 0 ? "+" : ""}{delta.toFixed(1)}% จากเดือนก่อน
        </div>
      ) : sub ? <div className="text-xs text-stone-500">{sub}</div> : null}
    </div>
  );
}

function ExpenseDialog({ open, month, onClose, onSaved }: { open: boolean; month: string; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const today = bangkokToday();
  const [f, setF] = useState({ spent_on: today.startsWith(month) ? today : `${month}-01`, category: CATEGORIES[0], amount: "", note: "" });
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const r = await saveExpense({ ...f, amount: Number(f.amount) });
    setBusy(false);
    if (!r.ok) return toast(r.error, "error");
    toast("บันทึกค่าใช้จ่ายแล้ว");
    setF({ ...f, amount: "", note: "" });
    onSaved();
  }
  return (
    <Modal open={open} onClose={onClose} title="บันทึกค่าใช้จ่าย" footer={<Button size="lg" className="w-full" disabled={busy || !(Number(f.amount) > 0)} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึก"}</Button>}>
      <div className="space-y-4">
        <Field label="หมวด">
          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => setF({ ...f, category: c })} className={cn("rounded-full px-3 py-1.5 text-sm ring-1", f.category === c ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-700 ring-stone-200")}>{c}</button>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="จำนวนเงิน"><AffixInput prefix="฿" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^0-9.]/g, "") })} autoFocus /></Field>
          <Field label="วันที่"><Input type="date" value={f.spent_on} onChange={(e) => setF({ ...f, spent_on: e.target.value })} /></Field>
        </div>
        <Field label="หมายเหตุ"><Input value={f.note} maxLength={200} placeholder="ไม่บังคับ" onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
