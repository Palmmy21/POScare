"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Minus, Plus, ShoppingBag, Banknote, QrCode, Receipt } from "lucide-react";
import { useCart } from "@/lib/cart";
import { cn, formatTHB } from "@/lib/utils";
import type { PaymentMethod, PublicMenu, PublicProduct } from "@/lib/types";
import { placeCustomerOrder } from "@/actions/orders";
import { ProductTile, ProductImage } from "@/components/menu/product-tile";
import { ModifierDialog } from "@/components/menu/modifier-dialog";
import { CategoryBar } from "@/components/menu/category-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

export default function CustomerMenu({ menu, table }: { menu: PublicMenu; table: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const cart = useCart();
  const [cat, setCat] = useState("all");
  const [picking, setPicking] = useState<PublicProduct | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [pay, setPay] = useState<PaymentMethod>(menu.store.has_promptpay ? "PROMPTPAY" : "CASH");
  const [tableLabel, setTableLabel] = useState(table ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastOrder, setLastOrder] = useState<string | null>(null);

  useEffect(() => {
    setLastOrder(localStorage.getItem(`poscare:last:${menu.store.slug}`));
  }, [menu.store.slug]);

  const products = useMemo(() => {
    if (cat === "all") return menu.products;
    return menu.products.filter((p) => p.category_id === cat);
  }, [cat, menu.products]);
  const recommended = menu.products.filter((p) => p.is_recommended && !p.sold_out);

  function tap(p: PublicProduct) {
    if (p.modifier_groups.length) setPicking(p);
    else {
      if (p.max_servings !== null && cart.qtyOf(p.id) >= p.max_servings) return toast("วัตถุดิบเหลือไม่พอสำหรับเพิ่มอีก", "error");
      cart.add(p);
      toast(`เพิ่ม ${p.name} แล้ว`, "info");
    }
  }

  async function submit() {
    setBusy(true);
    const res = await placeCustomerOrder({ slug: menu.store.slug, items: cart.toItems(), payment_method: pay, table_label: tableLabel, note });
    if (!res.ok) {
      toast(res.error, "error");
      setBusy(false);
      return;
    }
    localStorage.setItem(`poscare:last:${menu.store.slug}`, res.data.id);
    router.push(`/s/${menu.store.slug}/order/${res.data.id}`);
  }

  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-stone-50 pb-28">
      <header className="bg-gradient-to-br from-brand-600 to-brand-500 px-5 pb-6 pt-8 text-white">
        <div className="text-sm opacity-90">ยินดีต้อนรับสู่</div>
        <h1 className="text-2xl font-bold">{menu.store.name}</h1>
        <div className="mt-1 text-sm opacity-90">{table ? `📍 ${table} · ` : ""}สั่งเลย ไม่ต้องโหลดแอป</div>
        {lastOrder && (
          <Link href={`/s/${menu.store.slug}/order/${lastOrder}`} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-sm font-medium">
            <Receipt className="h-4 w-4" /> ดูสถานะออเดอร์ล่าสุด
          </Link>
        )}
      </header>

      {cat === "all" && recommended.length > 0 && (
        <section className="px-4 pt-5">
          <h2 className="mb-3 text-lg font-bold">⭐ เมนูแนะนำ</h2>
          <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4">
            {recommended.map((p) => (
              <div key={p.id} className="w-40 shrink-0">
                <ProductTile product={p} onClick={() => tap(p)} inCart={cart.qtyOf(p.id)} />
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="sticky top-0 z-20 bg-stone-50/95 px-4 py-3 backdrop-blur">
        <CategoryBar categories={menu.categories} active={cat} onChange={setCat} />
      </div>

      <main className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-3">
        {products.map((p) => (
          <ProductTile key={p.id} product={p} size="lg" onClick={() => tap(p)} inCart={cart.qtyOf(p.id)} />
        ))}
        {products.length === 0 && <p className="col-span-full py-10 text-center text-stone-500">ยังไม่มีเมนูในหมวดนี้</p>}
      </main>

      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-2xl p-4">
          <Button size="xl" className="w-full justify-between rounded-2xl shadow-xl" onClick={() => setCartOpen(true)}>
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-6 w-6" />
              <span className="rounded-full bg-white/25 px-2.5 text-base">{cart.count}</span>
            </span>
            <span>ดูตะกร้า · {formatTHB(cart.total)}</span>
          </Button>
        </div>
      )}

      <ModifierDialog
        product={picking}
        onClose={() => setPicking(null)}
        maxQty={picking?.max_servings != null ? Math.max(0, picking.max_servings - cart.qtyOf(picking.id)) : 99}
        onAdd={(mods, n, q) => {
          cart.add(picking!, mods, n, q);
          toast(`เพิ่ม ${picking!.name} แล้ว`, "info");
          setPicking(null);
        }}
      />

      <Modal open={cartOpen} onClose={() => setCartOpen(false)} title="ตะกร้าของฉัน">
        <div className="space-y-3">
          {cart.lines.map((l) => (
            <div key={l.key} className="flex gap-3">
              <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl">
                <ProductImage product={l} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{l.name}</div>
                {l.modifiers.length > 0 && <div className="text-sm text-stone-500">{l.modifiers.map((m) => m.name).join(", ")}</div>}
                {l.note && <div className="text-sm italic text-stone-500">“{l.note}”</div>}
                <div className="font-semibold text-brand-700">{formatTHB(l.unit_price * l.quantity)}</div>
              </div>
              <div className="flex items-center gap-2">
                <button className="rounded-full border p-1.5" onClick={() => cart.setQty(l.key, l.quantity - 1)} aria-label="ลด">
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-6 text-center font-semibold">{l.quantity}</span>
                <button className="rounded-full border p-1.5" onClick={() => cart.setQty(l.key, l.quantity + 1)} aria-label="เพิ่ม">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
          {cart.count === 0 && <p className="py-6 text-center text-stone-500">ตะกร้าว่าง</p>}
        </div>

        {cart.count > 0 && (
          <div className="mt-5 space-y-4 border-t pt-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium">โต๊ะ / ชื่อเรียก</label>
                <Input value={tableLabel} maxLength={30} onChange={(e) => setTableLabel(e.target.value)} placeholder="เช่น โต๊ะ 4" />
              </div>
              <div className="flex flex-col justify-end text-right">
                <div className="text-sm text-stone-500">ยอดรวม</div>
                <div className="text-2xl font-bold">{formatTHB(cart.total)}</div>
              </div>
            </div>
            <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="หมายเหตุถึงร้าน (ถ้ามี)" />
            <div>
              <div className="mb-2 text-sm font-medium">วิธีชำระเงิน</div>
              <div className="grid grid-cols-2 gap-2">
                {menu.store.has_promptpay && (
                  <PayOption active={pay === "PROMPTPAY"} onClick={() => setPay("PROMPTPAY")} icon={<QrCode className="h-6 w-6" />} label="สแกนจ่าย PromptPay" />
                )}
                <PayOption active={pay === "CASH"} onClick={() => setPay("CASH")} icon={<Banknote className="h-6 w-6" />} label="ชำระที่เคาน์เตอร์" />
              </div>
            </div>
            <Button size="xl" className="w-full" disabled={busy} onClick={submit}>
              {busy ? "กำลังส่งออเดอร์…" : `ยืนยันสั่งอาหาร · ${formatTHB(cart.total)}`}
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function PayOption({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={cn("flex flex-col items-center gap-1 rounded-xl border-2 p-3 text-sm font-medium", active ? "border-brand-600 bg-brand-50 text-brand-800" : "border-stone-200")}
    >
      {icon}
      {label}
    </button>
  );
}
