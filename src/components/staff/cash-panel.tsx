"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { cn, formatTHB } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Change of this much or more means the customer handed over at least one banknote too many — usually a typo. */
export const UNUSUAL_CHANGE = 1000;
const MAX_CASH = 100000;

export type CashCheck =
  | { kind: "empty"; amount: null; change: 0 }
  | { kind: "invalid" | "zero" | "too_big"; amount: null; change: 0 }
  | { kind: "short"; amount: number; change: number }
  | { kind: "unusual" | "ok"; amount: number; change: number };

export function checkCash(raw: string, total: number): CashCheck {
  const s = raw.trim();
  if (!s) return { kind: "empty", amount: null, change: 0 };
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return { kind: "invalid", amount: null, change: 0 };
  const n = Number(s);
  if (n <= 0) return { kind: "zero", amount: null, change: 0 };
  if (n > MAX_CASH) return { kind: "too_big", amount: null, change: 0 };
  const change = Math.round((n - total) * 100) / 100;
  if (change < 0) return { kind: "short", amount: n, change };
  return { kind: change >= UNUSUAL_CHANGE ? "unusual" : "ok", amount: n, change };
}

/**
 * Cash entry with guard rails: an amount is required (no more silent "exact" on an empty box),
 * ฿0 / short / nonsense amounts block saving, and an unusually large amount needs an explicit confirm.
 */
export function useCashEntry(total: number, open: boolean) {
  const [cash, setCash] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  useEffect(() => {
    if (open) setCash("");
  }, [open]);
  useEffect(() => setConfirmed(false), [cash]);
  const check = checkCash(cash, total);
  const canSave = check.kind === "ok" || (check.kind === "unusual" && confirmed);
  return { cash, setCash, check, confirmed, setConfirmed, canSave, amount: check.amount };
}

export function CashFields({ total, entry }: { total: number; entry: ReturnType<typeof useCashEntry> }) {
  const { cash, setCash, check, confirmed, setConfirmed } = entry;
  const quick = Array.from(new Set([total, ...[100, 500, 1000].map((b) => Math.ceil(total / b) * b)])).filter((v) => v >= total && v > 0).slice(0, 4);
  const bad = check.kind === "short" || check.kind === "zero" || check.kind === "invalid" || check.kind === "too_big";
  const errorText =
    check.kind === "zero" ? "รับเงิน ฿0 ไม่ได้ ใส่จำนวนเงินที่ได้รับจริง"
    : check.kind === "invalid" ? "จำนวนเงินไม่ถูกต้อง"
    : check.kind === "too_big" ? `ยอดเกิน ${formatTHB(MAX_CASH)} ตรวจตัวเลขอีกครั้ง`
    : null;

  return (
    <>
      <Input
        inputMode="decimal"
        aria-label="รับเงินมา"
        className={cn("h-16 text-center text-3xl font-bold", bad && "border-red-400 focus-visible:ring-red-400", check.kind === "unusual" && "border-amber-400")}
        placeholder="รับเงินมา"
        value={cash}
        onChange={(e) => setCash(e.target.value.replace(/[^0-9.]/g, ""))}
      />
      <div className="grid grid-cols-4 gap-2">
        {quick.map((v) => (
          <Button key={v} variant="outline" size="lg" onClick={() => setCash(String(v))}>
            {v === total ? "พอดี" : v}
          </Button>
        ))}
      </div>

      {check.kind === "unusual" ? (
        <div role="alert" className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <div className="flex gap-2">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <div className="font-bold">ยอดรับเงินสูงผิดปกติ</div>
              <div className="text-sm">
                รับ <b className="tabular">{formatTHB(check.amount)}</b> สำหรับบิล <b className="tabular">{formatTHB(total)}</b> ต้องทอน{" "}
                <b className="tabular">{formatTHB(check.change)}</b> ตรวจว่าพิมพ์เลข 0 เกินหรือเปล่า
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setConfirmed(!confirmed)}
            className={cn(
              "flex w-full items-center justify-center gap-2 rounded-xl border-2 px-3 py-2.5 text-sm font-bold",
              confirmed ? "border-amber-600 bg-amber-600 text-white" : "border-amber-400 bg-white text-amber-900",
            )}
          >
            <span className={cn("flex h-5 w-5 items-center justify-center rounded border-2", confirmed ? "border-white" : "border-amber-500")}>
              {confirmed && <Check className="h-4 w-4" />}
            </span>
            ลูกค้าให้ {formatTHB(check.amount)} จริง
          </button>
        </div>
      ) : (
        <div className={cn("rounded-2xl p-4 text-center", bad ? "bg-red-50 text-red-700" : check.kind === "empty" ? "bg-stone-100 text-stone-500" : "bg-emerald-50 text-emerald-800")}>
          <div className="text-sm">{check.kind === "short" ? "เงินไม่พอ" : "เงินทอน"}</div>
          <div className="tabular text-4xl font-black">
            {check.kind === "short" ? `ขาด ${formatTHB(-check.change)}` : check.kind === "ok" ? formatTHB(check.change) : "–"}
          </div>
          {errorText && <div className="mt-1 text-sm font-semibold">{errorText}</div>}
          {check.kind === "empty" && <div className="mt-1 text-sm">ใส่จำนวนเงินที่รับมา หรือกด “พอดี”</div>}
        </div>
      )}
    </>
  );
}

/** Label for the save button, so it always states the amount being recorded. */
export function cashButtonLabel(entry: ReturnType<typeof useCashEntry>, idle: string) {
  const { check } = entry;
  if (check.kind === "empty") return "ใส่จำนวนเงินที่รับก่อน";
  if (check.kind === "unusual" && !entry.confirmed) return "ติ๊กยืนยันยอดเงินด้านบนก่อน";
  if (check.kind === "ok" || check.kind === "unusual") return `${idle} ${formatTHB(check.amount)}`;
  return "ตรวจจำนวนเงินอีกครั้ง";
}
