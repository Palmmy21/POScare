import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { one, query } from "@/lib/db";
import type { MemberRole, Store } from "@/lib/types";

export const SESSION_COOKIE = "poscare_session";
export const STORE_COOKIE = "poscare_store";
const SESSION_DAYS = 30;

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export function hashPassword(password: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string) {
  const [, salt, hash] = stored.split("$");
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(test, Buffer.from(hash, "hex"));
}

export async function createSession(userId: string) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)", [sha256(token), userId, expires]);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await query("delete from sessions where token_hash = $1", [sha256(token)]);
  jar.delete(SESSION_COOKIE);
}

/** Logged-in user for this request (memoised per request). */
export const getUser = cache(async (): Promise<{ id: string; email: string } | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return one<{ id: string; email: string }>(
    `select u.id, u.email from sessions s join users u on u.id = s.user_id
      where s.token_hash = $1 and s.expires_at > now()`,
    [sha256(token)],
  );
});

export type StoreContext = { store: Store; role: MemberRole; userId: string; email: string };

/** Current staff user + the store they work in. Redirects to /login or /onboarding when missing. */
export const requireStore = cache(async (): Promise<StoreContext> => {
  const user = await getUser();
  if (!user) redirect("/login");
  const rows = await query<Store & { role: MemberRole }>(
    `select s.id, s.name, s.slug, s.promptpay_id, s.order_prefix, s.timezone, s.api_key_hash, s.qr_payment_mode, s.theme, s.logo_url, s.qr_design, m.role
       from store_members m join stores s on s.id = m.store_id
      where m.user_id = $1 order by m.created_at`,
    [user.id],
  );
  if (!rows.length) redirect("/onboarding");
  const selected = (await cookies()).get(STORE_COOKIE)?.value;
  const row = rows.find((r) => r.id === selected) ?? rows[0];
  const { role, ...store } = row;
  return { store, role, userId: user.id, email: user.email };
});

export function canManage(role: MemberRole) {
  return role === "owner" || role === "manager";
}

export { sha256 };
