"use server";
import { revalidatePath } from "next/cache";
import { one, query, rpc } from "@/lib/db";
import { canManage, requireStore } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/utils";

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

async function manager() {
  const ctx = await requireStore();
  if (!canManage(ctx.role)) throw new Error("NOT_FOUND");
  return ctx;
}
function done<T>(data: T): Result<T> {
  revalidatePath("/menu");
  revalidatePath("/pos");
  return { ok: true, data };
}
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: rpcErrorMessage(e as Error) });

/* ---------------- categories ---------------- */
export async function saveCategory(input: { id?: string; name: string; sort_order: number }): Promise<Result> {
  try {
    const { store } = await manager();
    if (input.id) await query("update categories set name = $1, sort_order = $2 where id = $3 and store_id = $4", [input.name, input.sort_order, input.id, store.id]);
    else await query("insert into categories (store_id, name, sort_order) values ($1, $2, $3)", [store.id, input.name, input.sort_order]);
    return done(null);
  } catch (e) {
    return fail(e);
  }
}
export async function deleteCategory(id: string): Promise<Result> {
  try {
    const { store } = await manager();
    await query("delete from categories where id = $1 and store_id = $2", [id, store.id]);
    return done(null);
  } catch (e) {
    return fail(e);
  }
}

/* ---------------- images (WebP ≤100KB, compressed in the browser) ---------------- */
export async function uploadImage(base64: string): Promise<Result<string>> {
  try {
    const { store } = await manager();
    const bytes = Buffer.from(base64, "base64");
    if (bytes.length > 150 * 1024) return { ok: false, error: "รูปใหญ่เกินไป" };
    // WebP magic: RIFF....WEBP
    if (bytes.subarray(0, 4).toString() !== "RIFF" || bytes.subarray(8, 12).toString() !== "WEBP") return { ok: false, error: "รองรับเฉพาะ WebP" };
    const row = await one<{ id: string }>("insert into product_images (store_id, data) values ($1, decode($2, 'base64')) returning id", [store.id, base64]);
    return { ok: true, data: `/api/images/${row!.id}` };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------- products ---------------- */
export type BomInput = { ingredient_id: string; quantity_used: number };
export interface SizeInput {
  id?: string;
  name: string;
  price: number;
  is_available: boolean;
  recipe: BomInput[];
}
export interface ProductInput {
  id?: string;
  category_id: string | null;
  name: string;
  description: string;
  prep_steps?: string;
  price: number;
  image_url: string | null;
  is_available: boolean;
  is_recommended: boolean;
  sort_order: number;
  recipe: BomInput[];
  modifier_group_ids: string[];
  sizes: SizeInput[];
}

const cleanBom = (lines: BomInput[]) => {
  const out = lines.filter((r) => r.ingredient_id && Number(r.quantity_used) > 0).map((r) => ({ ingredient_id: r.ingredient_id, quantity_used: Number(r.quantity_used) }));
  if (new Set(out.map((r) => r.ingredient_id)).size !== out.length) throw new Error("DUPLICATE_INGREDIENT");
  return out;
};

/** Product + sizes + recipes are saved by one SQL function → one transaction. */
export async function saveProduct(input: ProductInput): Promise<Result<string>> {
  try {
    const { store, userId } = await manager();
    if (!input.name.trim()) return { ok: false, error: "กรุณาใส่ชื่อเมนู" };
    if (input.sizes.some((s) => !s.name.trim())) return { ok: false, error: "กรุณาตั้งชื่อไซซ์ให้ครบ" };
    if (new Set(input.sizes.map((s) => s.name.trim())).size !== input.sizes.length) return { ok: false, error: "ชื่อไซซ์ซ้ำกัน" };
    if (input.sizes.some((s) => !(Number(s.price) >= 0))) return { ok: false, error: "ราคาไซซ์ไม่ถูกต้อง" };
    const data = {
      ...input,
      price: Number(input.price) || 0,
      recipe: cleanBom(input.recipe),
      sizes: input.sizes.map((s) => ({ ...s, name: s.name.trim(), price: Number(s.price) || 0, recipe: cleanBom(s.recipe) })),
    };
    const id = await rpc<string>("save_product", { p_user_id: userId, p_store_id: store.id, p_data: data });
    await query("update products set prep_steps = nullif(trim($1), '') where id = $2 and store_id = $3", [(input.prep_steps ?? "").slice(0, 2000), id, store.id]);
    return done(id);
  } catch (e) {
    if ((e as Error).message === "DUPLICATE_INGREDIENT") return { ok: false, error: "มีวัตถุดิบซ้ำในสูตรเดียวกัน" };
    return fail(e);
  }
}

export async function toggleProductAvailable(id: string, available: boolean): Promise<Result> {
  try {
    const { store } = await requireStore(); // cashiers may mark sold out
    await query("update products set is_available = $1 where id = $2 and store_id = $3", [available, id, store.id]);
    return done(null);
  } catch (e) {
    return fail(e);
  }
}

export async function deleteProduct(id: string): Promise<Result> {
  try {
    const { store } = await manager();
    await query("delete from products where id = $1 and store_id = $2", [id, store.id]);
    return done(null);
  } catch (e) {
    return fail(e);
  }
}

/* ---------------- modifier groups ---------------- */
export interface ModifierGroupInput {
  id?: string;
  name: string;
  min_select: number;
  max_select: number;
  modifiers: { id?: string; name: string; price_delta: number; is_available: boolean; recipe: { ingredient_id: string; quantity_used: number }[] }[];
}

export async function saveModifierGroup(input: ModifierGroupInput): Promise<Result> {
  try {
    const { store, userId } = await manager();
    if (input.max_select < Math.max(1, input.min_select)) return { ok: false, error: "จำนวนเลือกสูงสุดต้องไม่น้อยกว่าขั้นต่ำ" };
    // one SQL call: checks the group and every option belong to this store, and saves all or nothing
    await rpc("save_modifier_group", {
      p_user_id: userId,
      p_store_id: store.id,
      p_data: {
        id: input.id ?? null,
        name: input.name,
        min_select: input.min_select,
        max_select: input.max_select,
        modifiers: input.modifiers.map((m) => ({ ...m, recipe: m.recipe.filter((r) => r.ingredient_id && r.quantity_used > 0) })),
      },
    });
    return done(null);
  } catch (e) {
    return fail(e);
  }
}

export async function deleteModifierGroup(id: string): Promise<Result> {
  try {
    const { store } = await manager();
    await query("delete from modifier_groups where id = $1 and store_id = $2", [id, store.id]);
    return done(null);
  } catch (e) {
    return fail(e);
  }
}
