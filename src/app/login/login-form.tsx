"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn, signUp } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";

export default function LoginForm({ demo }: { demo: { email: string; password: string } | null }) {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/pos";
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = mode === "signin" ? await signIn(email, password) : await signUp(email, password);
    if (res.error) {
      setMsg({ text: res.error, error: true });
      setBusy(false);
      return;
    }
    router.replace(mode === "signin" ? next : "/onboarding");
    router.refresh();
  }

  return (
    <Card className="w-full max-w-sm p-8">
      <div className="mb-6 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="POS Care" width={56} height={56} className="mx-auto mb-3 h-14 w-14 rounded-2xl bg-white shadow-soft ring-1 ring-stone-200/80" />
        <h1 className="text-2xl font-bold">POS Care</h1>
        <p className="text-sm text-stone-500">{mode === "signin" ? "เข้าสู่ระบบสำหรับพนักงาน/เจ้าของร้าน" : "สร้างบัญชีเจ้าของร้าน"}</p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="อีเมล">
          <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="รหัสผ่าน">
          <Input type="password" required minLength={mode === "signup" ? 8 : 1} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {msg && <p className={msg.error ? "text-sm text-red-600" : "text-sm text-emerald-700"}>{msg.text}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "กำลังดำเนินการ…" : mode === "signin" ? "เข้าสู่ระบบ" : "สมัครใช้งาน"}
        </Button>
      </form>
      {demo && mode === "signin" && (
        <button
          type="button"
          className="mt-3 w-full rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900"
          onClick={() => {
            setEmail(demo.email);
            setPassword(demo.password);
          }}
        >
          โหมดทดลองในเครื่อง: ใช้บัญชีตัวอย่าง <b>{demo.email}</b>
        </button>
      )}
      <button
        className="mt-4 w-full text-center text-sm text-brand-700 hover:underline"
        onClick={() => {
          setMode(mode === "signin" ? "signup" : "signin");
          setMsg(null);
        }}
      >
        {mode === "signin" ? "ยังไม่มีบัญชี? สมัครเปิดร้านใหม่" : "มีบัญชีแล้ว? เข้าสู่ระบบ"}
      </button>
    </Card>
  );
}
