import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const thb = new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const formatTHB = (n: number | string | null | undefined) => thb.format(Number(n ?? 0));

const num = new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 });
export const formatNum = (n: number | string | null | undefined) => num.format(Number(n ?? 0));

export const formatPct = (n: number | null | undefined) => (n == null || !isFinite(n) ? "–" : `${n.toFixed(1)}%`);

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
}

/** Today's date (YYYY-MM-DD) in Bangkok time */
export function bangkokToday(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

/** Map Postgres RAISE codes from the RPCs to Thai messages */
export function rpcErrorMessage(err: { message?: string } | null | undefined): string {
  const msg = err?.message ?? "เกิดข้อผิดพลาด";
  const [code, detail] = msg.split(":");
  const map: Record<string, string> = {
    STORE_NOT_FOUND: "ไม่พบร้านค้า",
    EMPTY_ORDER: "ยังไม่มีสินค้าในตะกร้า",
    TOO_MANY_ITEMS: "รายการในบิลเยอะเกินไป",
    PRODUCT_NOT_FOUND: "ไม่พบเมนูนี้",
    SOLD_OUT: `เมนูหมด: ${detail ?? ""}`,
    INSUFFICIENT_STOCK: `วัตถุดิบไม่พอ: ${detail ?? ""}`,
    INVALID_QUANTITY: "จำนวนไม่ถูกต้อง",
    INVALID_MODIFIER: "ตัวเลือกเมนูไม่ถูกต้อง",
    MODIFIER_SELECTION: `กรุณาเลือก "${detail ?? ""}" ให้ครบ`,
    CASH_NOT_ENOUGH: "รับเงินไม่พอกับยอดบิล",
    PAYMENT_METHOD_REQUIRED: "กรุณาเลือกวิธีชำระเงิน",
    ALREADY_PROCESSED: "ออเดอร์นี้ถูกยืนยันไปแล้ว",
    ALREADY_CANCELLED: "ออเดอร์นี้ถูกยกเลิกไปแล้ว",
    INVALID_TRANSITION: "เปลี่ยนสถานะไม่ได้",
    REASON_REQUIRED: "กรุณาระบุเหตุผล",
    NOT_FOUND: "ไม่พบข้อมูล หรือไม่มีสิทธิ์",
    OWNER_ONLY: "เฉพาะเจ้าของร้านเท่านั้น",
    STORE_NOT_EMPTY: "ร้านนี้มีเมนูอยู่แล้ว",
    INVALID_COST: "ต้นทุนไม่ถูกต้อง",
    SIZE_REQUIRED: `กรุณาเลือกไซซ์: ${detail ?? ""}`,
    INVALID_SIZE: "ไซซ์ไม่ถูกต้อง กรุณารีเฟรชเมนู",
    NAME_REQUIRED: "กรุณาใส่ชื่อเมนู",
    SIZE_NAME_REQUIRED: "กรุณาตั้งชื่อไซซ์ให้ครบ",
    TENANT_MISMATCH: "ข้อมูลไม่ตรงกับร้าน กรุณารีเฟรช",
    INVALID_PHONE: "เบอร์โทรไม่ถูกต้อง (9–10 หลัก)",
    TABLE_NOT_FOUND: "ไม่พบโต๊ะนี้",
    TABLE_HAS_UNPAID: "โต๊ะนี้ยังมีบิลค้างชำระ",
    NOTHING_TO_PAY: "ไม่มีบิลที่ต้องชำระ",
    DUPLICATE_NAME: "ชื่อโต๊ะซ้ำกัน",
    INVALID_INPUT: "ข้อมูลไม่ถูกต้อง",
    AMOUNT_MISMATCH: "ยอดในสลิปไม่ตรงกับยอดบิล",
    SLIP_USED: "สลิปนี้ถูกใช้ชำระไปแล้ว",
    SLIP_TOO_OLD: "สลิปนี้เป็นการโอนก่อนสั่งอาหาร ใช้ไม่ได้",
    SLIP_INVALID: "อ่านสลิปไม่ได้",
    ORDER_EXPIRED: "ออเดอร์นี้หมดเวลาชำระและถูกยกเลิกแล้ว กรุณาติดต่อร้านพร้อมสลิป",
    TOO_MANY_ORDERS: "สั่งถี่เกินไป กรุณารอสักครู่แล้วลองใหม่",
    PHONE_HAS_UNPAID: "เบอร์นี้มีออเดอร์ที่ยังไม่ชำระอยู่ 3 รายการแล้ว กรุณาชำระก่อนสั่งเพิ่ม",
    STORE_BUSY: "ร้านมีออเดอร์รอรับจำนวนมาก กรุณาลองใหม่อีกสักครู่",
    MANAGER_ONLY: "ยกเลิกบิลที่ชำระแล้วได้เฉพาะผู้จัดการหรือเจ้าของร้าน",
  };
  if (msg.includes("_nonneg")) return "ราคาหลังรวมตัวเลือกติดลบ กรุณาตรวจราคาตัวเลือกเมนู";
  if (msg.includes("duplicate key") && msg.includes("slug")) return "ลิงก์ร้าน (slug) นี้ถูกใช้แล้ว";
  return map[code?.trim()] ?? msg;
}
