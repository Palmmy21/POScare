"use server";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { one, rpc } from "@/lib/db";
import { createSession, destroySession, getUser, hashPassword, verifyPassword, STORE_COOKIE } from "@/lib/auth";
import { rpcErrorMessage } from "@/lib/utils";

export async function signIn(email: string, password: string): Promise<{ error?: string }> {
  const user = await one<{ id: string; password_hash: string }>("select id, password_hash from users where email = $1", [
    email.trim().toLowerCase(),
  ]);
  if (!user || !verifyPassword(password, user.password_hash)) return { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
  await createSession(user.id);
  return {};
}

export async function signUp(email: string, password: string): Promise<{ error?: string }> {
  if (password.length < 8) return { error: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร" };
  const e = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { error: "อีเมลไม่ถูกต้อง" };
  const exists = await one("select 1 from users where email = $1", [e]);
  if (exists) return { error: "อีเมลนี้มีบัญชีอยู่แล้ว" };
  const user = await one<{ id: string }>("insert into users (email, password_hash) values ($1, $2) returning id", [e, hashPassword(password)]);
  await createSession(user!.id);
  return {};
}

export async function signOut() {
  await destroySession();
  redirect("/login");
}

export async function createStore(input: { name: string; slug: string; promptpay: string; prefix: string; demo: boolean }) {
  const user = await getUser();
  if (!user) return { error: "กรุณาเข้าสู่ระบบ" };
  try {
    const storeId = await rpc<string>("create_store", {
      p_user_id: user.id,
      p_name: input.name,
      p_slug: input.slug,
      p_promptpay_id: input.promptpay,
      p_order_prefix: input.prefix,
    });
    if (input.demo) await rpc("seed_demo_data", { p_user_id: user.id, p_store_id: storeId });
    (await cookies()).set(STORE_COOKIE, storeId, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
    return {};
  } catch (e) {
    return { error: rpcErrorMessage(e as Error) };
  }
}
