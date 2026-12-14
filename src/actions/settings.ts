"use server";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { query } from "@/lib/db";
import { requireStore, sha256, STORE_COOKIE } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/utils";
import { parseQrDesign, parseTheme } from "@/lib/theme";

export async function updateStore(input: { name: string; promptpay_id: string; order_prefix: string; qr_payment_mode?: string }) {
  const { store, role } = await requireStore();
  if (role !== "owner" && role !== "manager") return { error: "ไม่มีสิทธิ์" };
  const mode = ["BEFORE", "AFTER", "BOTH"].includes(input.qr_payment_mode ?? "") ? input.qr_payment_mode : store.qr_payment_mode;
  try {
    // where the money goes is the owner's call: a manager's save keeps the current PromptPay ID
    const promptpay = role === "owner" ? input.promptpay_id : store.promptpay_id ?? "";
    await query("update stores set name = $1, promptpay_id = nullif(trim($2), ''), order_prefix = upper($3), qr_payment_mode = $5 where id = $4", [
      input.name.trim(), promptpay, input.order_prefix || "CC", store.id, mode,
    ]);
    revalidatePath("/", "layout");
    return {};
  } catch (e) {
    return { error: rpcErrorMessage(e as Error) };
  }
}

/** Accounting API key — shown once, only its sha256 is stored. */
export async function generateApiKey(): Promise<{ key?: string; error?: string }> {
  const { store, role } = await requireStore();
  if (role !== "owner") return { error: "เฉพาะเจ้าของร้านเท่านั้น" };
  const key = "pck_" + crypto.randomBytes(24).toString("hex");
  await query("update stores set api_key_hash = $1 where id = $2", [sha256(key), store.id]);
  revalidatePath("/settings");
  return { key };
}

export async function switchStore(storeId: string) {
  (await cookies()).set(STORE_COOKIE, storeId, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

/** Customer-page theme, logo and table-QR design. */
export async function saveBranding(input: { theme: unknown; logo_url: string | null; qr_design: unknown }) {
  const { store, role } = await requireStore();
  if (role !== "owner" && role !== "manager") return { error: "ไม่มีสิทธิ์" };
  const logo = input.logo_url && /^\/api\/images\/[0-9a-f-]{36}$/.test(input.logo_url) ? input.logo_url : null;
  if (logo) {
    const own = await query("select 1 from product_images where id = $1::uuid and store_id = $2", [logo.slice(12), store.id]);
    if (!own.length) return { error: "ไม่พบรูปโลโก้" };
  }
  try {
    await query("update stores set theme = $2::jsonb, logo_url = $3, qr_design = $4::jsonb where id = $1", [
      store.id, JSON.stringify(parseTheme(input.theme)), logo, JSON.stringify(parseQrDesign(input.qr_design)),
    ]);
    revalidatePath("/", "layout");
    return {};
  } catch (e) {
    return { error: rpcErrorMessage(e as Error) };
  }
}
