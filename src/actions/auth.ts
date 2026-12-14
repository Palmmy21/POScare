"use server";
import crypto from "node:crypto";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { one, query, rpc } from "@/lib/db";
import { createSession, destroySession, getUser, hashPassword, sha256, verifyPassword, STORE_COOKIE } from "@/lib/auth";
import { sendSms, smsMode } from "@/lib/sms";
import { parseTheme } from "@/lib/theme";
import { rpcErrorMessage } from "@/lib/utils";

const PHONE_OK_COOKIE = "poscare_phone_ok";
const OTP_TTL_MIN = 5;
const OTP_MAX_ATTEMPTS = 5;
const VERIFIED_TTL_MIN = 30;

const cleanPhone = (p: string) => {
  let d = p.replace(/\D/g, "");
  if (d.startsWith("66") && d.length === 11) d = "0" + d.slice(2);
  return d;
};
const isThaiMobile = (p: string) => /^0[689][0-9]{8}$/.test(p);
const otpHash = (phone: string, code: string) => sha256(`otp:${phone}:${code}`);

/** Email or phone number + password. */
export async function signIn(identifier: string, password: string): Promise<{ error?: string }> {
  const id = identifier.trim().toLowerCase();
  const byPhone = !id.includes("@");
  // brute-force limit: 8 wrong passwords per account, or 30 per network address, in 15 minutes
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  const key = byPhone ? cleanPhone(id) : id;
  const fails = await one<{ by_id: number; by_ip: number }>(
    `select count(*) filter (where identifier = $1)::int by_id, count(*) filter (where ip = $2)::int by_ip
       from login_attempts where (identifier = $1 or ip = $2) and not ok and created_at > now() - interval '15 minutes'`,
    [key, ip],
  );
  if ((fails?.by_id ?? 0) >= 8 || (fails?.by_ip ?? 0) >= 30) return { error: "ใส่รหัสผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่" };
  const user = await one<{ id: string; password_hash: string }>(
    byPhone ? "select id, password_hash from users where phone = $1" : "select id, password_hash from users where email = $1",
    [byPhone ? cleanPhone(id) : id],
  );
  if (!user || !verifyPassword(password, user.password_hash)) {
    await query("insert into login_attempts (identifier, ip, ok) values ($1, $2, false)", [key, ip]);
    return { error: byPhone ? "เบอร์โทรหรือรหัสผ่านไม่ถูกต้อง" : "อีเมลหรือรหัสผ่านไม่ถูกต้อง" };
  }
  await query("delete from login_attempts where identifier = $1 or created_at < now() - interval '1 day'", [key]);
  await createSession(user.id);
  return {};
}

/* ---------------- phone OTP (4 digits) ---------------- */
export async function sendSignupOtp(rawPhone: string): Promise<{ error?: string; cooldown?: number; testCode?: string }> {
  const phone = cleanPhone(rawPhone);
  if (!isThaiMobile(phone)) return { error: "กรุณากรอกเบอร์มือถือ 10 หลัก (ขึ้นต้น 06 / 08 / 09)" };
  if (smsMode() === "off") return { error: "ระบบส่ง SMS ยังไม่ได้ตั้งค่า จึงยังสมัครสมาชิกไม่ได้ กรุณาติดต่อผู้ดูแลระบบ" };
  if (await one("select 1 from users where phone = $1", [phone])) return { error: "เบอร์นี้มีบัญชีอยู่แล้ว กรุณาเข้าสู่ระบบ" };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  const stats = await one<{ last_s: number | null; phone_hour: number; ip_hour: number }>(
    `select extract(epoch from now() - max(created_at) filter (where phone = $1))::int as last_s,
            count(*) filter (where phone = $1 and created_at > now() - interval '1 hour')::int as phone_hour,
            count(*) filter (where ip = $2 and created_at > now() - interval '1 hour')::int as ip_hour
       from phone_otps where (phone = $1 or ip = $2) and created_at > now() - interval '1 hour'`,
    [phone, ip],
  );
  if (stats?.last_s != null && stats.last_s < 60) return { error: `กรุณารอ ${60 - stats.last_s} วินาทีก่อนขอรหัสใหม่`, cooldown: 60 - stats.last_s };
  if ((stats?.phone_hour ?? 0) >= 5 || (stats?.ip_hour ?? 0) >= 15) return { error: "ขอรหัสบ่อยเกินไป กรุณาลองใหม่ในอีก 1 ชั่วโมง" };

  const code = String(crypto.randomInt(0, 10000)).padStart(4, "0");
  const row = await one<{ id: string }>(
    `insert into phone_otps (phone, code_hash, ip, expires_at) values ($1, $2, $3, now() + make_interval(mins => $4)) returning id`,
    [phone, otpHash(phone, code), ip, OTP_TTL_MIN],
  );
  if (smsMode() === "test") return { cooldown: 60, testCode: code };
  try {
    await sendSms(phone, `รหัสยืนยัน CareVix ของคุณคือ ${code} (ใช้ได้ ${OTP_TTL_MIN} นาที) ห้ามบอกรหัสนี้กับผู้อื่น`);
  } catch (e) {
    console.error("[otp] sms failed", e);
    await query("delete from phone_otps where id = $1", [row!.id]);
    return { error: "ส่ง SMS ไม่สำเร็จ กรุณาลองใหม่" };
  }
  return { cooldown: 60 };
}

export async function verifySignupOtp(rawPhone: string, code: string): Promise<{ error?: string }> {
  const phone = cleanPhone(rawPhone);
  if (!/^[0-9]{4}$/.test(code)) return { error: "กรอกรหัส 4 หลัก" };
  const otp = await one<{ id: string; code_hash: string; attempts: number }>(
    `select id, code_hash, attempts from phone_otps
      where phone = $1 and verified_at is null and expires_at > now()
      order by created_at desc limit 1`,
    [phone],
  );
  if (!otp) return { error: "รหัสหมดอายุแล้ว กรุณากดส่งรหัสใหม่" };
  if (otp.attempts >= OTP_MAX_ATTEMPTS) return { error: "กรอกผิดเกินกำหนด กรุณากดส่งรหัสใหม่" };
  const ok = crypto.timingSafeEqual(Buffer.from(otp.code_hash), Buffer.from(otpHash(phone, code)));
  if (!ok) {
    await query("update phone_otps set attempts = attempts + 1 where id = $1", [otp.id]);
    const left = OTP_MAX_ATTEMPTS - otp.attempts - 1;
    return { error: left > 0 ? `รหัสไม่ถูกต้อง (เหลือ ${left} ครั้ง)` : "กรอกผิดเกินกำหนด กรุณากดส่งรหัสใหม่" };
  }
  const token = crypto.randomBytes(32).toString("base64url");
  await query("update phone_otps set verified_at = now(), verify_token_hash = $2 where id = $1", [otp.id, sha256(token)]);
  (await cookies()).set(PHONE_OK_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: VERIFIED_TTL_MIN * 60,
  });
  return {};
}

export async function signUp(input: { name: string; email: string; password: string }): Promise<{ error?: string }> {
  const jar = await cookies();
  const token = jar.get(PHONE_OK_COOKIE)?.value;
  const otp = token
    ? await one<{ id: string; phone: string }>(
        `select id, phone from phone_otps where verify_token_hash = $1 and consumed_at is null
            and verified_at > now() - make_interval(mins => $2)`,
        [sha256(token), VERIFIED_TTL_MIN],
      )
    : null;
  if (!otp) return { error: "การยืนยันเบอร์โทรหมดอายุ กรุณายืนยันใหม่" };
  if (input.password.length < 8) return { error: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร" };
  const e = input.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return { error: "อีเมลไม่ถูกต้อง" };
  if (await one("select 1 from users where email = $1", [e])) return { error: "อีเมลนี้มีบัญชีอยู่แล้ว" };
  if (await one("select 1 from users where phone = $1", [otp.phone])) return { error: "เบอร์นี้มีบัญชีอยู่แล้ว" };
  try {
    const user = await one<{ id: string }>(
      `insert into users (email, password_hash, phone, phone_verified_at, full_name) values ($1, $2, $3, now(), nullif(trim($4), '')) returning id`,
      [e, hashPassword(input.password), otp.phone, input.name.slice(0, 80)],
    );
    await query("update phone_otps set consumed_at = now() where id = $1", [otp.id]);
    jar.delete(PHONE_OK_COOKIE);
    await createSession(user!.id);
    return {};
  } catch (err) {
    return { error: rpcErrorMessage(err as Error) };
  }
}

export async function signOut() {
  await destroySession();
  redirect("/login");
}

export async function isSlugFree(slug: string) {
  return !(await one("select 1 from stores where slug = $1", [slug.toLowerCase()]));
}

export async function createStore(input: {
  name: string; slug: string; promptpay: string; prefix: string; demo: boolean;
  qr_payment_mode?: string; theme?: unknown; logo_base64?: string | null;
}) {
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
    const mode = ["BEFORE", "AFTER", "BOTH"].includes(input.qr_payment_mode ?? "") ? input.qr_payment_mode : "BOTH";
    let logo: string | null = null;
    if (input.logo_base64) {
      const bytes = Buffer.from(input.logo_base64, "base64");
      const webp = bytes.length <= 150 * 1024 && bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
      if (webp) {
        const img = await one<{ id: string }>("insert into product_images (store_id, data) values ($1, decode($2, 'base64')) returning id", [storeId, input.logo_base64]);
        logo = `/api/images/${img!.id}`;
      }
    }
    await query("update stores set qr_payment_mode = $2, theme = $3::jsonb, logo_url = $4 where id = $1", [storeId, mode, JSON.stringify(parseTheme(input.theme)), logo]);
    if (input.demo) await rpc("seed_demo_data", { p_user_id: user.id, p_store_id: storeId });
    (await cookies()).set(STORE_COOKIE, storeId, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
    return {};
  } catch (e) {
    return { error: rpcErrorMessage(e as Error) };
  }
}
