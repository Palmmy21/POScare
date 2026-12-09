"use client";
import { useEffect, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { cn, formatTHB } from "@/lib/utils";
import type { PublicModifier, PublicProduct } from "@/lib/types";
import { ProductImage } from "./product-tile";

/** Pick sauce / size / extras + note. Validates min/max per group like the database does. */
export function ModifierDialog({
  product,
  onClose,
  onAdd,
  maxQty = 99,
}: {
  product: PublicProduct | null;
  onClose: () => void;
  onAdd: (mods: PublicModifier[], note: string, qty: number) => void;
  maxQty?: number;
}) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setPicked({});
    setNote("");
    setQty(1);
  }, [product?.id]);

  if (!product) return null;

  const toggle = (gid: string, mid: string, max: number) =>
    setPicked((p) => {
      const cur = p[gid] ?? [];
      if (cur.includes(mid)) return { ...p, [gid]: cur.filter((x) => x !== mid) };
      if (max === 1) return { ...p, [gid]: [mid] };
      if (cur.length >= max) return p;
      return { ...p, [gid]: [...cur, mid] };
    });

  const mods = product.modifier_groups.flatMap((g) => g.modifiers.filter((m) => (picked[g.id] ?? []).includes(m.id)));
  const missing = product.modifier_groups.find((g) => (picked[g.id]?.length ?? 0) < g.min_select);
  const unit = Number(product.price) + mods.reduce((s, m) => s + Number(m.price_delta), 0);

  return (
    <Modal open onClose={onClose} title={product.name}>
      <div className="-mx-5 -mt-5 mb-4 aspect-[16/9] overflow-hidden bg-stone-100">
        <ProductImage product={product} />
      </div>
      {product.description && <p className="mb-4 text-stone-600">{product.description}</p>}

      <div className="space-y-5">
        {product.modifier_groups.map((g) => (
          <div key={g.id}>
            <div className="mb-2 flex items-center justify-between">
              <div className="font-semibold">{g.name}</div>
              <span className={cn("text-xs", g.min_select > 0 ? "font-medium text-brand-700" : "text-stone-500")}>
                {g.min_select > 0 ? `ต้องเลือก ${g.min_select}` : "ไม่บังคับ"}
                {g.max_select > 1 ? ` · สูงสุด ${g.max_select}` : ""}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {g.modifiers.map((m) => {
                const on = (picked[g.id] ?? []).includes(m.id);
                return (
                  <button
                    key={m.id}
                    onClick={() => toggle(g.id, m.id, g.max_select)}
                    className={cn(
                      "flex min-h-12 items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left transition",
                      on ? "border-brand-600 bg-brand-50" : "border-stone-200 hover:border-stone-300",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className={cn("flex h-5 w-5 items-center justify-center rounded-full border", on ? "border-brand-600 bg-brand-600 text-white" : "border-stone-300")}>
                        {on && <Check className="h-3.5 w-3.5" />}
                      </span>
                      {m.name}
                    </span>
                    {Number(m.price_delta) !== 0 && <span className="text-sm text-stone-500">+{formatTHB(m.price_delta)}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        <div>
          <div className="mb-2 font-semibold">หมายเหตุ</div>
          <Textarea rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ไม่เผ็ด, แยกซอส" />
        </div>

        <div className="flex items-center justify-center gap-6">
          <Button variant="outline" size="icon" className="rounded-full" onClick={() => setQty((q) => Math.max(1, q - 1))}>
            <Minus className="h-5 w-5" />
          </Button>
          <span className="w-10 text-center text-2xl font-bold">{qty}</span>
          <Button variant="outline" size="icon" className="rounded-full" disabled={qty >= maxQty} onClick={() => setQty((q) => Math.min(maxQty, q + 1))}>
            <Plus className="h-5 w-5" />
          </Button>
        </div>

        <Button size="lg" className="w-full" disabled={!!missing || qty > maxQty} onClick={() => onAdd(mods, note, qty)}>
          {missing ? `กรุณาเลือก ${missing.name}` : `เพิ่มลงตะกร้า · ${formatTHB(unit * qty)}`}
        </Button>
      </div>
    </Modal>
  );
}
