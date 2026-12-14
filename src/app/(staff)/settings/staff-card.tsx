"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, UserMinus, UserPlus } from "lucide-react";
import { addStaff, removeStaff, type StaffMember } from "@/actions/staff";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

const ROLE: Record<StaffMember["role"], string> = { owner: "เจ้าของร้าน", manager: "ผู้จัดการ", cashier: "แคชเชียร์" };

export function StaffCard({ staff, isOwner, loginUrl }: { staff: StaffMember[]; isOwner: boolean; loginUrl: string }) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState({ email: "", name: "", phone: "", role: "cashier" as "manager" | "cashier" });
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);

  async function add() {
    setBusy(true);
    const res = await addStaff(form);
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    if (res.tempPassword) setCreated({ email: form.email.trim().toLowerCase(), password: res.tempPassword });
    else toast("เพิ่มสิทธิ์ให้บัญชีนี้แล้ว");
    setForm({ email: "", name: "", phone: "", role: "cashier" });
    router.refresh();
  }

  async function remove(m: StaffMember) {
    if (!confirm(`เอา ${m.full_name || m.email} ออกจากร้าน?`)) return;
    const res = await removeStaff(m.user_id);
    if (!res.ok) return toast(res.error, "error");
    toast("เอาออกแล้ว");
    router.refresh();
  }

  return (
    <Card>
      <CardHeader><CardTitle>พนักงาน</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <ul className="divide-y divide-stone-100 rounded-xl ring-1 ring-stone-200">
          {staff.map((m) => (
            <li key={m.user_id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium">{m.full_name || m.email}</div>
                <div className="truncate text-xs text-stone-500">{m.email}{m.phone ? ` · ${m.phone}` : ""} · {ROLE[m.role]}</div>
              </div>
              {isOwner && m.role !== "owner" && (
                <Button variant="outline" size="icon-sm" onClick={() => remove(m)} aria-label="เอาออกจากร้าน"><UserMinus className="h-4 w-4" /></Button>
              )}
            </li>
          ))}
        </ul>

        {isOwner && (
          <div className="space-y-2 rounded-xl bg-stone-50 p-3 ring-1 ring-stone-200">
            <div className="text-sm font-semibold">เพิ่มพนักงาน</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="อีเมล (ใช้เข้าสู่ระบบ)"><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
              <Field label="ชื่อ"><Input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
              <Field label="เบอร์โทร (ไม่บังคับ)"><Input inputMode="tel" value={form.phone} maxLength={12} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
              <Field label="ตำแหน่ง" hint={form.role === "manager" ? "แก้เมนู สต็อก ตั้งค่าร้าน และยกเลิกบิลที่จ่ายแล้วได้" : "ขายหน้าร้าน รับออเดอร์ รับเงิน"}>
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "manager" | "cashier" })} className="h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-[15px]">
                  <option value="cashier">แคชเชียร์</option>
                  <option value="manager">ผู้จัดการ</option>
                </select>
              </Field>
            </div>
            <Button onClick={add} disabled={busy || !form.email}><UserPlus className="h-4 w-4" /> เพิ่ม</Button>
            {created && (
              <div className="rounded-xl bg-amber-50 p-3 text-sm">
                <div className="mb-1 font-medium text-amber-900">ส่งข้อมูลนี้ให้พนักงาน ระบบจะไม่แสดงรหัสนี้อีก</div>
                <div className="flex gap-2">
                  <Input readOnly value={`เข้าสู่ระบบที่ ${loginUrl} อีเมล ${created.email} รหัสผ่าน ${created.password}`} className="text-xs" />
                  <Button variant="outline" size="icon" aria-label="คัดลอก"
                    onClick={() => navigator.clipboard.writeText(`เข้าสู่ระบบ CareVix ที่ ${loginUrl}\nอีเมล ${created.email}\nรหัสผ่าน ${created.password}`).then(() => toast("คัดลอกแล้ว"))}>
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {isOwner && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-stone-50 p-3 text-sm ring-1 ring-stone-200">
            <div>
              <div className="font-semibold">สำรองข้อมูลร้าน</div>
              <div className="text-[13px] text-stone-600">ดาวน์โหลดเมนู สต็อก ออเดอร์ ลูกค้า และค่าใช้จ่ายทั้งหมดเป็นไฟล์เดียว เก็บไว้ทุกสัปดาห์</div>
            </div>
            <a href="/api/staff/export" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-sm font-semibold text-white">
              <Download className="h-4 w-4" /> ดาวน์โหลด
            </a>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
