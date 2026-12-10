"use client";
import { useRef, useState } from "react";
import { Camera, ImageUp, KeyRound, Loader2, Plus, RotateCcw, Sparkles } from "lucide-react";
import { restockMany, scanReceipt } from "@/actions/inventory";
import { receiptToJpegBase64 } from "@/lib/image";
import { cn, formatTHB } from "@/lib/utils";
import type { Ingredient } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";

const UNITS = ["g", "kg", "ml", "l", "pcs", "แพ็ก", "ขวด", "ถุง"];
const NEW = "__new__";

type Line = {
  key: number;
  on: boolean;
  raw: string;
  target: string; // ingredient id, NEW, or ""
  newName: string;
  newUnit: string;
  qty: string;
  total: string;
  confidence: "high" | "medium" | "low";
  note: string | null;
  scannedUnit: string;
};

const CONF = {
  high: { text: "มั่นใจ", tone: "green" },
  medium: { text: "ควรตรวจ", tone: "amber" },
  low: { text: "ไม่แน่ใจ", tone: "red" },
} as const;

export default function ReceiptScanDialog({ ingredients, onClose, onDone }: { ingredients: Ingredient[]; onClose: () => void; onDone: (m: string) => void }) {
  const toast = useToast();
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [phase, setPhase] = useState<"pick" | "scanning" | "review">("pick");
  const [setupError, setSetupError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ vendor: string | null; date: string | null; total: number | null }>({ vendor: null, date: null, total: null });
  const [lines, setLines] = useState<Line[]>([]);
  const [saving, setSaving] = useState(false);
  const byId = new Map(ingredients.map((i) => [i.id, i]));

  async function onFile(file: File | undefined) {
    if (!file) return;
    setSetupError(null);
    setPhase("scanning");
    try {
      const img = await receiptToJpegBase64(file);
      setPreview(img.preview);
      const r = await scanReceipt({ data: img.data, mediaType: img.mediaType });
      if (!r.ok) {
        if ("setup" in r && r.setup) setSetupError(r.error);
        else toast(r.error, "error");
        setPhase("pick");
        return;
      }
      setMeta({ vendor: r.data.vendor, date: r.data.receipt_date, total: r.data.total });
      setLines(
        r.data.items.map((it, k) => ({
          key: k,
          on: it.quantity > 0 && it.total_price >= 0,
          raw: it.raw_name,
          target: it.ingredient_id ?? NEW,
          newName: it.ingredient_id ? "" : it.raw_name.slice(0, 60),
          newUnit: UNITS.includes(it.unit) ? it.unit : "pcs",
          qty: it.quantity ? String(+it.quantity.toFixed(3)) : "",
          total: it.total_price ? String(+it.total_price.toFixed(2)) : "",
          confidence: it.confidence,
          note: it.note,
          scannedUnit: it.unit,
        })),
      );
      setPhase("review");
      if (r.data.items.length === 0) toast("ไม่พบรายการสินค้าในรูปนี้", "error");
    } catch {
      toast("อ่านรูปไม่สำเร็จ ลองถ่ายใหม่ให้ชัดขึ้น", "error");
      setPhase("pick");
    }
  }

  const upd = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const chosen = lines.filter((l) => l.on);
  const sum = chosen.reduce((s, l) => s + (Number(l.total) || 0), 0);
  const invalid = chosen.some((l) => !(Number(l.qty) > 0) || !(Number(l.total) >= 0) || l.total === "" || !l.target || (l.target === NEW && !l.newName.trim()));

  async function save() {
    setSaving(true);
    const note = ["สแกนใบเสร็จ", meta.vendor, meta.date].filter(Boolean).join(" · ");
    const r = await restockMany({
      note,
      items: chosen.map((l) => ({
        ingredient_id: l.target === NEW ? null : l.target,
        new_ingredient: l.target === NEW ? { name: l.newName.trim(), unit: l.newUnit } : null,
        quantity: Number(l.qty),
        total_cost: Number(l.total),
      })),
    });
    setSaving(false);
    if (r.ok) onDone(`รับเข้าสต๊อกแล้ว ${r.data} รายการ`);
    else toast(r.error, "error");
  }

  return (
    <Modal open onClose={onClose} title="สแกนใบเสร็จด้วย AI" className="sm:max-w-3xl">
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />

      {phase !== "review" && (
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-2xl bg-brand-50 p-4 text-sm text-brand-900">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0" />
            <p>ถ่ายรูปใบเสร็จ/ใบส่งของให้เห็นรายการชัด ๆ AI จะอ่านชื่อสินค้า จำนวน และราคา แล้วจับคู่กับวัตถุดิบในคลังให้ ตรวจแก้ได้ก่อนบันทึก</p>
          </div>
          {setupError && (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <KeyRound className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">ยังไม่ได้เปิดใช้ AI OCR</p>
                <p>{setupError}</p>
                <p className="mt-1 text-amber-800">ผู้ดูแลระบบต้องตั้งค่า <code className="rounded bg-amber-100 px-1">ANTHROPIC_API_KEY</code> ใน Environment Variables ของ Vercel แล้ว redeploy</p>
              </div>
            </div>
          )}
          {phase === "scanning" ? (
            <div className="flex flex-col items-center gap-3 py-8">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {preview && <img src={preview} alt="" className="max-h-56 rounded-xl object-contain opacity-60" />}
              <div className="flex items-center gap-2 text-stone-600">
                <Loader2 className="h-5 w-5 animate-spin" /> AI กำลังอ่านใบเสร็จ… (ประมาณ 10–30 วินาที)
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button onClick={() => camRef.current?.click()} className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-200 p-6 text-stone-700 transition hover:border-brand-400 hover:bg-brand-50/50">
                <Camera className="h-8 w-8 text-brand-600" />
                <span className="font-semibold">ถ่ายรูป</span>
              </button>
              <button onClick={() => fileRef.current?.click()} className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-200 p-6 text-stone-700 transition hover:border-brand-400 hover:bg-brand-50/50">
                <ImageUp className="h-8 w-8 text-brand-600" />
                <span className="font-semibold">เลือกรูป</span>
              </button>
            </div>
          )}
        </div>
      )}

      {phase === "review" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-stone-50 px-4 py-3 text-sm">
            <span><span className="text-stone-500">ร้าน:</span> <b>{meta.vendor ?? "–"}</b></span>
            <span><span className="text-stone-500">วันที่:</span> <b>{meta.date ?? "–"}</b></span>
            <span><span className="text-stone-500">ยอดในบิล:</span> <b>{meta.total != null ? formatTHB(meta.total) : "–"}</b></span>
            <Button size="sm" variant="ghost" className="ml-auto" onClick={() => { setPhase("pick"); setLines([]); }}>
              <RotateCcw className="h-4 w-4" /> สแกนใหม่
            </Button>
          </div>

          <div className="space-y-2">
            {lines.map((l) => {
              const ing = l.target && l.target !== NEW ? byId.get(l.target) : null;
              const unit = ing ? ing.unit : l.newUnit;
              return (
                <div key={l.key} className={cn("rounded-2xl border p-3 transition", l.on ? "border-stone-200 bg-white" : "border-stone-100 bg-stone-50 opacity-60")}>
                  <div className="mb-2 flex items-center gap-2">
                    <input type="checkbox" checked={l.on} onChange={(e) => upd(l.key, { on: e.target.checked })} className="h-5 w-5 accent-brand-600" aria-label="เลือกรายการ" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium" title={l.raw}>{l.raw}</span>
                    <Badge tone={CONF[l.confidence].tone}>{CONF[l.confidence].text}</Badge>
                  </div>
                  {l.on && (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.6fr_1fr_1fr]">
                      <Select className="col-span-2 sm:col-span-1" value={l.target} onChange={(e) => upd(l.key, { target: e.target.value })}>
                        <option value={NEW}>+ สร้างวัตถุดิบใหม่</option>
                        {ingredients.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                      </Select>
                      <div className="relative">
                        <Input inputMode="decimal" value={l.qty} onChange={(e) => upd(l.key, { qty: e.target.value })} placeholder="จำนวน" className="pr-12" />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-500">{unit}</span>
                      </div>
                      <div className="relative">
                        <Input inputMode="decimal" value={l.total} onChange={(e) => upd(l.key, { total: e.target.value })} placeholder="ราคารวม" className="pr-8" />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-500">฿</span>
                      </div>
                      {l.target === NEW && (
                        <div className="col-span-2 grid grid-cols-[1fr_6rem] gap-2 sm:col-span-3">
                          <Input value={l.newName} onChange={(e) => upd(l.key, { newName: e.target.value })} placeholder="ชื่อวัตถุดิบใหม่" />
                          <Select value={l.newUnit} onChange={(e) => upd(l.key, { newUnit: e.target.value })}>
                            {UNITS.map((u) => <option key={u}>{u}</option>)}
                          </Select>
                        </div>
                      )}
                      {(l.note || (ing && l.scannedUnit && l.scannedUnit !== ing.unit)) && (
                        <p className="col-span-2 text-xs text-stone-500 sm:col-span-3">
                          {l.note}
                          {ing && l.scannedUnit && l.scannedUnit !== ing.unit && <> (AI อ่านหน่วยเป็น {l.scannedUnit} — ตรวจว่าแปลงเป็น {ing.unit} ถูกต้อง)</>}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {lines.length === 0 && <p className="py-6 text-center text-stone-400">ไม่พบรายการ</p>}
          </div>

          <button
            onClick={() => setLines((ls) => [...ls, { key: Date.now(), on: true, raw: "เพิ่มเอง", target: ingredients[0]?.id ?? NEW, newName: "", newUnit: "pcs", qty: "", total: "", confidence: "high", note: null, scannedUnit: "" }])}
            className="flex w-full items-center justify-center gap-1 rounded-2xl border border-dashed border-stone-300 py-2.5 text-sm text-stone-600 hover:bg-stone-50"
          >
            <Plus className="h-4 w-4" /> เพิ่มรายการเอง
          </button>

          <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center gap-3 border-t border-stone-100 bg-white/95 px-5 py-3 backdrop-blur pb-safe">
            <div className="min-w-0 flex-1 text-sm">
              <div><b>{chosen.length}</b> รายการ · รวม <b>{formatTHB(sum)}</b></div>
              {meta.total != null && Math.abs(meta.total - sum) > 0.5 && (
                <div className="text-xs text-amber-700">ต่างจากยอดในบิล {formatTHB(Math.abs(meta.total - sum))} (อาจมีส่วนลด/VAT/ค่าส่ง)</div>
              )}
            </div>
            <Button size="lg" disabled={saving || chosen.length === 0 || invalid} onClick={save}>
              {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : null} รับเข้าสต๊อก
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
