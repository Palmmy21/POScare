"use client";
import { useEffect, useState } from "react";
import { BookOpen, Check, ChefHat, Loader2, StickyNote } from "lucide-react";
import { fetchOrderRecipe } from "@/actions/orders";
import { cn, formatNum } from "@/lib/utils";
import type { KitchenRecipeItem, Order } from "@/lib/types";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

/** Kitchen recipe for every item of an order: ingredients scaled by quantity + prep steps (tap to tick off). */
export function RecipeSheet({ order, onClose, onReady }: { order: Order; onClose: () => void; onReady?: () => void }) {
  const [items, setItems] = useState<KitchenRecipeItem[] | null>(null);
  const [error, setError] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    fetchOrderRecipe(order.id).then(setItems).catch(() => setError(true));
  }, [order.id]);
  const toggle = (k: string) => setDone((d) => { const n = new Set(d); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  return (
    <Modal open onClose={onClose} title={<span className="inline-flex items-center gap-2"><BookOpen className="h-5 w-5 text-brand-600" /> สูตร #{order.order_number}{order.table_label ? ` · ${order.table_label}` : ""}</span>} className="sm:max-w-2xl">
      {!items && !error && <div className="flex items-center justify-center gap-2 py-12 text-stone-500"><Loader2 className="h-5 w-5 animate-spin" /> กำลังโหลดสูตร…</div>}
      {error && <p className="py-10 text-center text-red-600">โหลดสูตรไม่สำเร็จ ลองใหม่อีกครั้ง</p>}
      {items && (
        <div className="space-y-4">
          {order.customer_note && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900"><StickyNote className="mr-1 inline h-4 w-4" />{order.customer_note}</p>
          )}
          {items.map((it) => {
            const steps = (it.prep_steps ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
            return (
              <section key={it.id} className="overflow-hidden rounded-2xl border border-stone-200">
                <header className="flex items-start gap-3 bg-stone-50 px-4 py-3">
                  <span className="flex h-10 min-w-10 items-center justify-center rounded-xl bg-brand-600 px-2 text-lg font-black text-white tabular-nums">{it.quantity}×</span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold leading-tight">
                      {it.product_name}
                      {it.size_name && <span className="ml-2 rounded-md bg-white px-1.5 py-0.5 align-middle text-sm font-semibold text-brand-700 ring-1 ring-brand-200">{it.size_name}</span>}
                    </h3>
                    {it.modifiers.length > 0 && <p className="text-sm text-stone-600">{it.modifiers.map((m) => m.name).join(" · ")}</p>}
                    {it.note && <p className="mt-0.5 text-sm font-medium italic text-brand-700">“{it.note}”</p>}
                  </div>
                </header>

                <div className="grid gap-4 p-4 md:grid-cols-2">
                  <div>
                    <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-stone-500">วัตถุดิบ (รวม {it.quantity} ที่)</h4>
                    {it.ingredients.length === 0 ? (
                      <p className="text-sm text-stone-400">ยังไม่ได้ผูกสูตรวัตถุดิบ</p>
                    ) : (
                      <ul className="divide-y divide-stone-100 text-sm">
                        {it.ingredients.map((g, i) => {
                          const k = `${it.id}:i${i}`;
                          return (
                            <li key={k}>
                              <button type="button" onClick={() => toggle(k)} className="flex w-full items-center gap-2 py-1.5 text-left">
                                <Tick on={done.has(k)} />
                                <span className={cn("min-w-0 flex-1", done.has(k) && "text-stone-400 line-through")}>
                                  {g.name}
                                  {g.source && <span className="ml-1 text-xs text-stone-500">(+{g.source})</span>}
                                </span>
                                <span className={cn("shrink-0 text-right tabular-nums", done.has(k) && "text-stone-400")}>
                                  <b>{formatNum(g.per * it.quantity)}</b> {g.unit}
                                  {it.quantity > 1 && <span className="block text-[11px] text-stone-400">{formatNum(g.per)} {g.unit} × {it.quantity}</span>}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-stone-500">วิธีทำ</h4>
                    {steps.length === 0 ? (
                      <p className="text-sm text-stone-400">ยังไม่ได้ใส่วิธีทำ — เพิ่มได้ที่ เมนู & สูตร</p>
                    ) : (
                      <ol className="space-y-1">
                        {steps.map((s, i) => {
                          const k = `${it.id}:s${i}`;
                          return (
                            <li key={k}>
                              <button type="button" onClick={() => toggle(k)} className={cn("flex w-full items-start gap-2 rounded-lg px-1.5 py-1 text-left text-sm transition", done.has(k) ? "text-stone-400" : "hover:bg-stone-50")}>
                                <span className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold", done.has(k) ? "bg-emerald-500 text-white" : "bg-stone-200 text-stone-700")}>
                                  {done.has(k) ? <Check className="h-3 w-3" /> : i + 1}
                                </span>
                                <span className={cn(done.has(k) && "line-through")}>{s}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
          {onReady && (
            <Button variant="success" size="lg" className="w-full" onClick={onReady}>
              <ChefHat className="h-5 w-5" /> ทำเสร็จ · พร้อมเสิร์ฟ
            </Button>
          )}
        </div>
      )}
    </Modal>
  );
}

function Tick({ on }: { on: boolean }) {
  return (
    <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2", on ? "border-emerald-500 bg-emerald-500 text-white" : "border-stone-300")}>
      {on && <Check className="h-3 w-3" />}
    </span>
  );
}
