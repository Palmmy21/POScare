"use client";
import { useEffect, useState } from "react";
import { Bell, BellOff, QrCode, Store, Banknote, ChefHat, CheckCheck, BellRing, XCircle, StickyNote, Check, Receipt, Star, BookOpen } from "lucide-react";
import { RecipeSheet } from "./recipe-sheet";
import { confirmPayment, fetchQueue, setOrderStatus, voidOrder } from "@/actions/orders";
import { ackOrders } from "@/actions/tables";
import { usePolling } from "@/lib/use-polling";
import { callAction } from "@/lib/call-action";
import { usePulse } from "@/components/staff/pulse";
import { SettleDialog } from "@/components/staff/settle-dialog";
import { cn, formatTHB, formatTime } from "@/lib/utils";
import { STATUS_LABEL, type Order, type OrderStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

type Queue = Awaited<ReturnType<typeof fetchQueue>>;

const COLUMNS: { status: OrderStatus; title: string; tone: string }[] = [
  { status: "PENDING", title: "รอตรวจสอบยอด", tone: "border-t-amber-500" },
  { status: "QUEUED", title: "รอคิวทำ", tone: "border-t-sky-500" },
  { status: "PREPARING", title: "กำลังทำ", tone: "border-t-brand-500" },
  { status: "READY", title: "พร้อมเสิร์ฟ", tone: "border-t-emerald-500" },
];

const VOID_REASONS = ["ลูกค้ายกเลิก", "ไม่ได้ชำระเงิน", "คีย์ผิด", "ของหมด"];

export default function QueueBoard({ initial, promptpayId }: { initial: Queue; promptpayId: string | null }) {
  const toast = useToast();
  const { sound, setSound, tick, refresh: refreshPulse, needsTap } = usePulse();
  const [queue, setQueue] = useState(initial);
  const [paying, setPaying] = useState<Order[] | null>(null);
  const [voiding, setVoiding] = useState<Order | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [recipe, setRecipe] = useState<Order | null>(null);

  async function refresh() {
    setQueue(await fetchQueue());
  }
  usePolling(refresh, 4000);
  useEffect(() => {
    if (tick) void refresh();
  }, [tick]);
  const unpaid = queue.active.filter((o) => !o.paid_at && o.status !== "PENDING");
  const unpaidTotal = unpaid.reduce((a, o) => a + Number(o.total_amount), 0);

  async function run(id: string, fn: () => Promise<{ ok: boolean; error?: string }>, okMsg?: string) {
    setBusy(id);
    const res = await callAction(fn);
    setBusy(null);
    if (!res.ok) toast(res.error ?? "ผิดพลาด", "error");
    else if (okMsg) toast(okMsg);
    await refresh();
    await refreshPulse();
    return res.ok;
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between gap-3 border-b bg-white px-4 py-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">คิวออเดอร์รวม</h1>
          <p className="truncate text-sm text-stone-500">QR ลูกค้า + หน้าร้าน · อัปเดตอัตโนมัติ</p>
        </div>
        <Button size="sm" variant={sound ? "success" : "outline"} onClick={() => setSound(!sound)} className="shrink-0">
          {sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          <span className="hidden sm:inline">{sound ? "เสียงเตือนเปิด" : "เปิดเสียงเตือน"}</span>
        </Button>
      </header>

      {needsTap && (
        <button type="button" onClick={() => setSound(true)} className="flex items-center gap-2 border-b border-amber-200 bg-amber-100 px-4 py-2 text-left text-sm font-medium text-amber-900">
          <BellRing className="h-4 w-4 shrink-0" /> แตะตรงนี้ 1 ครั้งเพื่อเปิดเสียงเตือนออเดอร์ใหม่ (มือถือบล็อกเสียงจนกว่าจะแตะหน้าจอ)
        </button>
      )}

      {unpaid.length > 0 && (
        <div className="border-b border-amber-200 bg-amber-50 px-3 py-2">
          <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-amber-900">
            <Receipt className="h-4 w-4" /> บิลค้างชำระ (จ่ายทีหลัง) {unpaid.length} บิล · <span className="tabular">{formatTHB(unpaidTotal)}</span>
          </div>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
            {Object.values(
              unpaid.reduce<Record<string, Order[]>>((acc, o) => {
                const k = o.table_id ?? o.table_label ?? o.id;
                (acc[k] ??= []).push(o);
                return acc;
              }, {}),
            ).map((group) => (
              <button key={group[0].id} onClick={() => setPaying(group)} className="flex shrink-0 items-center gap-2 rounded-xl bg-white px-3 py-1.5 text-left text-sm shadow-soft ring-1 ring-amber-200 active:scale-95">
                <span className="font-semibold">{group[0].table_label ?? `#${group[0].order_number}`}</span>
                <span className="tabular text-amber-800">{formatTHB(group.reduce((a, o) => a + Number(o.total_amount), 0))}</span>
                <span className="rounded-md bg-emerald-600 px-1.5 py-0.5 text-[11px] font-bold text-white">เก็บเงิน</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-1 content-start gap-3 overflow-y-auto overscroll-contain p-3 sm:grid-cols-2 xl:auto-rows-auto xl:grid-cols-4 xl:content-stretch">
        {COLUMNS.map((col) => {
          const orders = queue.active.filter((o) => o.status === col.status);
          return (
            <section key={col.status} className={cn("flex flex-col rounded-2xl border-t-4 bg-stone-50 xl:min-h-0", col.tone)}>
              <div className="flex items-center justify-between px-3 py-2">
                <h2 className="font-semibold">{col.title}</h2>
                <Badge>{orders.length}</Badge>
              </div>
              <div className="flex-1 space-y-3 px-3 pb-3 xl:overflow-y-auto">
                {orders.map((o) => (
                  <OrderCard key={o.id} order={o}>
                    {!o.seen_at && (
                      <Button variant="destructive" className="mb-2 w-full" disabled={busy === o.id} onClick={() => run(o.id, () => ackOrders([o.id]), `รับ #${o.order_number} แล้ว`)}>
                        <Check className="h-5 w-5" /> รับออเดอร์
                      </Button>
                    )}
                    {o.status === "PENDING" && (
                      <div className="grid grid-cols-2 gap-2">
                        <Button variant="success" className="whitespace-nowrap px-2" disabled={busy === o.id} onClick={() => setPaying([o])}>
                          <Banknote className="h-5 w-5" /> รับเงินสด
                        </Button>
                        <Button className="whitespace-nowrap px-2" disabled={busy === o.id} onClick={() => run(o.id, () => confirmPayment(o.id, "PROMPTPAY"), `#${o.order_number} ยืนยันยอดโอนแล้ว`)}>
                          <QrCode className="h-5 w-5" /> ยืนยันโอน
                        </Button>
                      </div>
                    )}
                    {o.status === "QUEUED" && (
                      <div className="flex gap-2">
                        <Button className="flex-1" disabled={busy === o.id} onClick={() => { run(o.id, () => setOrderStatus(o.id, "PREPARING")); setRecipe(o); }}>
                          <ChefHat className="h-5 w-5" /> เริ่มทำ
                        </Button>
                        <Button variant="outline" onClick={() => setRecipe(o)} aria-label="ดูสูตร"><BookOpen className="h-5 w-5" /></Button>
                      </div>
                    )}
                    {o.status === "PREPARING" && (
                      <div className="grid grid-cols-2 gap-2">
                        <Button variant="outline" className="whitespace-nowrap border-brand-300 px-2 text-brand-800" onClick={() => setRecipe(o)}>
                          <BookOpen className="h-5 w-5" /> ดูสูตร
                        </Button>
                        <Button variant="success" className="whitespace-nowrap px-2" disabled={busy === o.id} onClick={() => run(o.id, () => setOrderStatus(o.id, "READY"))}>
                          <BellRing className="h-5 w-5" /> พร้อมเสิร์ฟ
                        </Button>
                      </div>
                    )}
                    {o.status === "READY" && (
                      <Button variant="outline" className="w-full" disabled={busy === o.id} onClick={() => run(o.id, () => setOrderStatus(o.id, "COMPLETED"))}>
                        <CheckCheck className="h-5 w-5" /> เสิร์ฟแล้ว
                      </Button>
                    )}
                    {!o.paid_at && o.status !== "PENDING" && (
                      <Button variant="outline" className="mt-2 w-full border-amber-300 text-amber-900" onClick={() => setPaying([o])}>
                        <Receipt className="h-4 w-4" /> เก็บเงิน {formatTHB(o.total_amount)}
                      </Button>
                    )}
                    <button className="mt-1 w-full text-center text-xs text-stone-400 hover:text-red-600" onClick={() => { setReason(""); setVoiding(o); }}>
                      ยกเลิกบิล
                    </button>
                  </OrderCard>
                ))}
                {orders.length === 0 && <p className="py-6 text-center text-sm text-stone-400">ว่าง</p>}
              </div>
            </section>
          );
        })}
      </div>

      <div className="border-t bg-white px-4 py-2">
        <button className="text-sm font-medium text-stone-600" onClick={() => setShowDone(!showDone)}>
          {showDone ? "▾" : "▸"} เสร็จสิ้น/ยกเลิกวันนี้ ({queue.done.length})
        </button>
        {showDone && (
          <div className="mt-2 flex max-h-48 flex-wrap gap-2 overflow-y-auto pb-2">
            {queue.done.map((o) => (
              <div key={o.id} className={cn("rounded-lg border px-3 py-1.5 text-sm", o.status === "CANCELLED" && "border-red-200 bg-red-50")}>
                <b>#{o.order_number}</b> · {formatTHB(o.total_amount)} · {STATUS_LABEL[o.status]}
                {o.void_reason && <span className="text-red-600"> ({o.void_reason}{o.stock_restored ? ", คืนสต็อกแล้ว" : ""})</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {recipe && (
        <RecipeSheet
          order={recipe}
          onClose={() => setRecipe(null)}
          onReady={() => { const o = recipe; setRecipe(null); run(o.id, () => setOrderStatus(o.id, "READY")); }}
        />
      )}
      <SettleDialog
        open={!!paying}
        onClose={() => setPaying(null)}
        title={paying ? (paying.length > 1 ? `เก็บเงิน ${paying[0].table_label ?? ""}` : `เก็บเงิน #${paying[0].order_number}`) : ""}
        orderIds={paying?.map((o) => o.id) ?? []}
        total={paying?.reduce((a, o) => a + Number(o.total_amount), 0) ?? 0}
        promptpayId={promptpayId}
        onDone={async () => {
          setPaying(null);
          await refresh();
          await refreshPulse();
        }}
      />

      <Modal open={!!voiding} onClose={() => setVoiding(null)} title={voiding ? `ยกเลิกบิล #${voiding.order_number}` : ""}>
        {voiding && (
          <div className="space-y-4">
            <p className={cn("rounded-xl p-3 text-sm", ["PENDING", "QUEUED"].includes(voiding.status) ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900")}>
              {["PENDING", "QUEUED"].includes(voiding.status)
                ? "ยังไม่เริ่มปรุง — ระบบจะคืนวัตถุดิบกลับเข้าสต็อกอัตโนมัติ"
                : "เริ่มปรุงแล้ว — วัตถุดิบถูกใช้ไปแล้ว จะไม่คืนเข้าสต็อก"}
            </p>
            <div className="flex flex-wrap gap-2">
              {VOID_REASONS.map((r) => (
                <button key={r} className={cn("rounded-full border px-3 py-1.5 text-sm", reason === r && "border-red-500 bg-red-50 text-red-700")} onClick={() => setReason(r)}>
                  {r}
                </button>
              ))}
            </div>
            <Input placeholder="ระบุเหตุผล" value={reason} onChange={(e) => setReason(e.target.value)} />
            <Button
              size="lg"
              variant="destructive"
              className="w-full"
              disabled={!reason.trim()}
              onClick={async () => {
                const ok = await run(voiding.id, () => voidOrder(voiding.id, reason), `ยกเลิก #${voiding.order_number} แล้ว`);
                if (ok) setVoiding(null);
              }}
            >
              <XCircle className="h-5 w-5" /> ยืนยันยกเลิกบิล
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

const elapsed = (m: number) => (m < 60 ? `${m} นาที` : m < 1440 ? `${Math.floor(m / 60)} ชม. ${m % 60} น.` : `${Math.floor(m / 1440)} วัน`);

function OrderCard({ order: o, children }: { order: Order; children: React.ReactNode }) {
  const mins = Math.floor((Date.now() - new Date(o.created_at).getTime()) / 60000);
  return (
    <div data-unseen={!o.seen_at || undefined} className={cn("scroll-mt-3 rounded-xl border bg-white p-3 shadow-sm", !o.seen_at ? "border-red-400 ring-2 ring-red-400/60" : "border-stone-200")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-2xl font-black leading-none">#{o.order_number}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <Badge tone={o.source === "QR" ? "blue" : "neutral"}>
              {o.source === "QR" ? <QrCode className="h-3 w-3" /> : <Store className="h-3 w-3" />} {o.source === "QR" ? "QR" : "หน้าร้าน"}
            </Badge>
            {o.table_label && <Badge tone="brand">{o.table_label}</Badge>}
            {!o.seen_at && <Badge tone="red" className="animate-pulse">ใหม่</Badge>}
            {!o.paid_at && o.status !== "PENDING" && <Badge tone="amber">จ่ายทีหลัง</Badge>}
            {o.customer_name && <Badge tone="green"><Star className="h-3 w-3" />{o.customer_name}</Badge>}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold">{formatTHB(o.total_amount)}</div>
          <div className={cn("text-xs", mins >= 15 ? "font-semibold text-red-600" : "text-stone-500")}>
            {formatTime(o.created_at)} · {elapsed(mins)}
          </div>
          {o.status === "PENDING" && (
            <div className="text-xs font-medium text-amber-700">{o.payment_method === "PROMPTPAY" ? "ลูกค้าเลือกโอน" : "จ่ายที่เคาน์เตอร์"}</div>
          )}
        </div>
      </div>
      <ul className="my-2 space-y-0.5 border-y border-dashed py-2 text-sm">
        {o.order_items?.map((i) => (
          <li key={i.id}>
            <b>{i.quantity}×</b> {i.product_name}
            {i.modifiers.length > 0 && <span className="text-stone-500"> · {i.modifiers.map((m) => m.name).join(", ")}</span>}
            {i.note && <div className="pl-5 text-xs italic text-brand-700">“{i.note}”</div>}
          </li>
        ))}
      </ul>
      {o.customer_note && <p className="mb-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900"><StickyNote className="mr-1 inline h-3.5 w-3.5" />{o.customer_note}</p>}
      {children}
    </div>
  );
}
