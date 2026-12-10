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
    const { store } = await manager();
    if (input.max_select < Math.max(1, input.min_select)) return { ok: false, error: "จำนวนเลือกสูงสุดต้องไม่น้อยกว่าขั้นต่ำ" };
    let gid = input.id;
    if (gid) {
      await query("update modifier_groups set name=$1, min_select=$2, max_select=$3 where id=$4 and store_id=$5", [input.name, input.min_select, input.max_select, gid, store.id]);
    } else {
      gid = (await one<{ id: string }>("insert into modifier_groups (store_id, name, min_select, max_select) values ($1,$2,$3,$4) returning id", [store.id, input.name, input.min_select, input.max_select]))!.id;
    }
    const keep = input.modifiers.filter((m) => m.id).map((m) => m.id);
    await query("delete from modifiers where group_id = $1 and store_id = $2 and not (id = any($3::uuid[]))", [gid, store.id, keep]);
    for (const [i, m] of input.modifiers.entries()) {
      let mid = m.id;
      if (mid) await query("update modifiers set name=$1, price_delta=$2, is_available=$3, sort_order=$4 where id=$5 and store_id=$6", [m.name, m.price_delta, m.is_available, i, mid, store.id]);
      else mid = (await one<{ id: string }>("insert into modifiers (store_id, group_id, name, price_delta, is_available, sort_order) values ($1,$2,$3,$4,$5,$6) returning id", [store.id, gid, m.name, m.price_delta, m.is_available, i]))!.id;
      await query(
        "delete from modifier_recipes where modifier_id = $1 and store_id = $2", [mid, store.id]);
      await query(
        `insert into modifier_recipes (store_id, modifier_id, ingredient_id, quantity_used)
         select $2, $1, (x->>'ingredient_id')::uuid, (x->>'quantity_used')::numeric from jsonb_array_elements($3::jsonb) x`,
        [mid, store.id, JSON.stringify(m.recipe.filter((r) => r.ingredient_id && r.quantity_used > 0))],
      );
    }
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
