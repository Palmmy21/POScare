"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import Link from "next/link";
import { Copy, KeyRound, Printer, Database, Armchair } from "lucide-react";
import { generateApiKey, updateStore } from "@/actions/settings";
import { bangkokToday } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, Segmented } from "@/components/ui/card";
import type { QrPaymentMode } from "@/lib/types";
import { Field, Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function SettingsScreen({
  store, baseUrl, isOwner, localDb, tableNames,
}: {
  store: { name: string; slug: string; promptpay_id: string; order_prefix: string; qr_payment_mode: QrPaymentMode; hasApiKey: boolean };
  tableNames: string[];
  baseUrl: string;
  isOwner: boolean;
  localDb: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState(store);
  const [tables, setTables] = useState([...(tableNames.length ? tableNames : ["โต๊ะ 1", "โต๊ะ 2", "โต๊ะ 3", "โต๊ะ 4"]), "กลับบ้าน"].join("\n"));
  const [apiKey, setApiKey] = useState<string | null>(null);
  const menuUrl = `${baseUrl}/s/${store.slug}`;
  const tableList = tables.split("\n").map((t) => t.trim()).filter(Boolean);
  const copy = (s: string) => navigator.clipboard.writeText(s).then(() => toast("คัดลอกแล้ว"));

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
              <Input inputMode="numeric" value={form.promptpay_id} onChange={(e) => setForm({ ...form, promptpay_id: e.target.value })} />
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
            <Link href="/tables" className="flex items-center gap-2 rounded-xl bg-stone-50 p-3 text-sm text-stone-700 ring-1 ring-stone-200">
              <Armchair className="h-4 w-4 text-brand-600" /> ชื่อโต๊ะดึงจากผังโต๊ะ ({tableNames.length} โต๊ะ) — แก้ไขผังได้ที่หน้า “ผังโต๊ะ”
            </Link>
            <Field label="รายชื่อโต๊ะ/จุดวาง QR (บรรทัดละ 1)">
              <Textarea rows={5} value={tables} onChange={(e) => setTables(e.target.value)} />
            </Field>
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> พิมพ์ QR ทุกโต๊ะ
            </Button>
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

        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>ติดตั้งเป็นแอปบน iPad / แท็บเล็ต</CardTitle></CardHeader>
          <CardContent className="text-sm text-stone-600">
            iPad (Safari): กดปุ่มแชร์ → <b>เพิ่มไปยังหน้าจอโฮม</b> · Android (Chrome): เมนู ⋮ → <b>ติดตั้งแอป</b> — เปิดเต็มจอเหมือนแอปจริง ไม่ต้องผ่าน App Store
          </CardContent>
        </Card>
      </div>

      {/* printable table QR sheet */}
      <div className="hidden print:block">
        <div className="grid grid-cols-2 gap-6">
          {tableList.map((t) => (
            <div key={t} className="flex break-inside-avoid flex-col items-center rounded-2xl border-2 border-stone-300 p-6">
              <div className="text-xl font-bold">{store.name}</div>
              <div className="mb-3 text-sm">สแกนเพื่อสั่งอาหาร</div>
              <QRCodeSVG value={`${menuUrl}?t=${encodeURIComponent(t)}`} size={200} level="M" />
              <div className="mt-3 text-2xl font-black">{t}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
