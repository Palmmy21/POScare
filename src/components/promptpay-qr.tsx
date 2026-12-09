"use client";
import { QRCodeSVG } from "qrcode.react";
import { promptPayPayload } from "@/lib/promptpay";
import { formatTHB } from "@/lib/utils";

/** Dynamic PromptPay QR with the amount locked to the bill. */
export function PromptPayQR({ promptpayId, amount, size = 220 }: { promptpayId: string; amount: number; size?: number }) {
  return (
    <div className="flex flex-col items-center">
      <div className="rounded-2xl border-4 border-[#113566] bg-white p-3">
        <div className="mb-2 rounded-md bg-[#113566] py-1 text-center text-sm font-bold tracking-wide text-white">PromptPay</div>
        <QRCodeSVG value={promptPayPayload(promptpayId, amount)} size={size} level="M" />
      </div>
      <div className="mt-2 text-2xl font-bold text-[#113566]">{formatTHB(amount)}</div>
      <div className="text-xs text-stone-500">ยอดเงินถูกล็อกตามบิล · สแกนด้วยแอปธนาคารใดก็ได้</div>
    </div>
  );
}
