"use client";
import { useEffect, useState } from "react";
import { Search, Star, UserRound } from "lucide-react";
import { findCustomer } from "@/actions/customers";
import type { CustomerStat } from "@/lib/types";
import { formatTHB } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

export type CustomerRef = { id?: string; name: string; phone: string };

/** Phone-first customer lookup for the POS / table bill (CRM). */
export function CustomerPicker({ open, onClose, value, onChange }: { open: boolean; onClose: () => void; value: CustomerRef | null; onChange: (c: CustomerRef | null) => void }) {
  const [phone, setPhone] = useState(value?.phone ?? "");
  const [name, setName] = useState(value?.name ?? "");
  const [found, setFound] = useState<CustomerStat | null>(null);
  const [looking, setLooking] = useState(false);

  useEffect(() => {
    if (open) {
      setPhone(value?.phone ?? "");
      setName(value?.name ?? "");
    }
  }, [open, value]);

  useEffect(() => {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 9) return setFound(null);
    let live = true;
    setLooking(true);
    const t = setTimeout(async () => {
      const c = await findCustomer(digits);
      if (!live) return;
      setLooking(false);
      setFound(c);
      if (c?.name) setName((n) => n || c.name);
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [phone]);

  const digits = phone.replace(/\D/g, "");
  const valid = /^[0-9]{9,10}$/.test(digits);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="ลูกค้า (สะสมแต้ม)"
      footer={
        <div className="flex gap-2">
          {value && (
            <Button variant="outline" size="lg" onClick={() => { onChange(null); onClose(); }}>
              ไม่ระบุ
            </Button>
          )}
          <Button size="lg" className="flex-1" disabled={!valid} onClick={() => { onChange({ id: found?.id, phone: digits, name: name.trim() }); onClose(); }}>
            {found ? "เลือกลูกค้านี้" : "บันทึกลูกค้าใหม่"}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="เบอร์โทร">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <Input autoFocus inputMode="tel" className="h-12 pl-9 text-lg tabular" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9-]/g, "").slice(0, 12))} />
          </div>
        </Field>
        {found ? (
          <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 p-3 ring-1 ring-emerald-200">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-600 text-lg font-bold text-white">{(found.name || "?").slice(0, 1)}</span>
            <div className="min-w-0 flex-1 text-sm">
              <div className="font-semibold">{found.name || "ลูกค้าประจำ"}</div>
              <div className="text-stone-600">
                มา {found.visits} ครั้ง · ใช้จ่าย {formatTHB(found.total_spent)}
              </div>
              {found.note && <div className="truncate text-amber-800">หมายเหตุ: {found.note}</div>}
            </div>
            <div className="text-right">
              <div className="flex items-center gap-1 text-lg font-bold text-emerald-700"><Star className="h-4 w-4 fill-current" />{found.points}</div>
              <div className="text-[11px] text-stone-500">แต้ม</div>
            </div>
          </div>
        ) : (
          valid && !looking && <p className="flex items-center gap-2 text-sm text-stone-500"><UserRound className="h-4 w-4" /> ลูกค้าใหม่ — ระบบจะสร้างให้อัตโนมัติ</p>
        )}
        <Field label="ชื่อ (ไม่บังคับ)">
          <Input placeholder="เช่น คุณแพร" value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} />
        </Field>
      </div>
    </Modal>
  );
}
