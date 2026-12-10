"use client";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertOctagon, AlertTriangle, CheckCircle2, MinusCircle, TrendingDown, TrendingUp } from "lucide-react";
import { cn, formatNum, formatPct, formatTHB } from "@/lib/utils";
import type { IngredientForecast } from "@/lib/forecast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Kpi = { revenue: number; cogs: number; profit: number; orders: number; cash: number; promptpay: number; qr: number; pos: number };
type Product = { product_id: string; product_name: string; quantity: number; revenue: number; cogs: number; gross_profit: number; margin_pct: number | null };

// Chart colors: profit = brand hue (identity), cost = recessive neutral. Text stays in text tokens.
const C_PROFIT = "#ea580c";
const C_COST = "#a8a29e";
const C_FORECAST = "#0f766e";
const GRID = "#e7e5e4";
const AXIS = "#78716c";

const RANGE_LABEL: Record<string, string> = { "1": "วันนี้", "7": "7 วัน", "30": "30 วัน" };

export default function Dashboard({
  range, current, previous, series, products, salesForecast, ingredientForecast,
}: {
  range: string;
  current: Kpi;
  previous: Kpi;
  series: { date: string; label: string; revenue: number; cogs: number; profit: number; orders: number }[];
  products: Product[];
  salesForecast: { date: string; label: string; revenue: number; orders: number; samples: number }[];
  ingredientForecast: IngredientForecast[];
}) {
  const margin = current.revenue ? (current.profit / current.revenue) * 100 : null;
  const avgTicket = current.orders ? current.revenue / current.orders : 0;
  const bestSellers = [...products].sort((a, b) => b.quantity - a.quantity).slice(0, 5);
  const highMargin = [...products].filter((p) => p.margin_pct != null).sort((a, b) => b.gross_profit - a.gross_profit).slice(0, 5);
  const weekForecast = salesForecast.reduce((s, d) => s + d.revenue, 0);
  const needOrder = ingredientForecast.filter((i) => ["out", "critical", "low"].includes(i.status));

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">แดชบอร์ดผู้ประกอบการ</h1>
        <div className="flex rounded-xl bg-white p-1 ring-1 ring-stone-200">
          {Object.entries(RANGE_LABEL).map(([k, l]) => (
            <Link key={k} href={`/dashboard?r=${k}`} className={cn("rounded-lg px-4 py-2 text-sm font-medium", range === k ? "bg-stone-900 text-white" : "text-stone-600")}>
              {l}
            </Link>
          ))}
        </div>
      </div>

      {/* P&L tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="ยอดขายรวม" value={formatTHB(current.revenue)} delta={pctChange(current.revenue, previous.revenue)} sub={`${current.orders} บิล · เฉลี่ย ${formatTHB(avgTicket)}/บิล`} />
        <Stat label="ต้นทุนวัตถุดิบจริง (COGS)" value={formatTHB(current.cogs)} delta={pctChange(current.cogs, previous.cogs)} invert sub={`${formatPct(current.revenue ? (current.cogs / current.revenue) * 100 : null)} ของยอดขาย`} />
        <Stat label="กำไรขั้นต้น" value={formatTHB(current.profit)} delta={pctChange(current.profit, previous.profit)} sub={`ช่วงก่อนหน้า ${formatTHB(previous.profit)}`} />
        <Stat label="อัตรากำไรขั้นต้น" value={formatPct(margin)} sub={`เงินสด ${formatTHB(current.cash)} · โอน ${formatTHB(current.promptpay)}`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>ยอดขายรายวัน = ต้นทุน + กำไรขั้นต้น</CardTitle>
            <Legend items={[["ต้นทุน (COGS)", C_COST], ["กำไรขั้นต้น", C_PROFIT]]} />
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="25%">
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: AXIS, fontSize: 12 }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: AXIS, fontSize: 12 }} width={56} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : v)} />
                <Tooltip cursor={{ fill: "#f5f5f4" }} content={<PnlTooltip />} />
                <Bar dataKey="cogs" stackId="a" fill={C_COST} stroke="#fff" strokeWidth={1} />
                <Bar dataKey="profit" stackId="a" fill={C_PROFIT} radius={[4, 4, 0, 0]} stroke="#fff" strokeWidth={1} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>คาดการณ์ยอดขาย 7 วันข้างหน้า</CardTitle>
              <div className="text-xs text-stone-500">ค่าเฉลี่ยเคลื่อนที่ของวันเดียวกันย้อนหลัง 4 สัปดาห์</div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-2 text-3xl font-bold">{formatTHB(weekForecast)}</div>
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={salesForecast} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barCategoryGap="30%">
                  <CartesianGrid vertical={false} stroke={GRID} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: AXIS, fontSize: 11 }} interval={0} />
                  <YAxis hide />
                  <Tooltip
                    cursor={{ fill: "#f5f5f4" }}
                    content={({ active, payload }) =>
                      active && payload?.[0] ? (
                        <TipBox title={payload[0].payload.label}>
                          <TipRow color={C_FORECAST} label="คาดการณ์ยอดขาย" value={formatTHB(payload[0].payload.revenue)} />
                          <TipRow label="จำนวนบิลโดยประมาณ" value={`${payload[0].payload.orders} บิล`} />
                          <div className="mt-1 text-[11px] text-stone-400">อิงจากข้อมูล {payload[0].payload.samples} สัปดาห์</div>
                        </TipBox>
                      ) : null
                    }
                  />
                  <Bar dataKey="revenue" fill={C_FORECAST} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RankCard title="เมนูขายดี (Best Sellers)" rows={bestSellers} metric={(p) => p.quantity} format={(p) => `${p.quantity} ที่ · ${formatTHB(p.revenue)}`} />
        <RankCard title="เมนูทำกำไรสูงสุด" rows={highMargin} metric={(p) => p.gross_profit} format={(p) => `${formatTHB(p.gross_profit)} · margin ${formatPct(p.margin_pct)}`} />
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>คาดการณ์การสั่งซื้อวัตถุดิบ</CardTitle>
            <div className="text-xs text-stone-500">อัตราใช้เฉลี่ย 14 วันล่าสุด · แนะนำให้สั่งพอใช้ 7 วัน + สต็อกขั้นต่ำ</div>
          </div>
          {needOrder.length > 0 && (
            <div className="text-right text-sm">
              ควรสั่ง {needOrder.length} รายการ · ประมาณ <b>{formatTHB(needOrder.reduce((s, i) => s + i.suggested_cost, 0))}</b>
            </div>
          )}
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-stone-50 text-left text-stone-500">
              <tr>
                <th className="px-5 py-2 font-medium">สถานะ</th>
                <th className="px-5 py-2 font-medium">วัตถุดิบ</th>
                <th className="px-5 py-2 text-right font-medium">คงเหลือ</th>
                <th className="px-5 py-2 text-right font-medium">ใช้เฉลี่ย/วัน</th>
                <th className="px-5 py-2 text-right font-medium">พอขายอีก</th>
                <th className="px-5 py-2 text-right font-medium">แนะนำสั่งเพิ่ม</th>
                <th className="px-5 py-2 text-right font-medium">งบประมาณ</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ingredientForecast.map((i) => (
                <tr key={i.id}>
                  <td className="px-5 py-2.5"><StatusLabel status={i.status} /></td>
                  <td className="px-5 py-2.5 font-medium">{i.name}</td>
                  <td className="px-5 py-2.5 text-right">{formatNum(i.current_stock)} {i.unit}</td>
                  <td className="px-5 py-2.5 text-right">{i.avg_daily_usage ? `${formatNum(i.avg_daily_usage)} ${i.unit}` : "–"}</td>
                  <td className="px-5 py-2.5 text-right font-medium">{i.days_left == null ? "–" : `${i.days_left.toFixed(1)} วัน`}</td>
                  <td className="px-5 py-2.5 text-right">{i.suggested_order ? `${formatNum(i.suggested_order)} ${i.unit}` : "–"}</td>
                  <td className="px-5 py-2.5 text-right">{i.suggested_order ? formatTHB(i.suggested_cost) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="text-xs text-stone-400">
        ช่องทาง: QR {current.qr} บิล · หน้าร้าน {current.pos} บิล · ไม่รวมบิลที่ยกเลิกหรือยังไม่ชำระ · ข้อมูลรายวันดึงได้ผ่าน API ที่หน้า ตั้งค่า
      </p>
    </div>
  );
}

function pctChange(cur: number, prev: number) {
  if (!prev) return null;
  return ((cur - prev) / prev) * 100;
}

function Stat({ label, value, sub, delta, invert }: { label: string; value: string; sub?: string; delta?: number | null; invert?: boolean }) {
  const good = delta != null && (invert ? delta <= 0 : delta >= 0);
  return (
    <Card className="p-4">
      <div className="text-sm text-stone-500">{label}</div>
      <div className="mt-1 text-2xl font-bold tracking-tight md:text-3xl">{value}</div>
      {delta != null && (
        <div className={cn("mt-1 flex items-center gap-1 text-xs font-medium", good ? "text-emerald-700" : "text-red-600")}>
          {delta >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
          {delta >= 0 ? "+" : ""}
          {delta.toFixed(1)}% เทียบช่วงก่อน
        </div>
      )}
      {sub && <div className="mt-1 text-xs text-stone-500">{sub}</div>}
    </Card>
  );
}

function Legend({ items }: { items: [string, string][] }) {
  return (
    <div className="flex gap-3 text-xs text-stone-600">
      {items.map(([l, c]) => (
        <span key={l} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
          {l}
        </span>
      ))}
    </div>
  );
}

function TipBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm shadow-lg">
      <div className="mb-1 font-semibold">{title}</div>
      {children}
    </div>
  );
}
function TipRow({ color, label, value }: { color?: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="flex items-center gap-1.5 text-stone-600">
        {color && <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />}
        {label}
      </span>
      <span className="font-medium text-stone-900">{value}</span>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function PnlTooltip({ active, payload }: any) {
  if (!active || !payload?.[0]) return null;
  const d = payload[0].payload;
  return (
    <TipBox title={`${d.label} · ${d.orders} บิล`}>
      <TipRow label="ยอดขาย" value={formatTHB(d.revenue)} />
      <TipRow color={C_COST} label="ต้นทุน" value={formatTHB(d.cogs)} />
      <TipRow color={C_PROFIT} label="กำไรขั้นต้น" value={formatTHB(d.profit)} />
      <TipRow label="อัตรากำไร" value={formatPct(d.revenue ? (d.profit / d.revenue) * 100 : null)} />
    </TipBox>
  );
}

function RankCard({ title, rows, metric, format }: { title: string; rows: Product[]; metric: (p: Product) => number; format: (p: Product) => string }) {
  const max = Math.max(1, ...rows.map(metric));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.length === 0 && <p className="text-sm text-stone-400">ยังไม่มียอดขายในช่วงนี้</p>}
        {rows.map((p, i) => (
          <div key={`${p.product_id}-${i}`} title={format(p)}>
            <div className="mb-1 flex justify-between text-sm">
              <span className="font-medium">
                <span className="mr-2 text-stone-400">{i + 1}</span>
                {p.product_name}
              </span>
              <span className="text-stone-600">{format(p)}</span>
            </div>
            <div className="h-2 rounded-full bg-stone-100">
              <div className="h-2 rounded-full bg-brand-500" style={{ width: `${(metric(p) / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function StatusLabel({ status }: { status: IngredientForecast["status"] }) {
  const map = {
    out: { icon: AlertOctagon, text: "หมดแล้ว", cls: "text-red-700 bg-red-50" },
    critical: { icon: AlertOctagon, text: "วิกฤต <2 วัน", cls: "text-red-700 bg-red-50" },
    low: { icon: AlertTriangle, text: "ควรสั่ง", cls: "text-amber-800 bg-amber-50" },
    ok: { icon: CheckCircle2, text: "เพียงพอ", cls: "text-emerald-800 bg-emerald-50" },
    idle: { icon: MinusCircle, text: "ไม่มีการใช้", cls: "text-stone-600 bg-stone-100" },
  }[status];
  const Icon = map.icon;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", map.cls)}>
      <Icon className="h-3.5 w-3.5" /> {map.text}
    </span>
  );
}
