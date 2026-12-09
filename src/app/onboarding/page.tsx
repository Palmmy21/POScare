"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createStore } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";

export default function OnboardingPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [promptpay, setPromptpay] = useState("");
  const [prefix, setPrefix] = useState("CC");
  const [demo, setDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await createStore({ name, slug, promptpay, prefix, demo });
    if (res.error) {
      setError(res.error);
      setBusy(false);
      return;
    }
    router.replace("/pos");
    router.refresh();
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-brand-50 to-stone-100 p-4">
      <Card className="w-full max-w-md p-8">
        <h1 className="text-2xl font-bold">เปิดร้านใหม่</h1>
        <p className="mb-6 text-sm text-stone-500">ตั้งค่าครั้งเดียว แก้ไขภายหลังได้ที่หน้า ตั้งค่า</p>
        <form onSubmit={submit} className="space-y-4">
          <Field label="ชื่อร้าน">
            <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น Chicken Care Café" />
          </Field>
          <Field label="ลิงก์ร้าน (สำหรับ QR สั่งอาหาร)" hint={`ลูกค้าจะเข้าที่ /s/${slug || "your-shop"} — ภาษาอังกฤษตัวเล็ก ตัวเลข และ -`}>
            <Input
              required
              pattern="[a-z0-9][a-z0-9\-]{1,40}"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
              placeholder="chicken-care"
            />
          </Field>
          <Field label="PromptPay (เบอร์โทร / เลขบัตรประชาชน / เลขผู้เสียภาษี)" hint="ใช้สร้าง QR รับเงินที่ล็อกยอดตามบิล ไม่มีค่าธรรมเนียม">
            <Input inputMode="numeric" value={promptpay} onChange={(e) => setPromptpay(e.target.value)} placeholder="0812345678" />
          </Field>
          <Field label="ตัวย่อเลขออเดอร์" hint={`เลขออเดอร์จะเป็น #${prefix || "CC"}-001 และเริ่มใหม่ทุกวัน`}>
            <Input required maxLength={5} value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5 accent-brand-600" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
            ใส่เมนูและวัตถุดิบตัวอย่าง (ร้านไก่ทอด) เพื่อทดลองระบบ
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? (demo ? "กำลังสร้างร้านและข้อมูลตัวอย่าง…" : "กำลังสร้างร้าน…") : "สร้างร้าน"}
          </Button>
        </form>
      </Card>
    </main>
  );
}
