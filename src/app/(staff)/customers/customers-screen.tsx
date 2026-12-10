"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, Phone, Plus, Search, Sparkles, Star, Trash2, UserRound, Users, Clock3, Repeat, MessageSquareText } from "lucide-react";
import { customerHistory, deleteCustomer, saveCustomer } from "@/actions/customers";
import { cn, formatTHB, formatTime } from "@/lib/utils";
import { STATUS_LABEL, type CustomerStat, type Order } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge, PageHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";

type Segment = "all" | "vip" | "regular" | "new" | "lapsed";
const DAY = 86400000;
const daysAgo = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / DAY) : null);

function segmentOf(c: CustomerStat, vipFloor: number): Exclude<Segment, "all"> | null {
  const last = daysAgo(c.last_visit);
  if (c.visits > 0 && last != null && last > 45) return "lapsed";
  if (c.visits >= 2 && c.total_spent >= vipFloor && vipFloor > 0) return "vip";
  if (c.visits >= 3) return "regular";
  if (c.visits <= 1) return "new";
  return null;
}
const SEG: Record<Exclude<Segment, "all">, { label: string; tone: "brand" | "green" | "blue" | "red"; icon: typeof Crown; hint: string }> = {
  vip: { label: "VIP", tone: "brand", icon: Crown, hint: "ใช้จ่ายสูงสุด 10% แรก" },
  regular: { label: "ขาประจำ", tone: "green", icon: Repeat, hint: "มา 3 ครั้งขึ้นไป" },
  new: { label: "ลูกค้าใหม่", tone: "blue", icon: Sparkles, hint: "มาครั้งแรก" },
  lapsed: { label: "หายไปนาน", tone: "red", icon: Clock3, hint: "ไม่มาเกิน 45 วัน — ควรชวนกลับ" },
};

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "Asia/Bangkok" }) : "–");

export default function CustomersScreen({ initial, canDelete }: { initial: CustomerStat[]; canDelete: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [seg, setSeg] = useState<Segment>("all");
  const [open, setOpen] = useState<CustomerStat | "new" | null>(null);

  const vipFloor = useMemo(() => {
    const spends = initial.map((c) => c.total_spent).filter((v) => v > 0).sort((a, b) => b - a);
    return spends.length >= 5 ? spends[Math.max(0, Math.ceil(spends.length * 0.1) - 1)] : spends[0] ?? 0;
  }, [initial]);
  const withSeg = useMemo(() => initial.map((c) => ({ ...c, seg: segmentOf(c, vipFloor) })), [initial, vipFloor]);
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: withSeg.length };
    withSeg.forEach((c) => c.seg && (m[c.seg] = (m[c.seg] ?? 0) + 1));
    return m;
  }, [withSeg]);
  const list = withSeg.filter((c) => (seg === "all" || c.seg === seg) && (!q.trim() || c.name.toLowerCase().includes(q.trim().toLowerCase()) || (c.phone ?? "").includes(q.replace(/\D/g, "") || "~")));

  const buyers = initial.filter((c) => c.visits > 0);
  const repeat = buyers.length ? (buyers.filter((c) => c.visits >= 2).length / buyers.length) * 100 : 0;
  const spend = buyers.reduce((a, c) => a + c.total_spent, 0);

  return (
    <div className="mx-auto max-w-6xl p-3 sm:p-5">
      <PageHeader title="ลูกค้า CRM" subtitle="ฐานลูกค้า แต้มสะสม และพฤติกรรมการซื้อ — เก็บอัตโนมัติจากเบอร์โทรตอนสั่ง">
        <Button onClick={() => setOpen("new")}><Plus className="h-4 w-4" /> เพิ่มลูกค้า</Button>
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi icon={Users} label="ลูกค้าทั้งหมด" value={initial.length.toLocaleString("th-TH")} />
        <Kpi icon={Repeat} label="กลับมาซื้อซ้ำ" value={`${repeat.toFixed(0)}%`} />
        <Kpi icon={Star} label="ใช้จ่ายเฉลี่ย/คน" value={formatTHB(buyers.length ? spend / buyers.length : 0)} />
        <Kpi icon={Clock3} label="ควรชวนกลับ" value={String(counts.lapsed ?? 0)} tone={counts.lapsed ? "warn" : undefined} />
      </div>

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <Input className="pl-9" placeholder="ค้นหาชื่อ หรือเบอร์โทร" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 sm:mx-0 sm:px-0">
          {(["all", "vip", "regular", "new", "lapsed"] as Segment[]).map((k) => (
            <button key={k} onClick={() => setSeg(k)} title={k === "all" ? "" : SEG[k].hint} className={cn("h-9 shrink-0 rounded-full px-3.5 text-sm font-medium transition", seg === k ? "bg-stone-900 text-white" : "bg-white text-stone-600 ring-1 ring-stone-200")}>
              {k === "all" ? "ทั้งหมด" : SEG[k].label} <span className="tabular opacity-60">{counts[k] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <div className="rounded-3xl bg-white p-10 text-center text-stone-500 shadow-soft ring-1 ring-stone-200/70">
          <UserRound className="mx-auto mb-2 h-8 w-8 text-stone-300" />
          {initial.length ? "ไม่พบลูกค้าที่ตรงกับเงื่อนไข" : "ยังไม่มีลูกค้า — กรอกเบอร์โทรตอนขายหรือให้ลูกค้ากรอกตอนสั่งผ่าน QR"}
        </div>
      ) : (
        <div className="overflow-hidden rounded-3xl bg-white shadow-soft ring-1 ring-stone-200/70">
          <div className="hidden grid-cols-[1.6fr_1fr_0.7fr_1fr_0.9fr_0.7fr] gap-3 border-b border-stone-100 px-4 py-2.5 text-xs font-medium text-stone-500 md:grid">
            <span>ลูกค้า</span><span>เบอร์โทร</span><span className="text-right">ครั้ง</span><span className="text-right">ยอดใช้จ่าย</span><span>มาล่าสุด</span><span className="text-right">แต้ม</span>
          </div>
          <ul className="divide-y divide-stone-100">
            {list.map((c) => {
              const S = c.seg ? SEG[c.seg] : null;
              return (
                <li key={c.id}>
                  <button onClick={() => setOpen(c)} className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 px-4 py-3 text-left transition hover:bg-stone-50 md:grid-cols-[1.6fr_1fr_0.7fr_1fr_0.9fr_0.7fr]">
                    <span className="flex min-w-0 items-center gap-3 md:contents">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 font-bold text-brand-700 md:hidden">{(c.name || "?").slice(0, 1)}</span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <span className="truncate">{c.name || "ไม่มีชื่อ"}</span>
                          {S && <Badge tone={S.tone} className="shrink-0"><S.icon className="h-3 w-3" />{S.label}</Badge>}
                        </span>
                        <span className="block truncate text-xs text-stone-500 md:hidden">{c.phone ?? "–"} · มา {c.visits} ครั้ง · ล่าสุด {fmtDate(c.last_visit)}</span>
                        {c.note && <span className="hidden truncate text-xs text-amber-700 md:block">{c.note}</span>}
                      </span>
                    </span>
                    <span className="tabular hidden text-sm text-stone-600 md:block">{c.phone ?? "–"}</span>
                    <span className="tabular hidden text-right text-sm md:block">{c.visits}</span>
                    <span className="tabular text-right font-semibold md:font-normal">{formatTHB(c.total_spent)}</span>
                    <span className="hidden text-sm text-stone-600 md:block">{fmtDate(c.last_visit)}</span>
                    <span className="tabular hidden items-center justify-end gap-1 text-sm font-semibold text-emerald-700 md:flex"><Star className="h-3.5 w-3.5 fill-current" />{c.points}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <CustomerDialog
        customer={open}
        canDelete={canDelete}
        onClose={() => setOpen(null)}
        onSaved={() => {
          setOpen(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function Kpi({ icon: Icon, label, value, tone }: { icon: typeof Users; label: string; value: string; tone?: "warn" }) {
  return (
    <div className={cn("rounded-2xl p-3 shadow-soft ring-1", tone ? "bg-amber-50 ring-amber-200" : "bg-white ring-stone-200/70")}>
      <div className="flex items-center gap-1.5 text-xs text-stone-500"><Icon className="h-3.5 w-3.5" />{label}</div>
      <div className="tabular mt-0.5 text-xl font-bold sm:text-2xl">{value}</div>
    </div>
  );
}

function CustomerDialog({ customer, canDelete, onClose, onSaved }: { customer: CustomerStat | "new" | null; canDelete: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const c = customer && customer !== "new" ? customer : null;
  const [form, setForm] = useState({ name: "", phone: "", note: "", birthday: "" });
  const [history, setHistory] = useState<Order[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const k = customer === "new" ? "new" : c?.id ?? null;
  if (k !== key) {
    setKey(k);
    setForm({ name: c?.name ?? "", phone: c?.phone ?? "", note: c?.note ?? "", birthday: c?.birthday ?? "" });
    setHistory(null);
    if (c) void customerHistory(c.id).then(setHistory);
  }

  async function save() {
    setBusy(true);
    const r = await saveCustomer({ id: c?.id, ...form });
    setBusy(false);
    if (!r.ok) return toast(r.error, "error");
    toast("บันทึกลูกค้าแล้ว");
    onSaved();
  }

  return (
    <Modal
      open={!!customer}
      onClose={onClose}
      title={c ? c.name || c.phone || "ลูกค้า" : "เพิ่มลูกค้า"}
      footer={
        <div className="flex gap-2">
          {c && canDelete && (
            <Button variant="outline" size="lg" className="text-red-600" onClick={async () => {
              if (!confirm("ลบลูกค้านี้? (ประวัติบิลยังอยู่)")) return;
              await deleteCustomer(c.id);
              onSaved();
            }}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button size="lg" className="flex-1" disabled={busy} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึก"}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        {c && (
          <div className="grid grid-cols-3 gap-2 text-center">
            <Mini label="มาแล้ว" value={`${c.visits} ครั้ง`} />
            <Mini label="ใช้จ่ายรวม" value={formatTHB(c.total_spent)} />
            <Mini label="แต้มสะสม" value={String(c.points)} accent />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label="ชื่อ"><Input value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="เบอร์โทร"><Input inputMode="tel" value={form.phone} maxLength={12} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/[^0-9-]/g, "") })} /></Field>
        </div>
        <Field label="วันเกิด (ส่งโปรวันเกิด)"><Input type="date" value={form.birthday} onChange={(e) => setForm({ ...form, birthday: e.target.value })} /></Field>
        <Field label="หมายเหตุ (แพ้อาหาร / ความชอบ)"><Textarea rows={2} value={form.note} maxLength={300} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
        {c?.phone && (
          <div className="flex gap-2">
            <a href={`tel:${c.phone}`} className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-200 text-sm font-medium"><Phone className="h-4 w-4" /> โทร</a>
            <a href={`sms:${c.phone}`} className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-200 text-sm font-medium"><MessageSquareText className="h-4 w-4" /> ส่ง SMS</a>
          </div>
        )}
        {c && (
          <div>
            <div className="mb-2 text-sm font-semibold">ประวัติการสั่ง</div>
            {history == null ? (
              <div className="h-16 animate-pulse rounded-xl bg-stone-100" />
            ) : history.length === 0 ? (
              <p className="text-sm text-stone-500">ยังไม่มีบิล</p>
            ) : (
              <ul className="divide-y divide-stone-100 rounded-2xl ring-1 ring-stone-200/70">
                {history.map((o) => (
                  <li key={o.id} className="px-3 py-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">#{o.order_number} <span className="font-normal text-stone-500">· {fmtDate(o.created_at)} {formatTime(o.created_at)}</span></span>
                      <span className="tabular font-semibold">{formatTHB(o.total_amount)}</span>
                    </div>
                    <div className="truncate text-xs text-stone-500">
                      {o.status === "CANCELLED" ? STATUS_LABEL.CANCELLED + " · " : !o.paid_at ? "ยังไม่ชำระ · " : ""}
                      {o.order_items?.map((i) => `${i.quantity}× ${i.product_name}`).join(", ")}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function Mini({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={cn("rounded-2xl p-2.5", accent ? "bg-emerald-50 text-emerald-800" : "bg-stone-50")}>
      <div className="text-[11px] text-stone-500">{label}</div>
      <div className="tabular text-base font-bold">{value}</div>
    </div>
  );
}
