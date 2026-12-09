"use server";
import { revalidatePath } from "next/cache";
import { one, query } from "@/lib/db";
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
export interface ProductInput {
  id?: string;
  category_id: string | null;
  name: string;
  description: string;
  price: number;
  image_url: string | null;
  is_available: boolean;
  is_recommended: boolean;
  sort_order: number;
  recipe: { ingredient_id: string; quantity_used: number }[];
  modifier_group_ids: string[];
}

export async function saveProduct(input: ProductInput): Promise<Result> {
  try {
    const { store } = await manager();
    if (!input.name.trim()) return { ok: false, error: "กรุณาใส่ชื่อเมนู" };
    let id = input.id;
    const vals = [input.category_id || null, input.name.trim(), input.description || null, input.price, input.image_url, input.is_available, input.is_recommended, input.sort_order];
    if (id) {
      await query(
        `update products set category_id=$1, name=$2, description=$3, price=$4, image_url=$5, is_available=$6, is_recommended=$7, sort_order=$8
          where id = $9 and store_id = $10`,
        [...vals, id, store.id],
      );
    } else {
      const row = await one<{ id: string }>(
        `insert into products (category_id, name, description, price, image_url, is_available, is_recommended, sort_order, store_id)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
        [...vals, store.id],
      );
      id = row!.id;
    }
    // Replace BOM + modifier links (product is owned by this store, triggers re-check ingredient ownership)
    const recipe = input.recipe.filter((r) => r.ingredient_id && r.quantity_used > 0);
    await query(
      "delete from recipes where product_id = $1 and store_id = $2", [id, store.id]);
    await query(
      `insert into recipes (store_id, product_id, ingredient_id, quantity_used)
       select $2, $1, (x->>'ingredient_id')::uuid, (x->>'quantity_used')::numeric from jsonb_array_elements($3::jsonb) x`,
      [id, store.id, JSON.stringify(recipe)],
    );
    await query(
      "delete from product_modifier_groups where product_id = $1 and store_id = $2", [id, store.id]);
    await query(
      `insert into product_modifier_groups (store_id, product_id, modifier_group_id, sort_order)
       select $2, $1, g.id, x.ord from unnest($3::uuid[]) with ordinality x(gid, ord)
         join modifier_groups g on g.id = x.gid and g.store_id = $2`,
      [id, store.id, input.modifier_group_ids],
    );
    return done(null);
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.includes("recipes_product_id_ingredient_id_key")) return { ok: false, error: "มีวัตถุดิบซ้ำในสูตร" };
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
