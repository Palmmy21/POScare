"use server";
import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { one, query, rpc } from "@/lib/db";
import { hashPassword, requireStore } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/utils";

export interface StaffMember { user_id: string; email: string; phone: string | null; full_name: string | null; role: "owner" | "manager" | "cashier" }

async function owner() {
  const ctx = await requireStore();
  if (ctx.role !== "owner") throw new Error("OWNER_ONLY");
  return ctx;
}

export async function listStaff(): Promise<StaffMember[]> {
  const { store } = await requireStore();
  return query<StaffMember>(
    `select u.id user_id, u.email, u.phone, u.full_name, m.role
       from store_members m join users u on u.id = m.user_id
      where m.store_id = $1 order by (m.role = 'owner') desc, m.created_at`,
    [store.id],
  );
}

/**
 * Owner adds a manager or cashier. A new person gets an account with a one-time password shown to the owner once;
 * someone who already has a CareVix account (same email) is just given access to this store.
 */
export async function addStaff(input: { email: string; name: string; phone?: string; role: "manager" | "cashier" }): Promise<
  { ok: true; tempPassword: string | null } | { ok: false; error: string }
> {
  try {
    const { store, userId } = await owner();
    const email = input.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: "อีเมลไม่ถูกต้อง" };
    if (!["manager", "cashier"].includes(input.role)) return { ok: false, error: "ตำแหน่งไม่ถูกต้อง" };
    const phone = (input.phone ?? "").replace(/\D/g, "");
    if (phone && !/^0[0-9]{8,9}$/.test(phone)) return { ok: false, error: "เบอร์โทรไม่ถูกต้อง" };

    let user = await one<{ id: string }>("select id from users where email = $1", [email]);
    let tempPassword: string | null = null;
    if (!user) {
      if (phone && (await one("select 1 from users where phone = $1", [phone]))) return { ok: false, error: "เบอร์นี้มีบัญชีอยู่แล้ว ใช้อีเมลของบัญชีนั้นแทน" };
      tempPassword = crypto.randomBytes(9).toString("base64url");
      user = await one<{ id: string }>(
        "insert into users (email, password_hash, phone, full_name) values ($1, $2, nullif($3, ''), nullif(trim($4), '')) returning id",
        [email, hashPassword(tempPassword), phone, input.name.slice(0, 80)],
      );
    }
    await rpc("add_store_member", { p_owner: userId, p_store_id: store.id, p_user_id: user!.id, p_role: input.role });
    revalidatePath("/settings");
    return { ok: true, tempPassword };
  } catch (e) {
    return { ok: false, error: rpcErrorMessage(e as Error) };
  }
}

export async function removeStaff(memberId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const { store, userId } = await owner();
    await rpc("remove_store_member", { p_owner: userId, p_store_id: store.id, p_user_id: memberId });
    revalidatePath("/settings");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: rpcErrorMessage(e as Error) };
  }
}
