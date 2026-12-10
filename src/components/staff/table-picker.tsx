"use client";
import { Armchair, ShoppingBag } from "lucide-react";
import { cn } from "@/lib/utils";
import { Modal } from "@/components/ui/modal";

export type TableRef = { id: string; name: string; zone: string };

export function TablePicker({ open, onClose, tables, value, onChange, busyIds = [] }: {
  open: boolean;
  onClose: () => void;
  tables: TableRef[];
  value: string | null;
  onChange: (id: string | null) => void;
  busyIds?: string[];
}) {
  const zones = [...new Set(tables.map((t) => t.zone || "ทั่วไป"))];
  return (
    <Modal open={open} onClose={onClose} title="เลือกโต๊ะ">
      <div className="space-y-4 pb-2">
        <button onClick={() => { onChange(null); onClose(); }} className={cn("flex w-full items-center gap-3 rounded-2xl border p-3 text-left font-medium", !value ? "border-brand-400 bg-brand-50 text-brand-800" : "border-stone-200")}>
          <ShoppingBag className="h-5 w-5" /> กลับบ้าน / ไม่ระบุโต๊ะ
        </button>
        {zones.map((z) => (
          <div key={z}>
            <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-stone-500">{z}</div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {tables.filter((t) => (t.zone || "ทั่วไป") === z).map((t) => (
                <button
                  key={t.id}
                  onClick={() => { onChange(t.id); onClose(); }}
                  className={cn(
                    "relative flex h-16 flex-col items-center justify-center rounded-2xl border text-sm font-semibold transition active:scale-95",
                    value === t.id ? "border-brand-500 bg-brand-600 text-white" : busyIds.includes(t.id) ? "border-amber-300 bg-amber-50 text-amber-900" : "border-stone-200 bg-white",
                  )}
                >
                  <Armchair className="mb-0.5 h-4 w-4 opacity-70" />
                  {t.name}
                  {busyIds.includes(t.id) && value !== t.id && <span className="text-[10px] font-medium">มีลูกค้า</span>}
                </button>
              ))}
            </div>
          </div>
        ))}
        {tables.length === 0 && <p className="text-center text-sm text-stone-500">ยังไม่มีผังโต๊ะ — สร้างได้ที่หน้า “ผังโต๊ะ”</p>}
      </div>
    </Modal>
  );
}
