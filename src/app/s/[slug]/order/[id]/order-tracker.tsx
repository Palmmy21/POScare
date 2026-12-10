"use client";
import { useBrand } from "@/components/branding/brand-context";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, ChefHat, Clock, BellRing, XCircle, Receipt } from "lucide-react";
import { getPublicOrder } from "@/actions/orders";
import { usePolling } from "@/lib/use-polling";
import { cn, formatTHB, formatTime } from "@/lib/utils";
import type { PublicOrder } from "@/lib/types";
import { PromptPayQR } from "@/components/promptpay-qr";
import { Card } from "@/components/ui/card";

const STEPS = [
  { key: "PENDING", label: "รอตรวจสอบยอด", icon: Clock },
  { key: "COOKING", label: "กำลังทำ", icon: ChefHat },
  { key: "READY", label: "พร้อมเสิร์ฟ", icon: BellRing },
] as const;

function stepIndex(s: PublicOrder["status"]) {
  if (s === "PENDING") return 0;
  if (s === "QUEUED" || s === "PREPARING") return 1;
  return 2; // READY / COMPLETED
}

export default function OrderTracker({ initial }: { initial: PublicOrder }) {
  const [order, setOrder] = useState(initial);
  const prev = useRef(initial.status);
  const finished = order.status === "COMPLETED" || order.status === "CANCELLED";

  // No websocket on Neon/Vercel free tier → light polling while the page is visible.
  usePolling(async () => {
    const next = await getPublicOrder(order.id);
    if (next) setOrder(next);
  }, finished && order.paid ? null : 3000);

  useEffect(() => {
    if (order.status === "READY" && prev.current !== "READY") navigator.vibrate?.([300, 150, 300]);
    prev.current = order.status;
  }, [order.status]);

  const brand = useBrand();
  const idx = stepIndex(order.status);
  const cancelled = order.status === "CANCELLED";

  return (
    <div className="mx-auto min-h-dvh max-w-md p-4 pb-10">
      <div className="mb-4 flex items-center justify-center gap-2 text-sm font-medium text-stone-600">
        {brand?.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={brand.logoUrl} alt="" className="h-8 w-8 rounded-lg bg-white object-contain p-0.5 shadow-soft" />
        )}
        {order.store.name}
      </div>

      <Card className={cn("p-6 text-center", order.status === "READY" && "border-emerald-400 bg-emerald-50")}>
        <div className="text-sm text-stone-500">หมายเลขออเดอร์</div>
        <div className="my-1 text-6xl font-black tracking-tight text-stone-900">#{order.order_number}</div>
        <div className="text-sm text-stone-500">
          {order.table_label ? `${order.table_label} · ` : ""}สั่งเมื่อ {formatTime(order.created_at)}
        </div>

        {cancelled ? (
          <div className="mt-5 flex items-center justify-center gap-2 text-lg font-semibold text-red-600">
            <XCircle className="h-6 w-6" /> ออเดอร์ถูกยกเลิก กรุณาติดต่อพนักงาน
          </div>
        ) : (
          <div className="mt-6 flex items-start justify-between">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              const doneStep = i < idx || (i === idx && i === 2);
              const current = i === idx;
              return (
                <div key={s.key} className="flex flex-1 flex-col items-center">
                  <div className="relative flex w-full items-center justify-center">
                    {i > 0 && <div className={cn("absolute right-1/2 h-1 w-full -translate-x-5", i <= idx ? "bg-brand-500" : "bg-stone-200")} />}
                    <div
                      className={cn(
                        "relative z-10 flex h-12 w-12 items-center justify-center rounded-full",
                        doneStep ? "bg-emerald-500 text-white" : current ? "animate-pulse bg-brand-600 text-white" : "bg-stone-200 text-stone-400",
                      )}
                    >
                      {doneStep && i !== 2 ? <Check className="h-6 w-6" /> : <Icon className="h-6 w-6" />}
                    </div>
                  </div>
                  <div className={cn("mt-2 text-sm", current ? "font-bold text-stone-900" : "text-stone-500")}>{s.label}</div>
                </div>
              );
            })}
          </div>
        )}
        {order.status === "READY" && <div className="mt-5 text-xl font-bold text-emerald-700">อาหารพร้อมแล้ว รับที่เคาน์เตอร์ได้เลย</div>}
      </Card>

      {!order.paid && order.status !== "PENDING" && order.status !== "CANCELLED" && (
        <Card className="mt-4 flex items-center gap-3 border-amber-200 bg-amber-50 p-4">
          <Receipt className="h-6 w-6 shrink-0 text-amber-700" />
          <div className="text-sm text-amber-950">
            <div className="font-semibold">ทานก่อน จ่ายทีหลัง · ยอด {formatTHB(order.total_amount)}</div>
            ทานเสร็จแล้วเรียกพนักงานเช็คบิลได้เลย
          </div>
        </Card>
      )}
      {order.paid && order.status !== "CANCELLED" && order.status !== "PENDING" && (
        <div className="mt-3 flex items-center justify-center gap-1.5 text-sm font-medium text-emerald-700">
          <Check className="h-4 w-4" /> ชำระเงินแล้ว ขอบคุณค่ะ
        </div>
      )}

      {order.status === "PENDING" && (
        <Card className="mt-4 p-5">
          {order.payment_method === "PROMPTPAY" && order.store.promptpay_id ? (
            <>
              <div className="mb-3 text-center font-semibold">สแกนจ่ายแล้วแสดงสลิปให้พนักงาน</div>
              <PromptPayQR promptpayId={order.store.promptpay_id} amount={Number(order.total_amount)} />
              <p className="mt-3 text-center text-sm text-stone-500">พนักงานจะตรวจสอบยอดแล้วส่งเข้าครัวทันที</p>
            </>
          ) : (
            <div className="text-center">
              <div className="text-lg font-semibold">ชำระเงินที่เคาน์เตอร์</div>
              <p className="text-stone-600">
                แจ้งหมายเลข <b>#{order.order_number}</b> และชำระ <b>{formatTHB(order.total_amount)}</b>
              </p>
            </div>
          )}
        </Card>
      )}

      <Card className="mt-4 p-5">
        <div className="mb-2 font-semibold">รายการอาหาร</div>
        <ul className="divide-y divide-stone-100">
          {order.items.map((it, i) => (
            <li key={i} className="flex justify-between gap-3 py-2">
              <div>
                <div>
                  {it.quantity} × {it.name}
                </div>
                {it.modifiers.length > 0 && <div className="text-sm text-stone-500">{it.modifiers.map((m) => m.name).join(", ")}</div>}
                {it.note && <div className="text-sm italic text-stone-500">“{it.note}”</div>}
              </div>
              <div className="font-medium">{formatTHB(Number(it.unit_price) * it.quantity)}</div>
            </li>
          ))}
        </ul>
        <div className="tabular mt-2 flex justify-between border-t border-stone-200 pt-3 text-lg font-bold">
          <span>รวม</span>
          <span>{formatTHB(order.total_amount)}</span>
        </div>
      </Card>

      <div className="mt-6 text-center">
        <Link href={`/s/${order.store.slug}${order.table_label ? `?t=${encodeURIComponent(order.table_label)}` : ""}`} className="font-medium text-brand-700 hover:underline">
          <ArrowLeft className="mr-1 inline h-4 w-4" /> สั่งเพิ่ม
        </Link>
      </div>
    </div>
  );
}
