"use server";
import { revalidatePath } from "next/cache";
import { one, query } from "@/lib/db";
import { requireStore } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/utils";
import type { CustomerStat, Order } from "@/lib/types";

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

const COLS = `id, name, phone, note, birthday::text, created_at, visits::int, total_spent::float8, avg_ticket::float8,
  last_visit, first_visit, points`;

export async function fetchCustomers(): Promise<CustomerStat[]> {
  const { store } = await requireStore();
  return query<CustomerStat>(`select ${COLS} from customer_stats where store_id = $1 order by last_visit desc nulls last, created_at desc limit 2000`, [store.id]);
}

/** POS lookup while typing a phone number */
export async function findCustomer(phone: string): Promise<CustomerStat | null> {
  const { store } = await requireStore();
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 9) return null;
  return one<CustomerStat>(`select ${COLS} from customer_stats where store_id = $1 and phone = $2`, [store.id, digits]);
}

export async function customerHistory(id: string): Promise<Order[]> {
  const { store } = await requireStore();
  return query<Order>(
    `select o.id, o.order_number, o.status, o.total_amount::float8, o.payment_method, o.table_label, o.created_at, o.paid_at,
            coalesce((select json_agg(json_build_object('id', i.id, 'product_name', i.product_name, 'quantity', i.quantity,
                     'unit_price', i.unit_price::float8, 'modifiers', i.modifiers, 'note', i.note) order by i.id)
                     from order_items i where i.order_id = o.id), '[]') as order_items
       from orders o where o.store_id = $1 and o.customer_id = $2 order by o.created_at desc limit 50`,
    [store.id, id],
  );
}

export async function saveCustomer(input: { id?: string; name: string; phone: string; note?: string; birthday?: string }): Promise<Result<string>> {
  const { store } = await requireStore();
  const phone = input.phone.replace(/\D/g, "") || null;
  if (phone && !/^[0-9]{9,10}$/.test(phone)) return { ok: false, error: "เบอร์โทรไม่ถูกต้อง (9–10 หลัก)" };
  if (!input.name.trim() && !phone) return { ok: false, error: "ใส่ชื่อหรือเบอร์โทรอย่างน้อยหนึ่งอย่าง" };
  try {
    const row = input.id
      ? await one<{ id: string }>(
          `update customers set name = $3, phone = $4, note = nullif(trim($5), ''), birthday = nullif($6, '')::date, updated_at = now()
            where id = $2 and store_id = $1 returning id`,
          [store.id, input.id, input.name.trim(), phone, input.note ?? "", input.birthday ?? ""],
        )
      : await one<{ id: string }>(
          `insert into customers (store_id, name, phone, note, birthday) values ($1, $2, $3, nullif(trim($4), ''), nullif($5, '')::date) returning id`,
          [store.id, input.name.trim(), phone, input.note ?? "", input.birthday ?? ""],
        );
    if (!row) return { ok: false, error: "ไม่พบลูกค้า" };
    revalidatePath("/customers");
    return { ok: true, data: row.id };
  } catch (e) {
    const msg = (e as Error).message;
    if (msg.includes("customers_phone")) return { ok: false, error: "เบอร์นี้มีในระบบแล้ว" };
    return { ok: false, error: rpcErrorMessage(e as Error) };
  }
}

export async function deleteCustomer(id: string): Promise<Result> {
  const { store, role } = await requireStore();
  if (role === "cashier") return { ok: false, error: "เฉพาะผู้จัดการร้าน" };
  await query("delete from customers where id = $1 and store_id = $2", [id, store.id]);
  revalidatePath("/customers");
  return { ok: true, data: null };
}
