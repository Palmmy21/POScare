"use server";
import { revalidatePath } from "next/cache";
import { rpc } from "@/lib/db";
import { canManage, requireStore } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/utils";
import type { BoardTable, DiningTable, PaymentMethod } from "@/lib/types";

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: rpcErrorMessage(e as Error) });

export async function fetchBoard(): Promise<BoardTable[]> {
  const { store } = await requireStore();
  return (await rpc<BoardTable[]>("table_board", { p_store_id: store.id })) ?? [];
}

export async function saveFloorPlan(tables: DiningTable[]): Promise<Result<number>> {
  const { store, userId, role } = await requireStore();
  if (!canManage(role)) return { ok: false, error: "เฉพาะผู้จัดการร้าน" };
  try {
    const n = await rpc<number>("save_floor_plan", { p_user_id: userId, p_store_id: store.id, p_tables: tables });
    revalidatePath("/tables");
    revalidatePath("/settings");
    return { ok: true, data: n };
  } catch (e) {
    return fail(e);
  }
}

export async function ackOrders(orderIds?: string[]): Promise<Result<number>> {
  const { store, userId } = await requireStore();
  try {
    return { ok: true, data: await rpc<number>("ack_orders", { p_user_id: userId, p_store_id: store.id, p_order_ids: orderIds?.length ? orderIds : null }) };
  } catch (e) {
    return fail(e);
  }
}

export async function settleOrders(input: {
  orderIds: string[];
  method: PaymentMethod;
  cashReceived?: number | null;
  customer?: { name?: string; phone?: string } | null;
}): Promise<Result<{ total_amount: number; change_amount: number | null }>> {
  const { userId } = await requireStore();
  try {
    const data = await rpc<{ total_amount: number; change_amount: number | null }>("settle_orders", {
      p_user_id: userId,
      p_order_ids: input.orderIds,
      p_method: input.method,
      p_cash_received: input.cashReceived ?? null,
      p_customer: input.customer?.phone ? input.customer : null,
    });
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

export async function clearTable(tableId: string): Promise<Result<number>> {
  const { userId } = await requireStore();
  try {
    return { ok: true, data: await rpc<number>("clear_table", { p_user_id: userId, p_table_id: tableId }) };
  } catch (e) {
    return fail(e);
  }
}

export async function moveTable(from: string, to: string): Promise<Result<number>> {
  const { userId } = await requireStore();
  try {
    return { ok: true, data: await rpc<number>("move_table", { p_user_id: userId, p_from: from, p_to: to }) };
  } catch (e) {
    return fail(e);
  }
}
