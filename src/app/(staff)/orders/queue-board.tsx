"use client";
import { useRef, useState } from "react";
import { Bell, BellOff, QrCode, Store, Banknote, ChefHat, CheckCheck, BellRing, XCircle, StickyNote } from "lucide-react";
import { confirmPayment, fetchQueue, setOrderStatus, voidOrder } from "@/actions/orders";
import { usePolling } from "@/lib/use-polling";
import { playNewOrderChime, unlockAudio } from "@/lib/sound";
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

export default function QueueBoard({ initial }: { initial: Queue }) {
  const toast = useToast();
  const [queue, setQueue] = useState(initial);
  const [sound, setSound] = useState(false);
  const known = useRef(new Set(initial.active.map((o) => o.id)));
  const [paying, setPaying] = useState<Order | null>(null);
  const [cash, setCash] = useState("");
  const [voiding, setVoiding] = useState<Order | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  async function refresh() {
    const next = await fetchQueue();
    const fresh = next.active.filter((o) => !known.current.has(o.id));
    if (fresh.length) {
      if (sound) playNewOrderChime();
      fresh.forEach((o) => known.current.add(o.id));
      toast(`ออเดอร์ใหม่ ${fresh.map((o) => "#" + o.order_number).join(", ")}`, "info");
    }
    setQueue(next);
  }
  usePolling(refresh, 3000);

  async function run(id: string, fn: () => Promise<{ ok: boolean; error?: string }>, okMsg?: string) {
    setBusy(id);
    const res = await fn();
    setBusy(null);
    if (!res.ok) toast(res.error ?? "ผิดพลาด", "error");
    else if (okMsg) toast(okMsg);
    await refresh();
    return res.ok;
  }

  const cashNum = Number(cash || 0);

  return (
    <div className="flex h-[calc(100dvh-62px)] flex-col md:h-dvh">
      <header className="flex items-center justify-between gap-3 border-b bg-white px-4 py-3">
        <div>
          <h1 className="text-xl font-bold">คิวออเดอร์รวม</h1>
          <p className="text-sm text-stone-500">QR ลูกค้า + หน้าร้าน · อัปเดตอัตโนมัติทุก 3 วินาที</p>
        </div>
        <Button
          variant={sound ? "success" : "outline"}
          onClick={() => {
            unlockAudio();
            if (!sound) playNewOrderChime();
            setSound(!sound);
          }}
        >
          {sound ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
          {sound ? "เสียงแจ้งเตือนเปิด" : "เปิดเสียงแจ้งเตือน"}
        </Button>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 sm:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const orders = queue.active.filter((o) => o.status === col.status);
          return (
            <section key={col.status} className={cn("flex min-h-40 flex-col rounded-2xl border-t-4 bg-stone-50 xl:min-h-0", col.tone)}>
              <div className="flex items-center justify-between px-3 py-2">
                <h2 className="font-semibold">{col.title}</h2>
                <Badge>{orders.length}</Badge>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto px-3 pb-3">
                {orders.map((o) => (
                  <OrderCard key={o.id} order={o}>
                    {o.status === "PENDING" && (
                      <div className="grid grid-cols-2 gap-2">
                        <Button variant="success" disabled={busy === o.id} onClick={() => { setCash(""); setPaying(o); }}>
                          <Banknote className="h-5 w-5" /> รับเงินสด
                        </Button>
                        <Button disabled={busy === o.id} onClick={() => run(o.id, () => confirmPayment(o.id, "PROMPTPAY"), `#${o.order_number} ยืนยันยอดโอนแล้ว`)}>
                          <QrCode className="h-5 w-5" /> ยืนยันยอดโอน
                        </Button>
                      </div>
                    )}
                    {o.status === "QUEUED" && (
                      <Button className="w-full" disabled={busy === o.id} onClick={() => run(o.id, () => setOrderStatus(o.id, "PREPARING"))}>
                        <ChefHat className="h-5 w-5" /> เริ่มทำ
                      </Button>
                    )}
                    {o.status === "PREPARING" && (
                      <Button variant="success" className="w-full" disabled={busy === o.id} onClick={() => run(o.id, () => setOrderStatus(o.id, "READY"))}>
                        <BellRing className="h-5 w-5" /> พร้อมเสิร์ฟ
                      </Button>
                    )}
                    {o.status === "READY" && (
                      <Button variant="outline" className="w-full" disabled={busy === o.id} onClick={() => run(o.id, () => setOrderStatus(o.id, "COMPLETED"))}>
                        <CheckCheck className="h-5 w-5" /> ลูกค้ารับแล้ว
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

      <Modal open={!!paying} onClose={() => setPaying(null)} title={paying ? `รับเงินสด #${paying.order_number}` : ""}>
        {paying && (
          <div className="space-y-4">
            <div className="flex justify-between text-lg">
              <span>ยอดบิล</span>
              <b className="text-2xl">{formatTHB(paying.total_amount)}</b>
            </div>
            <Input inputMode="decimal" autoFocus className="h-16 text-center text-3xl font-bold" placeholder="รับเงินมา" value={cash} onChange={(e) => setCash(e.target.value.replace(/[^0-9.]/g, ""))} />
            <div className="grid grid-cols-4 gap-2">
              {[paying.total_amount, 100, 500, 1000].filter((v, i, a) => v >= paying.total_amount && a.indexOf(v) === i).map((v) => (
                <Button key={v} variant="outline" onClick={() => setCash(String(v))}>
                  {v === paying.total_amount ? "พอดี" : v}
                </Button>
              ))}
            </div>
            <div className="rounded-2xl bg-emerald-50 p-4 text-center text-emerald-800">
              <div className="text-sm">เงินทอน</div>
              <div className="text-4xl font-black">{formatTHB(Math.max(0, (cashNum || paying.total_amount) - paying.total_amount))}</div>
            </div>
            <Button
              size="xl"
              variant="success"
              className="w-full"
              disabled={!!cash && cashNum < paying.total_amount}
              onClick={async () => {
                const ok = await run(paying.id, () => confirmPayment(paying.id, "CASH", cashNum || paying.total_amount), `#${paying.order_number} รับเงินแล้ว ส่งเข้าครัว`);
                if (ok) setPaying(null);
              }}
            >
              ยืนยันรับเงิน & ส่งเข้าครัว
            </Button>
          </div>
        )}
      </Modal>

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

function OrderCard({ order: o, children }: { order: Order; children: React.ReactNode }) {
  const mins = Math.floor((Date.now() - new Date(o.created_at).getTime()) / 60000);
  return (
    <div className="rounded-xl border border-stone-200 bg-white p-3 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-2xl font-black leading-none">#{o.order_number}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            <Badge tone={o.source === "QR" ? "blue" : "neutral"}>
              {o.source === "QR" ? <QrCode className="h-3 w-3" /> : <Store className="h-3 w-3" />} {o.source === "QR" ? "QR" : "หน้าร้าน"}
            </Badge>
            {o.table_label && <Badge tone="brand">{o.table_label}</Badge>}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xl font-bold">{formatTHB(o.total_amount)}</div>
          <div className={cn("text-xs", mins >= 15 ? "font-semibold text-red-600" : "text-stone-500")}>
            {formatTime(o.created_at)} · {mins} นาที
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
