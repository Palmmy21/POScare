"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Card } from "@/components/ui/card";

export default function LoginForm({ demo }: { demo: { email: string; password: string } | null }) {
  const router = useRouter();
  const next = useSearchParams().get("next") || "/pos";
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await signIn(id, password);
    if (res.error) {
      setError(res.error);
      setBusy(false);
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <Card className="w-full max-w-sm p-7 sm:p-8">
      <div className="mb-6 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="POS Care" width={64} height={64} className="mx-auto mb-3 h-16 w-16 object-contain drop-shadow-sm" />
        <h1 className="text-2xl font-bold">POS Care</h1>
        <p className="text-sm text-stone-500">เข้าสู่ระบบสำหรับพนักงาน / เจ้าของร้าน</p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="อีเมลหรือเบอร์โทร">
          <Input required autoComplete="username" autoCapitalize="none" value={id} onChange={(e) => setId(e.target.value)} placeholder="you@email.com หรือ 0812345678" />
        </Field>
        <Field label="รหัสผ่าน">
          <PasswordInput required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}
        </Button>
      </form>
      {demo && (
        <button
          type="button"
          className="mt-3 w-full rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900"
          onClick={() => {
            setId(demo.email);
            setPassword(demo.password);
          }}
        >
          โหมดทดลองในเครื่อง: ใช้บัญชีตัวอย่าง <b>{demo.email}</b>
        </button>
      )}
      <div className="mt-6 border-t border-stone-100 pt-5 text-center text-sm text-stone-600">
        ยังไม่มีบัญชี?{" "}
        <Link href="/signup" className="font-semibold text-brand-700 hover:underline">
          สมัครเปิดร้านใหม่ ฟรี
        </Link>
      </div>
    </Card>
  );
}
