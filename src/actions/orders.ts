"use server";
import { one, query, rpc } from "@/lib/db";
import { receiverMatches, verifyBankSlip } from "@/lib/slip-verify";
import { headers } from "next/headers";
import { requireStore } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/utils";
import type { KitchenRecipeItem, Order, OrderStatus, PaymentMethod, PublicOrder } from "@/lib/types";

type Result<T = unknown> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: rpcErrorMessage(e as Error) });

export interface ItemInput {
  product_id: string;
  size_id?: string | null;
  quantity: number;
  modifier_ids: string[];
  note?: string;
}

/* ------------------------------ customer (public) ------------------------------ */

export async function placeCustomerOrder(input: {
  slug: string;
  items: ItemInput[];
  payment_method: PaymentMethod | null;
  pay_later?: boolean;
  table_label?: string;
  note?: string;
  customer?: { name?: string; phone?: string } | null;
}): Promise<Result<{ id: string; order_number: string; total_amount: number }>> {
  try {
    // throttle per network address / phone / store, and release stock held by unpaid orders older than 60 minutes
    const h = await headers();
    const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
    await rpc("check_public_order", { p_store_slug: input.slug, p_ip: ip, p_phone: input.customer?.phone ?? null });
    const data = await rpc<{ id: string; order_number: string; total_amount: number }>("create_order", {
      p_store_slug: input.slug,
      p_items: input.items,
      p_payment_method: input.payment_method,
      p_pay_later: !!input.pay_later,
      p_table_label: input.table_label ?? null,
      p_customer_note: input.note ?? null,
      p_customer: input.customer?.phone ? input.customer : null,
    });
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Customer uploads a PromptPay slip for their own order (the order id is their secret).
 * The QR is read in the browser; the bank's record comes from SlipOK / EasySlip. The order is marked paid only when
 * the bank confirms the transfer, the amount equals the bill, the money went to this store's PromptPay, and the
 * transfer has not paid anything before. Anything else → the customer shows the slip to staff as before.
 */
export async function submitOrderSlip(orderId: string, qrPayload: string): Promise<Result<{ status: string }>> {
  if (!/^[0-9a-f-]{36}$/i.test(orderId) || typeof qrPayload !== "string" || qrPayload.length < 10 || qrPayload.length > 600) {
    return { ok: false, error: "อ่าน QR บนสลิปไม่ได้ ลองรูปที่ชัดขึ้น" };
  }
  const order = await one<{ total_amount: number; paid: boolean; status: string; promptpay_id: string | null }>(
    `select o.total_amount::float8, o.paid_at is not null paid, o.status, s.promptpay_id
       from orders o join stores s on s.id = o.store_id where o.id = $1`,
    [orderId],
  );
  if (!order) return { ok: false, error: "ไม่พบออเดอร์" };
  if (order.paid || order.status === "CANCELLED") return { ok: false, error: "ออเดอร์นี้ชำระแล้วหรือถูกยกเลิก" };
  if (!order.promptpay_id) return { ok: false, error: "ร้านยังไม่ได้ตั้ง PromptPay" };

  const res = await verifyBankSlip(qrPayload.trim());
  if (res.status === "unavailable") {
    return { ok: false, error: res.reason === "not_configured" ? "ร้านยังไม่เปิดตรวจสลิปอัตโนมัติ กรุณาแสดงสลิปกับพนักงาน" : "ระบบตรวจสลิปไม่ตอบตอนนี้ กรุณาแสดงสลิปกับพนักงาน" };
  }
  if (res.status === "pending") return { ok: false, error: "ธนาคารยังไม่ยืนยันรายการนี้ ลองส่งอีกครั้งในอีกสักครู่" };
  if (res.status === "not_found") return { ok: false, error: "ธนาคารไม่พบรายการโอนนี้ สลิปอาจไม่ถูกต้อง" };

  const d = res.details;
  if (receiverMatches(d.receiver_account, order.promptpay_id) !== true) {
    return { ok: false, error: "บัญชีผู้รับในสลิปไม่ตรงกับ PromptPay ของร้าน กรุณาแสดงสลิปกับพนักงาน" };
  }
  try {
    const data = await rpc<{ status: string }>("pay_order_by_slip", {
      p_order_id: orderId,
      p_provider: res.provider,
      p_trans_ref: d.reference,
      p_amount: d.amount,
      p_sender_name: d.sender_name,
      p_receiver_account: d.receiver_account,
      p_trans_at: d.datetime_iso,
    });
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

export async function getPublicOrder(id: string): Promise<PublicOrder | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return rpc<PublicOrder | null>("get_order_public", { p_order_id: id });
}

/* ------------------------------ staff ------------------------------ */

export async function posCreateOrder(input: {
  items: ItemInput[];
  payment_method: PaymentMethod | null;
  cash_received?: number | null;
  pay_later?: boolean;
  table_id?: string | null;
  table_label?: string;
  note?: string;
  customer?: { id?: string; name?: string; phone?: string } | null;
}): Promise<Result<{ id: string; order_number: string; total_amount: number; change_amount: number | null }>> {
  const { store, userId } = await requireStore();
  try {
    const data = await rpc<{ id: string; order_number: string; total_amount: number; change_amount: number | null }>("create_order", {
      p_store_slug: store.slug,
      p_items: input.items,
      p_user_id: userId,
      p_source: "POS",
      p_payment_method: input.pay_later ? null : input.payment_method,
      p_paid: !input.pay_later,
      p_pay_later: !!input.pay_later,
      p_cash_received: input.pay_later ? null : input.cash_received ?? null,
      p_table_id: input.table_id ?? null,
      p_table_label: input.table_id ? null : input.table_label ?? null,
      p_customer_note: input.note ?? null,
      p_customer: input.customer?.id || input.customer?.phone ? input.customer : null,
    });
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

export async function confirmPayment(orderId: string, method: PaymentMethod, cashReceived?: number | null): Promise<Result<{ change_amount: number | null }>> {
  const { userId } = await requireStore();
  try {
    const data = await rpc<{ change_amount: number | null }>("confirm_payment", {
      p_user_id: userId,
      p_order_id: orderId,
      p_method: method,
      p_cash_received: cashReceived ?? null,
    });
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

export async function setOrderStatus(orderId: string, status: OrderStatus): Promise<Result> {
  const { userId } = await requireStore();
  try {
    await rpc("set_order_status", { p_user_id: userId, p_order_id: orderId, p_status: status });
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function voidOrder(orderId: string, reason: string): Promise<Result<{ stock_restored: boolean }>> {
  const { userId } = await requireStore();
  try {
    const data = await rpc<{ stock_restored: boolean }>("void_order", { p_user_id: userId, p_order_id: orderId, p_reason: reason });
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

const ORDER_COLS = `o.id, o.store_id, o.order_number, o.business_date::text, o.source, o.payment_method, o.status,
  o.total_amount::float8, o.total_cost::float8, o.cash_received::float8, o.change_amount::float8, o.table_label,
  o.customer_note, o.void_reason, o.stock_restored, o.paid_at, o.created_at, o.table_id, o.seen_at,
  (select nullif(c.name, '') from customers c where c.id = o.customer_id) as customer_name,
  coalesce((select json_agg(json_build_object('id', i.id, 'product_name', i.product_name, 'quantity', i.quantity,
            'unit_price', i.unit_price::float8, 'modifiers', i.modifiers, 'note', i.note) order by i.id)
            from order_items i where i.order_id = o.id), '[]') as order_items`;

/** Unified queue: everything still open + today's finished/cancelled bills. Polled by the queue screen. */
export async function fetchQueue(): Promise<{ active: Order[]; done: Order[] }> {
  const { store } = await requireStore();
  await rpc("expire_stale_orders", { p_store_id: store.id });
  const [active, done] = await Promise.all([
    query<Order>(
      `select ${ORDER_COLS} from orders o
        where o.store_id = $1 and (o.status in ('PENDING','QUEUED','PREPARING','READY')
              or (o.status = 'COMPLETED' and o.paid_at is null))
        order by o.created_at`,
      [store.id],
    ),
    query<Order>(
      `select ${ORDER_COLS} from orders o
        where o.store_id = $1 and o.status in ('COMPLETED','CANCELLED') and (o.paid_at is not null or o.status = 'CANCELLED')
          and o.business_date = (now() at time zone $2)::date
        order by o.updated_at desc limit 30`,
      [store.id, store.timezone],
    ),
  ]);
  return { active, done };
}

/** Kitchen view of an order: each item's ingredients (size recipe or base recipe + modifier recipes) and prep steps. */
export async function fetchOrderRecipe(orderId: string): Promise<KitchenRecipeItem[]> {
  const { store } = await requireStore();
  return query<KitchenRecipeItem>(
    `select oi.id, oi.product_name, oi.size_name, oi.quantity, oi.modifiers, oi.note, p.prep_steps, p.image_url,
            coalesce((
              select json_agg(json_build_object('name', ing.name, 'unit', ing.unit, 'per', r.q::float8, 'source', r.src)
                              order by r.src nulls first, ing.name)
                from (
                  select sr.ingredient_id, sr.quantity_used as q, null::text as src
                    from size_recipes sr where oi.size_id is not null and sr.size_id = oi.size_id
                  union all
                  select rc.ingredient_id, rc.quantity_used, null
                    from recipes rc where oi.size_id is null and rc.product_id = oi.product_id
                  union all
                  select mr.ingredient_id, mr.quantity_used, m->>'name'
                    from jsonb_array_elements(oi.modifiers) m
                    join modifier_recipes mr on mr.modifier_id = (m->>'id')::uuid
                ) r
                join ingredients ing on ing.id = r.ingredient_id
            ), '[]'::json) as ingredients
       from order_items oi
       left join products p on p.id = oi.product_id
      where oi.order_id = $1 and oi.store_id = $2
      order by oi.id`,
    [orderId, store.id],
  );
}
