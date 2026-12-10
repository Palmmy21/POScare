"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, CircleCheck, Loader2, MessageSquareText, PartyPopper, Smartphone, Store, Wallet, Palette, UserRound, Rocket, ShieldCheck } from "lucide-react";
import { createStore, isSlugFree, sendSignupOtp, signUp, verifySignupOtp } from "@/actions/auth";
import { compressToWebp } from "@/lib/image";
import { cn } from "@/lib/utils";
import { parseTheme, type StoreTheme } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { OtpInput, PasswordInput, StrengthBar } from "@/components/ui/password-input";
import { Switch } from "@/components/ui/card";
import { PhonePreview, ThemePicker } from "@/components/branding/theme-picker";

type StepId = "phone" | "otp" | "account" | "store" | "payment" | "look" | "finish";
const STEPS: { id: StepId; label: string; icon: typeof Smartphone }[] = [
  { id: "phone", label: "เบอร์โทร", icon: Smartphone },
  { id: "otp", label: "ยืนยัน OTP", icon: ShieldCheck },
  { id: "account", label: "บัญชี", icon: UserRound },
  { id: "store", label: "ร้าน", icon: Store },
  { id: "payment", label: "รับเงิน", icon: Wallet },
  { id: "look", label: "หน้าตาร้าน", icon: Palette },
  { id: "finish", label: "เริ่มใช้งาน", icon: Rocket },
];

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
const randomSlug = () => "shop-" + Math.random().toString(36).slice(2, 7);
const fmtPhone = (d: string) => d.replace(/^(\d{3})(\d{0,3})(\d{0,4}).*/, (_, a, b, c) => [a, b, c].filter(Boolean).join("-"));

export default function OnboardingWizard({ start, resumeAtStore = false }: { start: "phone" | "store"; resumeAtStore?: boolean }) {
  const router = useRouter();
  const steps = start === "phone" ? STEPS : STEPS.slice(3);
  // signed in already (e.g. came back after creating the account) → continue at the store step
  const [step, setStep] = useState<StepId>(resumeAtStore ? "store" : start);
  const idx = steps.findIndex((s) => s.id === step);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // account
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [testCode, setTestCode] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // store
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugState, setSlugState] = useState<"idle" | "checking" | "free" | "taken">("idle");
  const [prefix, setPrefix] = useState("CC");
  const [prefixTouched, setPrefixTouched] = useState(false);
  const [promptpay, setPromptpay] = useState("");
  const [payMode, setPayMode] = useState<"BEFORE" | "AFTER" | "BOTH">("BOTH");
  const [theme, setTheme] = useState<StoreTheme>(parseTheme({}));
  const [logo, setLogo] = useState<{ b64: string; url: string } | null>(null);
  const [demo, setDemo] = useState(true);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // suggest a link + order prefix from the store name
  useEffect(() => {
    if (!slugTouched) setSlug(name ? slugify(name) || "" : "");
    if (!prefixTouched) {
      const initials = name.replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean).map((w) => w[0]).join("").toUpperCase().slice(0, 3);
      setPrefix(initials || "CC");
    }
  }, [name, slugTouched, prefixTouched]);

  const slugReq = useRef(0);
  useEffect(() => {
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(slug)) { setSlugState("idle"); return; }
    const n = ++slugReq.current;
    setSlugState("checking");
    const t = setTimeout(async () => {
      const free = await isSlugFree(slug);
      if (n === slugReq.current) setSlugState(free ? "free" : "taken");
    }, 350);
    return () => clearTimeout(t);
  }, [slug]);

  const go = (id: StepId) => { setError(null); setStep(id); window.scrollTo({ top: 0 }); };
  const back = () => idx > 0 && go(steps[idx - 1].id);

  async function requestOtp() {
    setBusy(true); setError(null);
    const r = await sendSignupOtp(phone);
    setBusy(false);
    if (r.cooldown) setCooldown(r.cooldown);
    if (r.error) return setError(r.error);
    setTestCode(r.testCode ?? null);
    setCode("");
    go("otp");
  }
  async function confirmOtp(c = code) {
    if (c.length !== 4 || busy) return;
    setBusy(true); setError(null);
    const r = await verifySignupOtp(phone, c);
    setBusy(false);
    if (r.error) { setError(r.error); setCode(""); return; }
    go("account");
  }
  async function createAccount() {
    setBusy(true); setError(null);
    const r = await signUp({ name: fullName, email, password });
    setBusy(false);
    if (r.error) return setError(r.error);
    go("store");
  }
  async function finish() {
    setBusy(true); setError(null);
    const r = await createStore({ name, slug, promptpay, prefix: prefix || "CC", demo, qr_payment_mode: payMode, theme, logo_base64: logo?.b64 ?? null });
    if (r.error) { setBusy(false); return setError(r.error); }
    router.replace("/pos");
    router.refresh();
  }
  async function pickLogo(f: File) {
    try {
      const blob = await compressToWebp(f, 120 * 1024, 512);
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      setLogo({ b64: btoa(bin), url: URL.createObjectURL(blob) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "อัปโหลดรูปไม่สำเร็จ");
    }
  }

  const phoneDigits = phone.replace(/\D/g, "");
  const canNext: Record<StepId, boolean> = {
    phone: /^0[689]\d{8}$/.test(phoneDigits),
    otp: code.length === 4,
    account: !!fullName.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && password.length >= 8,
    store: !!name.trim() && slugState === "free" && /^[A-Z0-9]{1,5}$/.test(prefix),
    payment: true,
    look: true,
    finish: true,
  };
  const onNext = () => {
    if (!canNext[step] || busy) return;
    if (step === "phone") return requestOtp();
    if (step === "otp") return confirmOtp();
    if (step === "account") return createAccount();
    if (step === "finish") return finish();
    go(steps[idx + 1].id);
  };
  const nextLabel: Record<StepId, string> = {
    phone: "ส่งรหัส OTP",
    otp: "ยืนยันรหัส",
    account: "สร้างบัญชี",
    store: "ถัดไป",
    payment: "ถัดไป",
    look: "ถัดไป",
    finish: demo ? "สร้างร้านพร้อมข้อมูลตัวอย่าง" : "สร้างร้าน",
  };
  // after the account exists there is no going back to phone / OTP
  const canBack = idx > 0 && !(start === "phone" && step === "store") && step !== "account";

  return (
    <div className="mx-auto w-full max-w-xl">
      {/* progress */}
      <div className="mb-5 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="POS Care" width={40} height={40} className="h-10 w-10 object-contain" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-stone-500">ขั้นที่ {idx + 1} จาก {steps.length}</div>
          <div className="font-semibold">{steps[idx].label}</div>
        </div>
        {start === "phone" && step === "phone" && (
          <Link href="/login" className="text-sm font-medium text-brand-700 hover:underline">มีบัญชีแล้ว</Link>
        )}
      </div>
      <ol className="mb-6 flex gap-1.5" aria-label="ขั้นตอน">
        {steps.map((s, i) => (
          <li key={s.id} className={cn("h-1.5 flex-1 rounded-full transition-colors", i < idx ? "bg-brand-600" : i === idx ? "bg-brand-400" : "bg-stone-200")} aria-current={i === idx ? "step" : undefined}>
            <span className="sr-only">{s.label}</span>
          </li>
        ))}
      </ol>

      <form
        className="rounded-3xl bg-white p-5 shadow-lift ring-1 ring-stone-200/70 sm:p-7"
        onSubmit={(e) => { e.preventDefault(); onNext(); }}
      >
        {step === "phone" && (
          <StepHead icon={Smartphone} title="เริ่มจากเบอร์มือถือของคุณ" sub="เราจะส่งรหัส OTP 4 หลักทาง SMS เพื่อยืนยันว่าเป็นเจ้าของเบอร์จริง และใช้เข้าสู่ระบบได้" />
        )}
        {step === "phone" && (
          <Field label="เบอร์มือถือ">
            <Input autoFocus inputMode="tel" autoComplete="tel-national" value={fmtPhone(phoneDigits)} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="081-234-5678" className="h-13 text-lg tracking-wide" />
          </Field>
        )}

        {step === "otp" && (
          <>
            <StepHead icon={MessageSquareText} title="กรอกรหัส 4 หลัก" sub={`ส่งไปที่ ${fmtPhone(phoneDigits)} แล้ว รหัสใช้ได้ 5 นาที`} />
            {testCode && (
              <div className="mb-4 rounded-2xl bg-sky-50 p-3 text-center text-sm text-sky-900">
                โหมดทดสอบ (ยังไม่ได้ต่อผู้ให้บริการ SMS) — รหัสของคุณคือ <b className="text-lg tracking-[0.3em]">{testCode}</b>
              </div>
            )}
            <OtpInput value={code} onChange={setCode} onComplete={(c) => confirmOtp(c)} disabled={busy} error={!!error} />
            <div className="mt-4 flex items-center justify-center gap-3 text-sm">
              <button type="button" className="text-stone-500 hover:underline" onClick={() => go("phone")}>เปลี่ยนเบอร์</button>
              <span className="text-stone-300">·</span>
              <button type="button" disabled={cooldown > 0 || busy} className="font-medium text-brand-700 hover:underline disabled:text-stone-400 disabled:no-underline" onClick={requestOtp}>
                {cooldown > 0 ? `ส่งรหัสใหม่ใน ${cooldown} วิ` : "ส่งรหัสใหม่"}
              </button>
            </div>
          </>
        )}

        {step === "account" && (
          <>
            <StepHead icon={UserRound} title="สร้างบัญชีเจ้าของร้าน" sub={<span className="inline-flex items-center gap-1"><CircleCheck className="h-4 w-4 text-emerald-600" /> ยืนยันเบอร์ {fmtPhone(phoneDigits)} แล้ว</span>} />
            <div className="space-y-4">
              <Field label="ชื่อของคุณ"><Input autoFocus autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="เช่น สมชาย ใจดี" /></Field>
              <Field label="อีเมล" hint="ใช้เข้าสู่ระบบได้ทั้งอีเมลหรือเบอร์โทร"><Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com" /></Field>
              <Field label="ตั้งรหัสผ่าน">
                <PasswordInput autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="อย่างน้อย 8 ตัวอักษร" />
                <StrengthBar password={password} />
              </Field>
            </div>
          </>
        )}

        {step === "store" && (
          <>
            <StepHead icon={Store} title="ร้านของคุณชื่ออะไร" sub="แก้ไขได้ภายหลังที่หน้า ตั้งค่า" />
            <div className="space-y-4">
              <Field label="ชื่อร้าน"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น Chicken Care Café" /></Field>
              <Field label="ลิงก์ร้านสำหรับลูกค้าสั่งผ่าน QR" hint="ภาษาอังกฤษตัวเล็ก ตัวเลข และ - เท่านั้น">
                <div className="flex items-center rounded-xl border border-stone-200 bg-white shadow-soft focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/15">
                  <span className="pl-3 text-sm text-stone-400">/s/</span>
                  <input
                    className="h-11 min-w-0 flex-1 bg-transparent px-1 text-[15px] outline-none"
                    value={slug}
                    onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 41)); }}
                    placeholder="my-shop"
                  />
                  <span className="pr-3 text-xs">
                    {slugState === "checking" && <Loader2 className="h-4 w-4 animate-spin text-stone-400" />}
                    {slugState === "free" && <span className="inline-flex items-center gap-1 text-emerald-700"><Check className="h-4 w-4" />ว่าง</span>}
                    {slugState === "taken" && <span className="text-red-600">มีคนใช้แล้ว</span>}
                  </span>
                </div>
                {!slug && name && (
                  <button type="button" className="mt-1 text-xs font-medium text-brand-700 hover:underline" onClick={() => { setSlugTouched(true); setSlug(randomSlug()); }}>สุ่มลิงก์ให้</button>
                )}
              </Field>
              <Field label="ตัวย่อเลขออเดอร์" hint={`เลขออเดอร์จะเป็น #${prefix || "CC"}-001 และเริ่มนับใหม่ทุกวัน`}>
                <Input maxLength={5} value={prefix} onChange={(e) => { setPrefixTouched(true); setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")); }} className="w-32 font-semibold tracking-wider" />
              </Field>
            </div>
          </>
        )}

        {step === "payment" && (
          <>
            <StepHead icon={Wallet} title="รับเงินอย่างไร" sub="ไม่บังคับ ข้ามได้แล้วค่อยตั้งทีหลัง" />
            <div className="space-y-5">
              <Field label="PromptPay (เบอร์โทร / เลขบัตรประชาชน / เลขผู้เสียภาษี)" hint="ใช้สร้าง QR รับเงินที่ล็อกยอดตามบิล ไม่มีค่าธรรมเนียม">
                <Input inputMode="numeric" value={promptpay} onChange={(e) => setPromptpay(e.target.value.replace(/[^\d-]/g, ""))} placeholder={phoneDigits || "0812345678"} />
                {!promptpay && phoneDigits && (
                  <button type="button" className="mt-1 text-xs font-medium text-brand-700 hover:underline" onClick={() => setPromptpay(phoneDigits)}>ใช้เบอร์ {fmtPhone(phoneDigits)}</button>
                )}
              </Field>
              <div>
                <div className="mb-2 text-sm font-medium text-stone-700">ลูกค้าสั่งผ่าน QR จ่ายเงินตอนไหน</div>
                <div className="grid gap-2">
                  {([
                    ["BEFORE", "จ่ายก่อน", "เหมาะกับร้านเล็ก / take-away ครัวเริ่มทำหลังจ่ายแล้ว"],
                    ["AFTER", "จ่ายทีหลัง", "เหมาะกับร้านนั่งทาน ส่งครัวทันที เก็บเงินที่โต๊ะ"],
                    ["BOTH", "ให้ลูกค้าเลือก", "ยืดหยุ่นที่สุด"],
                  ] as const).map(([v, t, d]) => (
                    <button key={v} type="button" onClick={() => setPayMode(v)} className={cn("flex items-start gap-3 rounded-2xl border-2 p-3 text-left transition", payMode === v ? "border-brand-600 bg-brand-50/60" : "border-stone-200 hover:border-stone-300")}>
                      <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", payMode === v ? "border-brand-600" : "border-stone-300")}>
                        {payMode === v && <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />}
                      </span>
                      <span><span className="block font-semibold">{t}</span><span className="text-sm text-stone-500">{d}</span></span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {step === "look" && (
          <>
            <StepHead icon={Palette} title="แต่งหน้าร้านสำหรับลูกค้า" sub="สีและโลโก้จะใช้กับหน้าสั่งอาหารและ QR ที่โต๊ะ" />
            <div className="grid gap-6 md:grid-cols-[1fr_240px]">
              <ThemePicker theme={theme} onChange={setTheme} logoSrc={logo?.url ?? null} onLogoFile={pickLogo} onLogoRemove={() => setLogo(null)} />
              <div className="hidden md:block"><PhonePreview theme={theme} name={name} logoSrc={logo?.url ?? null} /></div>
            </div>
          </>
        )}

        {step === "finish" && (
          <>
            <StepHead icon={PartyPopper} title="พร้อมเปิดร้านแล้ว" sub="ตรวจสอบอีกครั้ง กดสร้างร้านแล้วเริ่มขายได้ทันที" />
            <dl className="mb-5 divide-y divide-stone-100 rounded-2xl bg-stone-50 px-4 text-sm">
              {[
                ["ร้าน", name],
                ["ลิงก์ลูกค้า", `/s/${slug}`],
                ["เลขออเดอร์", `#${prefix || "CC"}-001`],
                ["PromptPay", promptpay || "ยังไม่ตั้ง"],
                ["การจ่ายเงิน (QR)", { BEFORE: "จ่ายก่อน", AFTER: "จ่ายทีหลัง", BOTH: "ให้ลูกค้าเลือก" }[payMode]],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-2.5"><dt className="text-stone-500">{k}</dt><dd className="truncate font-medium">{v}</dd></div>
              ))}
              <div className="flex items-center justify-between gap-3 py-2.5">
                <dt className="text-stone-500">ธีม</dt>
                <dd className="flex items-center gap-2 font-medium"><span className="h-4 w-4 rounded-full" style={{ background: theme.primary }} />{logo ? "มีโลโก้" : "ไม่มีโลโก้"}</dd>
              </div>
            </dl>
            <Switch checked={demo} onChange={setDemo} label={<span>ใส่เมนู วัตถุดิบ และยอดขายตัวอย่าง (ร้านไก่ทอด) <span className="block text-xs text-stone-500">เหมาะสำหรับลองระบบก่อน ลบ/แก้ได้ภายหลัง</span></span>} />
          </>
        )}

        {error && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}

        <div className="mt-6 flex gap-2">
          {canBack && (
            <Button type="button" variant="outline" size="lg" onClick={back} disabled={busy} aria-label="ย้อนกลับ">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          <Button type="submit" size="lg" className="flex-1" disabled={!canNext[step] || busy}>
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
            {busy && step === "finish" ? "กำลังสร้างร้าน…" : nextLabel[step]}
            {!busy && step !== "finish" && <ArrowRight className="h-5 w-5" />}
          </Button>
        </div>
        {(step === "payment" || step === "look") && (
          <button type="button" className="mt-3 w-full text-center text-sm text-stone-500 hover:underline" onClick={() => go(steps[idx + 1].id)}>ข้ามขั้นนี้</button>
        )}
      </form>

      {step === "look" && <div className="mt-6 md:hidden"><PhonePreview theme={theme} name={name} logoSrc={logo?.url ?? null} /></div>}
    </div>
  );
}

function StepHead({ icon: Icon, title, sub }: { icon: typeof Smartphone; title: string; sub: React.ReactNode }) {
  return (
    <div className="mb-5">
      <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><Icon className="h-6 w-6" /></span>
      <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
      <p className="mt-1 text-sm text-stone-500">{sub}</p>
    </div>
  );
}
