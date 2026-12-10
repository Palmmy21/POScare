"use client";
import { useEffect, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { cn, formatTHB } from "@/lib/utils";
import type { PublicModifier, PublicProduct, PublicSize } from "@/lib/types";
import { ProductImage } from "./product-tile";

/** Pick size + sauce / extras + note. Validates like the database does (size required, min/max per group). */
export function ModifierDialog({
  product,
  onClose,
  onAdd,
  remaining = () => 99,
}: {
  product: PublicProduct | null;
  onClose: () => void;
  onAdd: (size: PublicSize | null, mods: PublicModifier[], note: string, qty: number) => void;
  /** how many more can be added (stock) for this product / size */
  remaining?: (size: PublicSize | null) => number;
}) {
  const [sizeId, setSizeId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setSizeId(product?.sizes.find((s) => !s.sold_out)?.id ?? null);
    setPicked({});
    setNote("");
    setQty(1);
  }, [product?.id, product?.sizes]);

  if (!product) return null;

  const toggle = (gid: string, mid: string, max: number) =>
    setPicked((p) => {
      const cur = p[gid] ?? [];
      if (cur.includes(mid)) return { ...p, [gid]: cur.filter((x) => x !== mid) };
      if (max === 1) return { ...p, [gid]: [mid] };
      if (cur.length >= max) return p;
      return { ...p, [gid]: [...cur, mid] };
    });

  const hasSizes = product.sizes.length > 0;
  const size = product.sizes.find((s) => s.id === sizeId) ?? null;
  const mods = product.modifier_groups.flatMap((g) => g.modifiers.filter((m) => (picked[g.id] ?? []).includes(m.id)));
  const missing = product.modifier_groups.find((g) => (picked[g.id]?.length ?? 0) < g.min_select);
  const base = Number(size ? size.price : product.price);
  const unit = base + mods.reduce((s, m) => s + Number(m.price_delta), 0);
  const maxQty = Math.min(99, remaining(size));
  const blocker = hasSizes && !size ? "กรุณาเลือกไซซ์" : missing ? `กรุณาเลือก ${missing.name}` : maxQty < 1 ? "วัตถุดิบไม่พอ" : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={product.name}
      footer={
        <div className="flex items-center gap-3">
          <div className="flex items-center rounded-xl bg-stone-100 p-1">
            <button type="button" className="flex h-10 w-10 items-center justify-center rounded-lg text-stone-700 transition hover:bg-white disabled:opacity-30" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="ลดจำนวน">
              <Minus className="h-4 w-4" />
            </button>
            <span className="tabular w-8 text-center text-lg font-bold">{qty}</span>
            <button type="button" className="flex h-10 w-10 items-center justify-center rounded-lg text-stone-700 transition hover:bg-white disabled:opacity-30" disabled={qty >= maxQty} onClick={() => setQty((q) => Math.min(maxQty, q + 1))} aria-label="เพิ่มจำนวน">
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <Button size="lg" className="flex-1" disabled={!!blocker || qty > maxQty} onClick={() => onAdd(size, mods, note, qty)}>
            {blocker ?? (
              <>
                เพิ่มลงตะกร้า <span className="tabular opacity-90">· {formatTHB(unit * qty)}</span>
              </>
            )}
          </Button>
        </div>
      }
    >
      <div className="-mx-5 -mt-5 mb-4 aspect-[16/9] overflow-hidden bg-stone-100">
        <ProductImage product={product} />
      </div>
      {product.description && <p className="mb-5 text-[15px] leading-relaxed text-stone-600">{product.description}</p>}

      <div className="space-y-6">
        {hasSizes && (
          <section>
            <GroupTitle name="เลือกไซซ์" hint="ต้องเลือก 1" required />
            <div className={cn("grid gap-2", product.sizes.length === 2 ? "grid-cols-2" : "grid-cols-3")}>
              {product.sizes.map((s) => {
                const on = s.id === sizeId;
                const left = remaining(s);
                const out = s.sold_out || left < 1;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={out}
                    onClick={() => {
                      setSizeId(s.id);
                      setQty((q) => Math.max(1, Math.min(q, left)));
                    }}
                    className={cn(
                      "relative flex min-h-16 flex-col items-center justify-center rounded-2xl border-2 px-2 py-2.5 text-center transition",
                      on ? "border-brand-600 bg-brand-50 ring-4 ring-brand-500/10" : "border-stone-200 hover:border-stone-300",
                      out && "opacity-40",
                    )}
                  >
                    <span className={cn("font-semibold", on && "text-brand-800")}>{s.name}</span>
                    <span className={cn("tabular text-sm", on ? "text-brand-700" : "text-stone-500")}>{out ? "หมด" : formatTHB(s.price)}</span>
                    {on && (
                      <span className="absolute right-1.5 top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-brand-600 text-white">
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {product.modifier_groups.map((g) => (
          <section key={g.id}>
            <GroupTitle name={g.name} required={g.min_select > 0} hint={`${g.min_select > 0 ? `ต้องเลือก ${g.min_select}` : "ไม่บังคับ"}${g.max_select > 1 ? ` · สูงสุด ${g.max_select}` : ""}`} />
            <div className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200">
              {g.modifiers.map((m) => {
                const on = (picked[g.id] ?? []).includes(m.id);
                const radio = g.max_select === 1;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggle(g.id, m.id, g.max_select)}
                    className={cn("flex min-h-13 w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition", on ? "bg-brand-50/70" : "hover:bg-stone-50")}
                  >
                    <span className="flex items-center gap-3">
                      <span
                        className={cn(
                          "flex h-5 w-5 shrink-0 items-center justify-center border-2 transition",
                          radio ? "rounded-full" : "rounded-md",
                          on ? "border-brand-600 bg-brand-600 text-white" : "border-stone-300",
                        )}
                      >
                        {on && (radio ? <span className="h-2 w-2 rounded-full bg-white" /> : <Check className="h-3.5 w-3.5" />)}
                      </span>
                      <span className={cn(on && "font-medium")}>{m.name}</span>
                    </span>
                    {Number(m.price_delta) !== 0 && <span className="tabular text-sm text-stone-500">+{formatTHB(m.price_delta)}</span>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        <section>
          <GroupTitle name="หมายเหตุถึงร้าน" hint="ไม่บังคับ" />
          <Textarea rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ไม่เผ็ด, แยกซอส, หวานน้อย" />
        </section>
      </div>
    </Modal>
  );
}

function GroupTitle({ name, hint, required }: { name: string; hint: string; required?: boolean }) {
  return (
    <div className="mb-2.5 flex items-center justify-between">
      <div className="font-semibold tracking-tight">{name}</div>
      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", required ? "bg-brand-50 text-brand-700" : "bg-stone-100 text-stone-500")}>{hint}</span>
    </div>
  );
}
