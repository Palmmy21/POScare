import generatePayload from "promptpay-qr";

/** EMVCo PromptPay payload with the amount locked to the bill (scanned by any Thai banking app). */
export function promptPayPayload(promptpayId: string, amount: number) {
  return generatePayload(promptpayId.replace(/[^0-9]/g, ""), { amount: Math.round(amount * 100) / 100 });
}
