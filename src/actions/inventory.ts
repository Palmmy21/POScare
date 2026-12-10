"use server";
import { revalidatePath } from "next/cache";
import { query, rpc } from "@/lib/db";
import { canManage, requireStore } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/utils";
import type { StockLog } from "@/lib/types";

type Result = { ok: true } | { ok: false; error: string };

async function manager() {
  const ctx = await requireStore();
  if (!canManage(ctx.role)) throw new Error("NOT_FOUND");
  return ctx;
}

export async function saveIngredient(input: {
  id?: string;
  name: string;
  unit: string;
  min_stock: number;
  opening_qty?: number;
  opening_cost?: number;
}): Promise<Result> {
  try {
    const { store, userId } = await manager();
    if (!input.name.trim()) return { ok: false, error: "กรุณาใส่ชื่อวัตถุดิบ" };
    if (input.id) {
      await query("update ingredients set name = $1, unit = $2, min_stock = $3 where id = $4 and store_id = $5", [
        input.name.trim(), input.unit, input.min_stock || 0, input.id, store.id,
      ]);
    } else {
      const [row] = await query<{ id: string }>(
        "insert into ingredients (store_id, name, unit, min_stock) values ($1, $2, $3, $4) returning id",
        [store.id, input.name.trim(), input.unit, input.min_stock || 0],
      );
      if (input.opening_qty && input.opening_qty > 0) {
        await rpc("restock_ingredient", {
          p_user_id: userId, p_ingredient_id: row.id, p_quantity: input.opening_qty,
          p_total_cost: input.opening_cost ?? 0, p_note: "ยอดยกมา",
        });
      }
    }
    revalidatePath("/inventory");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: rpcErrorMessage(e as Error) };
  }
}

export async function deleteIngredient(id: string): Promise<Result> {
  try {
    const { store } = await manager();
    await query("delete from ingredients where id = $1 and store_id = $2", [id, store.id]);
    revalidatePath("/inventory");
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.includes("foreign key")) return { ok: false, error: "วัตถุดิบนี้ถูกใช้ในสูตรอาหารอยู่ ลบออกจากสูตรก่อน" };
    return { ok: false, error: rpcErrorMessage(e as Error) };
  }
}

export async function restock(id: string, quantity: number, totalCost: number, note: string): Promise<Result> {
  try {
    const { userId } = await manager();
    await rpc("restock_ingredient", { p_user_id: userId, p_ingredient_id: id, p_quantity: quantity, p_total_cost: totalCost, p_note: note });
    revalidatePath("/inventory");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: rpcErrorMessage(e as Error) };
  }
}

export async function recordStockChange(id: string, type: "WASTE" | "ADJUST", quantity: number, note: string): Promise<Result> {
  try {
    const { userId } = await manager();
    await rpc("record_stock_change", { p_user_id: userId, p_ingredient_id: id, p_type: type, p_quantity: quantity, p_note: note });
    revalidatePath("/inventory");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: rpcErrorMessage(e as Error) };
  }
}

export async function fetchStockLogs(ingredientId: string): Promise<StockLog[]> {
  const { store } = await requireStore();
  return query<StockLog>(
    `select id, ingredient_id, change_amount::float8, type, unit_cost::float8, balance_after::float8, note, created_at
       from stock_logs where ingredient_id = $1 and store_id = $2 order by created_at desc limit 100`,
    [ingredientId, store.id],
  );
}

/* ------------------------------ receipt scan (AI OCR) ------------------------------ */

export async function scanReceipt(input: { data: string; mediaType: string }) {
  const { store, role } = await requireStore();
  if (role === "cashier") return { ok: false as const, error: "เฉพาะผู้จัดการร้าน" };
  const mediaType = input.mediaType as "image/jpeg" | "image/png" | "image/webp";
  if (!["image/jpeg", "image/png", "image/webp"].includes(mediaType)) return { ok: false as const, error: "รองรับเฉพาะรูป JPG / PNG / WebP" };
  if (input.data.length > 6_000_000) return { ok: false as const, error: "รูปใหญ่เกินไป" };
  const { scanReceiptImage, ReceiptOcrUnavailable } = await import("@/lib/receipt-ocr");
  try {
    const ingredients = await query<{ id: string; name: string; unit: string }>("select id, name, unit from ingredients where store_id = $1 order by name", [store.id]);
    return { ok: true as const, data: await scanReceiptImage({ data: input.data, mediaType }, ingredients) };
  } catch (e) {
    if (e instanceof ReceiptOcrUnavailable) return { ok: false as const, error: e.message, setup: true };
    console.error("[receipt-ocr]", e);
    return { ok: false as const, error: e instanceof Error && /[ก-๙]/.test(e.message) ? e.message : "สแกนไม่สำเร็จ ลองใหม่อีกครั้ง" };
  }
}

export async function restockMany(input: {
  note: string;
  items: { ingredient_id?: string | null; new_ingredient?: { name: string; unit: string } | null; quantity: number; total_cost: number }[];
}) {
  const { store, userId, role } = await requireStore();
  if (role === "cashier") return { ok: false as const, error: "เฉพาะผู้จัดการร้าน" };
  try {
    const n = await rpc<number>("restock_many", {
      p_user_id: userId,
      p_store_id: store.id,
      p_items: input.items.map((i) => (i.ingredient_id ? { ingredient_id: i.ingredient_id, quantity: i.quantity, total_cost: i.total_cost } : { new_ingredient: i.new_ingredient, quantity: i.quantity, total_cost: i.total_cost })),
      p_note: input.note,
    });
    revalidatePath("/inventory");
    return { ok: true as const, data: n };
  } catch (e) {
    return { ok: false as const, error: rpcErrorMessage(e as Error) };
  }
}
