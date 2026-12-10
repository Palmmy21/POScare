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
    if (p.modifier_groups.length || p.sizes.length) setPicking(p);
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
      <header className="relative overflow-hidden bg-gradient-to-br from-brand-600 via-brand-500 to-amber-500 px-5 pb-7 pt-9 text-white">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10" />
        <div className="pointer-events-none absolute -bottom-20 right-20 h-40 w-40 rounded-full bg-white/10" />
        <div className="text-sm opacity-90">ยินดีต้อนรับสู่</div>
        <h1 className="relative text-[28px] font-bold leading-tight tracking-tight">{menu.store.name}</h1>
        <div className="mt-1 text-sm opacity-90">{table ? `📍 ${table} · ` : ""}สั่งเลย ไม่ต้องโหลดแอป</div>
        {lastOrder && (
          <Link href={`/s/${menu.store.slug}/order/${lastOrder}`} className="relative mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3.5 py-1.5 text-sm font-medium ring-1 ring-white/30 backdrop-blur">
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

      <div className="sticky top-0 z-20 border-b border-stone-200/60 bg-stone-50/85 px-4 py-3 backdrop-blur-md">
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
          <Button size="xl" className="w-full justify-between rounded-2xl shadow-float" onClick={() => setCartOpen(true)}>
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
        remaining={(s) => {
          if (!picking) return 0;
          const max = s ? s.max_servings : picking.max_servings;
          return max == null ? 99 : Math.max(0, max - (s ? cart.qtyOfSize(s.id) : cart.qtyOf(picking.id)));
        }}
        onAdd={(size, mods, n, q) => {
          cart.add(picking!, size, mods, n, q);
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
                <div className="font-medium">
                  {l.name}
                  {l.size_name && <span className="ml-1.5 rounded-md bg-stone-100 px-1.5 py-0.5 text-xs font-semibold text-stone-700">{l.size_name}</span>}
                </div>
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
      className={cn("flex flex-col items-center gap-1 rounded-2xl border-2 p-3 text-sm font-medium transition", active ? "border-brand-600 bg-brand-50 text-brand-800" : "border-stone-200")}
    >
      {icon}
      {label}
    </button>
  );
}
