"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Copy, KeyRound, Database, Armchair, Palette, Share2, ShieldCheck } from "lucide-react";
import { onlineOrderUrl } from "@/lib/link-order";
import type { StaffMember } from "@/actions/staff";
import { StaffCard } from "./staff-card";
import { generateApiKey, updateStore } from "@/actions/settings";
import { bangkokToday } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, Segmented } from "@/components/ui/card";
import type { QrPaymentMode } from "@/lib/types";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function SettingsScreen({
  store, baseUrl, isOwner, localDb, tableNames, slipAuto, staff,
}: {
  store: { name: string; slug: string; promptpay_id: string; order_prefix: string; qr_payment_mode: QrPaymentMode; hasApiKey: boolean };
  tableNames: string[];
  baseUrl: string;
  isOwner: boolean;
  localDb: boolean;
  slipAuto: boolean;
  staff: StaffMember[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState(store);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const menuUrl = `${baseUrl}/s/${store.slug}`;
  const copy = (s: string) => navigator.clipboard.writeText(s).then(() => toast("คัดลอกแล้ว"));
  const onlineUrl = onlineOrderUrl(menuUrl);
  const shareText = `สั่งอาหารร้าน ${store.name} ออนไลน์ รับที่ร้านหรือให้ส่ง: ${onlineUrl}`;
  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: store.name, text: `สั่งอาหารร้าน ${store.name} ออนไลน์`, url: onlineUrl });
        return;
      } catch {
        /* closed by the user, or not allowed: fall through to copy */
      }
    }
    copy(shareText);
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <h1 className="no-print text-2xl font-bold">ตั้งค่าร้าน</h1>

      {localDb && (
        <div className="no-print flex items-start gap-3 rounded-2xl bg-sky-50 p-4 text-sm text-sky-900">
          <Database className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            กำลังใช้ <b>ฐานข้อมูลทดลองในเครื่อง (PGlite)</b> — ใส่ <code className="rounded bg-white px-1">DATABASE_URL</code> ของ Neon ใน <code className="rounded bg-white px-1">.env.local</code> แล้วรัน{" "}
            <code className="rounded bg-white px-1">npm run db:migrate</code> เพื่อใช้งานจริง
          </div>
        </div>
      )}

      <div className="no-print grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>ข้อมูลร้าน</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <Field label="ชื่อร้าน"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="PromptPay ID" hint="เบอร์มือถือ / เลขบัตรประชาชน / เลขผู้เสียภาษี — ใช้สร้าง QR ล็อกยอดตามบิล">
              <Input inputMode="numeric" value={form.promptpay_id} disabled={!isOwner} onChange={(e) => setForm({ ...form, promptpay_id: e.target.value })} />
            </Field>
            <Field label="ลูกค้าสั่งผ่าน QR: การชำระเงิน" hint={form.qr_payment_mode === "BEFORE" ? "ต้องจ่าย/ยืนยันยอดก่อน ครัวถึงจะเริ่มทำ" : form.qr_payment_mode === "AFTER" ? "ส่งเข้าครัวทันที เก็บเงินที่โต๊ะหลังทานเสร็จ" : "ลูกค้าเลือกเองตอนสั่ง"}>
              <Segmented
                className="w-full"
                value={form.qr_payment_mode}
                onChange={(v) => setForm({ ...form, qr_payment_mode: v })}
                options={[["BEFORE", "จ่ายก่อน"], ["AFTER", "จ่ายทีหลัง"], ["BOTH", "ให้ลูกค้าเลือก"]] as const}
              />
            </Field>
            <Field label="ตัวย่อเลขออเดอร์" hint={`ตัวอย่าง #${form.order_prefix || "CC"}-012`}>
              <Input maxLength={5} value={form.order_prefix} onChange={(e) => setForm({ ...form, order_prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} />
            </Field>
            <Button
              onClick={async () => {
                const r = await updateStore(form);
                if (r.error) toast(r.error, "error");
                else { toast("บันทึกแล้ว"); router.refresh(); }
              }}
            >
              บันทึก
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>ลิงก์สั่งอาหารของร้าน</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input readOnly value={menuUrl} />
              <Button variant="outline" size="icon" onClick={() => copy(menuUrl)} aria-label="คัดลอก"><Copy className="h-4 w-4" /></Button>
            </div>
            <a href={menuUrl} target="_blank" className="inline-block text-sm text-brand-700 underline">เปิดหน้าลูกค้า ↗</a>
            <div className="space-y-2 rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200">
              <div className="text-sm font-semibold">ลิงก์สั่งออนไลน์ (รับที่ร้าน / ให้ส่ง)</div>
              <p className="text-[13px] text-stone-600">ส่งลิงก์นี้ทาง LINE, Facebook หรือโพสต์ไว้ ใครมีลิงก์ก็สั่งได้ ไม่ต้องอยู่ที่โต๊ะ ลูกค้าต้องใส่ชื่อและเบอร์โทร</p>
              <div className="flex gap-2">
                <Input readOnly value={onlineUrl} />
                <Button variant="outline" size="icon" onClick={() => copy(onlineUrl)} aria-label="คัดลอกลิงก์สั่งออนไลน์"><Copy className="h-4 w-4" /></Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={share}><Share2 className="h-4 w-4" /> แชร์ลิงก์</Button>
                <a href={`https://line.me/R/share?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-xl bg-[#06C755] px-3 text-sm font-semibold text-white">ส่งทาง LINE</a>
                <a href={onlineUrl} target="_blank" className="inline-flex h-9 items-center text-sm text-brand-700 underline">ลองเปิดดู ↗</a>
              </div>
              <div className="flex items-start gap-2 text-[13px] text-stone-600">
                <ShieldCheck className={slipAuto ? "mt-0.5 h-4 w-4 shrink-0 text-emerald-600" : "mt-0.5 h-4 w-4 shrink-0 text-stone-400"} />
                {slipAuto
                  ? "ตรวจสลิปอัตโนมัติเปิดอยู่: ลูกค้าแนบสลิป PromptPay แล้วระบบเช็กกับธนาคาร ยอดตรงก็ยืนยันการจ่ายให้เอง"
                  : "ตรวจสลิปอัตโนมัติยังไม่เปิด: ตอนนี้พนักงานต้องกดยืนยันการจ่ายเอง (ตั้งค่า SlipOK หรือ EasySlip เพื่อเปิด)"}
              </div>
            </div>
            <Link href="/tables" className="flex items-center gap-2 rounded-xl bg-stone-50 p-3 text-sm text-stone-700 ring-1 ring-stone-200">
              <Armchair className="h-4 w-4 text-brand-600" /> ชื่อโต๊ะดึงจากผังโต๊ะ ({tableNames.length} โต๊ะ) — แก้ไขผังได้ที่หน้า “ผังโต๊ะ”
            </Link>
            <Link href="/branding" className="flex items-center gap-2 rounded-xl bg-brand-50 p-3 text-sm font-medium text-brand-800 ring-1 ring-brand-200/70">
              <Palette className="h-4 w-4" /> ธีมสี โลโก้ และออกแบบ/พิมพ์ป้าย QR ตั้งโต๊ะ →
            </Link>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>เชื่อมต่อระบบบัญชี (REST API)</CardTitle>
              <div className="text-xs text-stone-500">ดึงสรุปยอดขาย / COGS / กำไรขั้นต้นรายวัน ไปยังระบบ Business Finance</div>
            </div>
            {isOwner && (
              <Button variant="outline" onClick={async () => { const r = await generateApiKey(); if (r.key) setApiKey(r.key); else toast(r.error ?? "", "error"); }}>
                <KeyRound className="h-4 w-4" /> {store.hasApiKey ? "สร้างคีย์ใหม่ (คีย์เดิมจะใช้ไม่ได้)" : "สร้าง API Key"}
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {apiKey && (
              <div className="rounded-xl bg-amber-50 p-3">
                <div className="mb-1 font-medium text-amber-900">คัดลอกเก็บไว้ตอนนี้ — ระบบจะไม่แสดงคีย์นี้อีก</div>
                <div className="flex gap-2">
                  <Input readOnly value={apiKey} className="font-mono text-xs" />
                  <Button variant="outline" size="icon" onClick={() => copy(apiKey)} aria-label="คัดลอก"><Copy className="h-4 w-4" /></Button>
                </div>
              </div>
            )}
            <pre className="overflow-x-auto rounded-xl bg-stone-900 p-4 text-xs text-stone-100">
{`curl -H "x-api-key: <API_KEY>" \\
  "${baseUrl}/api/v1/daily-summary?from=${bangkokToday(-6)}&to=${bangkokToday()}"

→ { "store": {...}, "currency": "THB",
    "days": [{ "date": "...", "order_count": 42, "revenue": 4310,
               "cogs": 1520.4, "gross_profit": 2789.6,
               "cash_sales": 1900, "promptpay_sales": 2410 }] }`}
            </pre>
          </CardContent>
        </Card>

        <StaffCard staff={staff} isOwner={isOwner} loginUrl={`${baseUrl}/login`} />

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>ติดตั้งเป็นแอปบน iPad / แท็บเล็ต</CardTitle></CardHeader>
          <CardContent className="text-sm text-stone-600">
            iPad (Safari): กดปุ่มแชร์ → <b>เพิ่มไปยังหน้าจอโฮม</b> · Android (Chrome): เมนู ⋮ → <b>ติดตั้งแอป</b> — เปิดเต็มจอเหมือนแอปจริง ไม่ต้องผ่าน App Store
          </CardContent>
        </Card>
      </div>

    </div>
  );
}
