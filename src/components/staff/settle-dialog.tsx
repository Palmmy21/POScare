"use client";
import { useEffect, useState } from "react";
import { Banknote, QrCode } from "lucide-react";
import { settleOrders } from "@/actions/tables";
import { callAction } from "@/lib/call-action";
import { CashFields, cashButtonLabel, useCashEntry } from "@/components/staff/cash-panel";
import { formatTHB } from "@/lib/utils";
import type { PaymentMethod } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/card";
import { PromptPayQR } from "@/components/promptpay-qr";
import { useToast } from "@/components/ui/toast";

/** Take payment for one or more unpaid orders (a whole table) in a single transaction. */
export function SettleDialog({
  open,
  onClose,
  title = "เก็บเงิน",
  orderIds,
  total,
  promptpayId,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  orderIds: string[];
  total: number;
  promptpayId: string | null;
  onDone: (change: number | null) => void;
}) {
  const toast = useToast();
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setMethod("CASH");
    }
  }, [open]);

  const cashEntry = useCashEntry(total, open);

  async function submit() {
    setBusy(true);
    const res = await callAction(() => settleOrders({ orderIds, method, cashReceived: method === "CASH" ? cashEntry.amount : null }));
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    toast(method === "CASH" && res.data.change_amount ? `รับเงินแล้ว · ทอน ${formatTHB(res.data.change_amount)}` : "รับชำระเงินแล้ว");
    onDone(res.data.change_amount);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <Button size="xl" variant={method === "CASH" ? "success" : "default"} className="w-full" disabled={busy || (method === "CASH" && !cashEntry.canSave) || (method === "PROMPTPAY" && !promptpayId)} onClick={submit}>
          {busy ? "กำลังบันทึก…" : method === "CASH" ? cashButtonLabel(cashEntry, "รับเงินสด") : "ตรวจสลิปแล้ว · ยืนยันยอดโอน"}
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex items-end justify-between">
          <span className="text-stone-500">ยอดที่ต้องชำระ{orderIds.length > 1 ? ` (${orderIds.length} บิล)` : ""}</span>
          <b className="tabular text-3xl">{formatTHB(total)}</b>
        </div>
        <Segmented
          className="w-full"
          value={method}
          onChange={setMethod}
          options={[
            ["CASH", <span key="c" className="flex items-center justify-center gap-1.5"><Banknote className="h-4 w-4" /> เงินสด</span>],
            ["PROMPTPAY", <span key="p" className="flex items-center justify-center gap-1.5"><QrCode className="h-4 w-4" /> PromptPay</span>],
          ]}
        />
        {method === "CASH" ? (
          <>
            <CashFields total={total} entry={cashEntry} />
          </>
        ) : promptpayId ? (
          <PromptPayQR promptpayId={promptpayId} amount={total} size={240} />
        ) : (
          <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">ยังไม่ได้ตั้งค่า PromptPay — ไปที่หน้า ตั้งค่า</p>
        )}
      </div>
    </Modal>
  );
}
