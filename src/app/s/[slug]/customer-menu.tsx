"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Banknote, Bike, ChevronRight, Clock, MapPin, Store, Minus, Plus, QrCode, Receipt, Search, ShoppingBag, X } from "lucide-react";
import { useCart } from "@/lib/cart";
import { cn, formatTHB } from "@/lib/utils";
import type { PublicMenu, PublicProduct } from "@/lib/types";
import { placeCustomerOrder } from "@/actions/orders";
import { ProductImage, priceLabel } from "@/components/menu/product-tile";
import { ModifierDialog } from "@/components/menu/modifier-dialog";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useBrand } from "@/components/branding/brand-context";
import { onlineLabel, type OnlineKind } from "@/lib/link-order";

const TABS_H = 56; // sticky category bar height (px)

export default function CustomerMenu({ menu, table, online = false }: { menu: PublicMenu; table: string | null; online?: boolean }) {
  const router = useRouter();
  const brand = useBrand();
  const toast = useToast();
  const cart = useCart();
  const [picking, setPicking] = useState<PublicProduct | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const mode = menu.store.qr_payment_mode ?? "BEFORE";
  const [kind, setKind] = useState<OnlineKind>("pickup");
  const [address, setAddress] = useState("");
  /** online link: PromptPay now, or pay when the food is handed over (a pay-later bill when the store allows it) */
  const onlinePays: { value: "PROMPTPAY" | "CASH" | "LATER"; label: string; sub: string }[] = [];
  if (online) {
    if (menu.store.has_promptpay && mode !== "AFTER")
      onlinePays.push({ value: "PROMPTPAY", label: "จ่ายเลย · สแกน PromptPay", sub: "แนบสลิปแล้วระบบยืนยันให้ ร้านเริ่มทำทันที" });
    if (mode !== "BEFORE") onlinePays.push({ value: "LATER", label: kind === "delivery" ? "จ่ายปลายทาง" : "จ่ายตอนรับอาหาร", sub: "ร้านเริ่มทำทันที ชำระตอนรับอาหาร" });
    else if (kind === "pickup") onlinePays.push({ value: "CASH", label: "จ่ายที่ร้าน", sub: "ร้านจะเริ่มทำเมื่อรับชำระแล้ว" });
  }
  const [payPick, setPay] = useState<"PROMPTPAY" | "CASH" | "LATER">(mode === "AFTER" ? "LATER" : menu.store.has_promptpay ? "PROMPTPAY" : "CASH");
  const pay = online ? (onlinePays.find((o) => o.value === payPick) ?? onlinePays[0])?.value ?? null : payPick;
  const [phone, setPhone] = useState("");
  const [custName, setCustName] = useState("");
  const tables = menu.store.tables ?? [];
  const [tableLabel, setTableLabel] = useState(table ?? "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastOrder, setLastOrder] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLastOrder(localStorage.getItem(`poscare:last:${menu.store.slug}`));
  }, [menu.store.slug]);

  /** menu grouped by category, in the store's order; uncategorised last */
  const sections = useMemo(() => {
    const list = menu.categories
      .map((c) => ({ id: c.id, name: c.name, items: menu.products.filter((p) => p.category_id === c.id) }))
      .filter((s) => s.items.length);
    const rest = menu.products.filter((p) => !p.category_id || !menu.categories.some((c) => c.id === p.category_id));
    if (rest.length) list.push({ id: "other", name: "อื่น ๆ", items: rest });
    return list;
  }, [menu]);
  const recommended = menu.products.filter((p) => p.is_recommended && !p.sold_out);
  const results = q.trim() ? menu.products.filter((p) => `${p.name} ${p.description ?? ""}`.toLowerCase().includes(q.trim().toLowerCase())) : null;

  // scroll-spy: highlight the category whose section is under the sticky bar
  useEffect(() => {
    if (results) return;
    const els = sections.map((s) => document.getElementById(`cat-${s.id}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id.slice(4));
      },
      { rootMargin: `-${TABS_H + 8}px 0px -65% 0px` },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sections, results]);

  // keep the active tab visible in the horizontal bar
  useEffect(() => {
    const bar = tabsRef.current;
    const el = bar?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    if (bar && el) bar.scrollTo({ left: el.offsetLeft - 16, behavior: "smooth" });
  }, [active]);

  function jump(id: string) {
    const el = document.getElementById(`cat-${id}`);
    if (!el) return;
    setActive(id);
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - TABS_H - 4, behavior: "smooth" });
  }

  function tap(p: PublicProduct) {
    if (p.sold_out) return;
    if (p.modifier_groups.length || p.sizes.length) return setPicking(p);
    if (p.max_servings !== null && cart.qtyOf(p.id) >= p.max_servings) return toast("วัตถุดิบเหลือไม่พอสำหรับเพิ่มอีก", "error");
    cart.add(p); // the row badge and the cart bar show it was added
  }

  async function submit() {
    setBusy(true);
    const digits = phone.replace(/\D/g, "");
    if (digits && !/^[0-9]{9,10}$/.test(digits)) {
      setBusy(false);
      return toast("เบอร์โทรไม่ถูกต้อง", "error");
    }
    if (online) {
      const missing = !custName.trim() ? "กรุณาใส่ชื่อ" : !digits ? "กรุณาใส่เบอร์โทร ร้านจะติดต่อกลับเบอร์นี้" : kind === "delivery" && !address.trim() ? "กรุณาใส่ที่อยู่จัดส่ง" : !pay ? "ร้านยังไม่เปิดรับชำระสำหรับแบบนี้" : null;
      if (missing) {
        setBusy(false);
        return toast(missing, "error");
      }
    }
    const fullNote = online && kind === "delivery" ? [`ที่อยู่จัดส่ง: ${address.trim().slice(0, 200)}`, note.trim()].filter(Boolean).join("\n") : note;
    const res = await placeCustomerOrder({
      slug: menu.store.slug,
      items: cart.toItems(),
      payment_method: pay === "LATER" ? null : pay,
      pay_later: pay === "LATER",
      table_label: online ? onlineLabel(kind, custName) : tableLabel,
      note: fullNote,
      customer: digits ? { phone: digits, name: custName.trim() } : null,
    });
    if (!res.ok) {
      toast(res.error, "error");
      setBusy(false);
      return;
    }
    localStorage.setItem(`poscare:last:${menu.store.slug}`, res.data.id);
    router.push(`/s/${menu.store.slug}/order/${res.data.id}`);
  }

  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-white pb-32 shadow-soft">
      {/* ---------------- store header ---------------- */}
      <header
        className={cn("px-4 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))] text-white sm:px-6", brand?.theme.header === "gradient" ? "bg-gradient-to-br from-brand-500 to-brand-800" : "bg-brand-600")}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white text-xl font-bold text-brand-700 shadow-soft">
            {brand?.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brand.logoUrl} alt="" className="h-full w-full object-contain p-1" />
            ) : (
              [...menu.store.name.replace(/^[เแโใไ]/, "")][0]
            )}
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold leading-tight tracking-tight">{menu.store.name}</h1>
            <p className="text-sm text-white/80">{online ? "สั่งอาหาร รับที่ร้านหรือให้ส่ง แล้วจ่ายออนไลน์ได้" : "เลือกเมนู สั่ง และชำระเงินได้จากโต๊ะ"}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px] font-medium">
          {online && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
              <ShoppingBag className="h-3.5 w-3.5" /> สั่งออนไลน์ · รับที่ร้านหรือให้ส่ง
            </span>
          )}
          {!online && table && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
              <MapPin className="h-3.5 w-3.5" /> {table}
            </span>
          )}
          {!online && <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5">
            {mode === "AFTER" ? <Clock className="h-3.5 w-3.5" /> : menu.store.has_promptpay ? <QrCode className="h-3.5 w-3.5" /> : <Banknote className="h-3.5 w-3.5" />}
            {mode === "AFTER" ? "ทานก่อน จ่ายทีหลัง" : mode === "BOTH" ? "จ่ายก่อนหรือหลังทานก็ได้" : menu.store.has_promptpay ? "PromptPay หรือเงินสด" : "ชำระเงินสดที่เคาน์เตอร์"}
          </span>}
          {lastOrder && (
            <Link href={`/s/${menu.store.slug}/order/${lastOrder}`} className="ml-auto inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-brand-700">
              <Receipt className="h-3.5 w-3.5" /> ออเดอร์ล่าสุด <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </header>

      <div className="relative -mt-4 rounded-t-3xl bg-white">
        {/* ---------------- search ---------------- */}
        <div className="px-4 pt-4 sm:px-6">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <Input className="h-11 rounded-full border-stone-200 bg-stone-100 pl-10 shadow-none focus:bg-white" placeholder="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            {q && (
              <button type="button" onClick={() => setQ("")} className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-stone-400 hover:bg-stone-200" aria-label="ล้างคำค้น">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {results ? (
          <section className="px-4 pt-4 sm:px-6">
            <h2 className="text-sm font-medium text-stone-500">ผลการค้นหา {results.length} เมนู</h2>
            <ul className="divide-y divide-stone-100">
              {results.map((p) => (
                <MenuRow key={p.id} product={p} inCart={cart.qtyOf(p.id)} onTap={() => tap(p)} />
              ))}
            </ul>
            {results.length === 0 && <p className="py-12 text-center text-stone-500">ไม่พบเมนูที่ค้นหา</p>}
          </section>
        ) : (
          <>
            {/* ---------------- recommended ---------------- */}
            {recommended.length > 0 && (
              <section className="pt-5">
                <h2 className="px-4 text-lg font-bold tracking-tight sm:px-6">เมนูแนะนำ</h2>
                <div className="no-scrollbar mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:scroll-px-6 sm:px-6">
                  {recommended.map((p) => (
                    <button key={p.id} type="button" onClick={() => tap(p)} className="w-36 shrink-0 snap-start text-left">
                      <div className="relative aspect-square overflow-hidden rounded-2xl bg-stone-100">
                        <ProductImage product={p} />
                        <AddBadge qty={cart.qtyOf(p.id)} />
                      </div>
                      <div className="mt-2 line-clamp-2 min-h-[2.5em] text-[15px] font-semibold leading-tight">{p.name}</div>
                      <div className="tabular mt-0.5 text-sm font-semibold text-stone-700">{priceLabel(p)}</div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* ---------------- category tabs (sticky) ---------------- */}
            <nav className="sticky top-0 z-20 mt-4 border-b border-stone-200 bg-white/95 backdrop-blur" style={{ height: TABS_H }}>
              <div ref={tabsRef} className="no-scrollbar flex h-full items-stretch gap-1 overflow-x-auto px-3 sm:px-5">
                {sections.map((s) => {
                  const on = (active ?? sections[0]?.id) === s.id;
                  return (
                    <button
                      key={s.id}
                      data-tab={s.id}
                      type="button"
                      onClick={() => jump(s.id)}
                      className={cn(
                        "relative shrink-0 px-3 text-[15px] font-medium transition-colors",
                        on ? "text-stone-900" : "text-stone-500 hover:text-stone-800",
                      )}
                    >
                      {s.name}
                      <span className={cn("absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-brand-600 transition-opacity", on ? "opacity-100" : "opacity-0")} />
                    </button>
                  );
                })}
              </div>
            </nav>

            {/* ---------------- sections ---------------- */}
            {sections.map((s) => (
              <section key={s.id} id={`cat-${s.id}`} className="px-4 pt-6 sm:px-6">
                <h2 className="flex items-baseline gap-2 text-lg font-bold tracking-tight">
                  {s.name} <span className="text-sm font-normal text-stone-400">{s.items.length}</span>
                </h2>
                <ul className="divide-y divide-stone-100">
                  {s.items.map((p) => (
                    <MenuRow key={p.id} product={p} inCart={cart.qtyOf(p.id)} onTap={() => tap(p)} />
                  ))}
                </ul>
              </section>
            ))}
            {menu.products.length === 0 && <p className="py-16 text-center text-stone-500">ร้านยังไม่ได้เพิ่มเมนู</p>}
          </>
        )}
      </div>

      {/* ---------------- cart bar ---------------- */}
      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-2xl px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex w-full items-center gap-3 rounded-2xl bg-brand-600 py-2 pl-2 pr-4 text-left text-white shadow-float transition active:scale-[0.99]"
          >
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <ShoppingBag className="h-5 w-5" />
              <span className="tabular absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-white px-1 text-[11px] font-bold text-brand-700">{cart.count}</span>
            </span>
            <span className="flex-1 font-semibold">ดูตะกร้า</span>
            <span className="tabular text-lg font-bold">{formatTHB(cart.total)}</span>
          </button>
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
        onAdd={(size, mods, n, qty) => {
          cart.add(picking!, size, mods, n, qty);
          setPicking(null);
        }}
      />

      {/* ---------------- cart / checkout ---------------- */}
      <Modal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        title="ตะกร้าของฉัน"
        footer={
          cart.count > 0 ? (
            <Button size="lg" className="w-full justify-between" disabled={busy} onClick={submit}>
              <span>{busy ? "กำลังส่งออเดอร์…" : "ยืนยันสั่งอาหาร"}</span>
              <span className="tabular">{formatTHB(cart.total)}</span>
            </Button>
          ) : undefined
        }
      >
        {cart.count === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center text-stone-500">
            <ShoppingBag className="h-8 w-8 text-stone-300" />
            ตะกร้ายังว่างอยู่
          </div>
        ) : (
          <div className="space-y-6">
            <ul className="divide-y divide-stone-100">
              {cart.lines.map((l) => (
                <li key={l.key} className="flex gap-3 py-3 first:pt-0">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-stone-100">
                    <ProductImage product={l} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold leading-snug">
                      {l.name}
                      {l.size_name && <span className="ml-1.5 rounded-md bg-stone-100 px-1.5 py-0.5 text-xs font-semibold text-stone-600">{l.size_name}</span>}
                    </div>
                    {l.modifiers.length > 0 && <div className="text-sm text-stone-500">{l.modifiers.map((m) => m.name).join(", ")}</div>}
                    {l.note && <div className="text-sm text-stone-500">หมายเหตุ: {l.note}</div>}
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="tabular font-semibold">{formatTHB(l.unit_price * l.quantity)}</span>
                      <div className="flex items-center rounded-full bg-stone-100 p-0.5">
                        <button type="button" className="flex h-8 w-8 items-center justify-center rounded-full text-stone-700 hover:bg-white" onClick={() => cart.setQty(l.key, l.quantity - 1)} aria-label="ลดจำนวน">
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="tabular w-7 text-center text-sm font-semibold">{l.quantity}</span>
                        <button type="button" className="flex h-8 w-8 items-center justify-center rounded-full text-stone-700 hover:bg-white" onClick={() => cart.setQty(l.key, l.quantity + 1)} aria-label="เพิ่มจำนวน">
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <div className="space-y-3">
              {online ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <PayOption active={kind === "pickup"} onClick={() => setKind("pickup")} icon={<Store className="h-5 w-5" />} label="รับที่ร้าน" sub="มารับเอง" />
                  <PayOption active={kind === "delivery"} onClick={() => setKind("delivery")} icon={<Bike className="h-5 w-5" />} label="ให้ร้านส่ง" sub="ใส่ที่อยู่ด้านล่าง" />
                </div>
                {kind === "delivery" && (
                  <div>
                    <label htmlFor="cust-address" className="mb-1.5 block text-[13px] font-medium text-stone-600">ที่อยู่จัดส่ง</label>
                    <Textarea id="cust-address" rows={2} maxLength={200} autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="บ้านเลขที่ ซอย จุดสังเกต" />
                  </div>
                )}
              </div>
              ) : (
              <div>
                <label htmlFor="table-label" className="mb-1.5 block text-[13px] font-medium text-stone-600">โต๊ะ</label>
                {table && tables.some((t) => t.toLowerCase() === table.toLowerCase()) ? (
                  <div className="flex h-11 items-center gap-2 rounded-xl bg-stone-50 px-3 font-semibold ring-1 ring-stone-200"><MapPin className="h-4 w-4 text-brand-600" /> {table}</div>
                ) : tables.length > 0 ? (
                  <select id="table-label" value={tableLabel} onChange={(e) => setTableLabel(e.target.value)} className="h-11 w-full rounded-xl border border-stone-200 bg-white px-3 text-[15px]">
                    <option value="">กลับบ้าน / ไม่ระบุโต๊ะ</option>
                    {tables.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                ) : (
                  <Input id="table-label" value={tableLabel} maxLength={30} onChange={(e) => setTableLabel(e.target.value)} placeholder="เช่น โต๊ะ 4 หรือ คุณเอ" />
                )}
              </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="cust-phone" className="mb-1.5 block text-[13px] font-medium text-stone-600">{online ? "เบอร์โทร" : "เบอร์โทร (สะสมแต้ม)"}</label>
                  <Input id="cust-phone" inputMode="tel" autoComplete="tel" value={phone} maxLength={12} onChange={(e) => setPhone(e.target.value.replace(/[^0-9-]/g, ""))} placeholder={online ? "จำเป็น" : "ไม่บังคับ"} />
                </div>
                <div>
                  <label htmlFor="cust-name" className="mb-1.5 block text-[13px] font-medium text-stone-600">ชื่อ</label>
                  <Input id="cust-name" autoComplete="given-name" value={custName} maxLength={60} onChange={(e) => setCustName(e.target.value)} placeholder={online ? "จำเป็น" : "ไม่บังคับ"} />
                </div>
              </div>
              <div>
                <label htmlFor="order-note" className="mb-1.5 block text-[13px] font-medium text-stone-600">หมายเหตุถึงร้าน</label>
                <Textarea id="order-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ไม่บังคับ" />
              </div>
            </div>

            <div>
              <div className="mb-2 text-[13px] font-medium text-stone-600">วิธีชำระเงิน</div>
              <div className="space-y-2">
                {online && onlinePays.map((o) => (
                  <PayOption key={o.value} active={pay === o.value} onClick={() => setPay(o.value)} icon={o.value === "PROMPTPAY" ? <QrCode className="h-5 w-5" /> : <Banknote className="h-5 w-5" />} label={o.label} sub={o.sub} />
                ))}
                {online && onlinePays.length === 0 && <p className="text-sm text-stone-500">ร้านยังไม่เปิดรับชำระสำหรับการส่ง ลองเลือกรับที่ร้าน</p>}
                {!online && mode !== "BEFORE" && (
                  <PayOption active={pay === "LATER"} onClick={() => setPay("LATER")} icon={<Clock className="h-5 w-5" />} label="ทานก่อน จ่ายทีหลัง" sub="ส่งเข้าครัวทันที เรียกพนักงานเช็คบิลเมื่อทานเสร็จ" />
                )}
                {!online && mode !== "AFTER" && menu.store.has_promptpay && (
                  <PayOption active={pay === "PROMPTPAY"} onClick={() => setPay("PROMPTPAY")} icon={<QrCode className="h-5 w-5" />} label="จ่ายก่อน · สแกน PromptPay" sub="ระบบสร้าง QR ตามยอดให้หลังสั่ง" />
                )}
                {!online && mode !== "AFTER" && (
                  <PayOption active={pay === "CASH"} onClick={() => setPay("CASH")} icon={<Banknote className="h-5 w-5" />} label="จ่ายก่อน · ที่เคาน์เตอร์" sub="เงินสด หรือแจ้งพนักงาน" />
                )}
              </div>
            </div>

            <div className="tabular flex items-baseline justify-between border-t border-stone-100 pt-4">
              <span className="text-stone-500">ยอดรวม {cart.count} รายการ</span>
              <span className="text-2xl font-bold">{formatTHB(cart.total)}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function AddBadge({ qty }: { qty: number }) {
  return qty > 0 ? (
    <span className="tabular absolute bottom-2 right-2 flex h-8 min-w-8 items-center justify-center rounded-full bg-brand-600 px-2 text-sm font-bold text-white shadow-lift">{qty}</span>
  ) : (
    <span className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-white text-brand-600 shadow-lift">
      <Plus className="h-4.5 w-4.5" strokeWidth={2.5} />
    </span>
  );
}

function MenuRow({ product: p, inCart, onTap }: { product: PublicProduct; inCart: number; onTap: () => void }) {
  const low = !p.sold_out && p.max_servings !== null && p.max_servings <= 5;
  return (
    <li>
      <button type="button" onClick={onTap} disabled={p.sold_out} className="flex w-full gap-4 py-4 text-left transition active:opacity-70 disabled:cursor-not-allowed">
        <div className="min-w-0 flex-1">
          <div className={cn("text-base font-semibold leading-snug", p.sold_out && "text-stone-400")}>{p.name}</div>
          {p.description && <p className="mt-0.5 line-clamp-2 text-sm leading-snug text-stone-500">{p.description}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn("tabular font-semibold", p.sold_out ? "text-stone-400" : "text-stone-900")}>{priceLabel(p)}</span>
            {p.sizes.length > 1 && !p.sold_out && <span className="text-xs text-stone-500">{p.sizes.map((s) => s.name).join(" / ")}</span>}
            {p.is_recommended && !p.sold_out && <span className="rounded-md bg-brand-50 px-1.5 py-0.5 text-xs font-medium text-brand-700">แนะนำ</span>}
            {low && <span className="text-xs font-medium text-amber-700">เหลือ {p.max_servings} ที่</span>}
            {p.sold_out && <span className="rounded-md bg-stone-100 px-1.5 py-0.5 text-xs font-medium text-stone-500">หมดชั่วคราว</span>}
          </div>
        </div>
        <div className={cn("relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-stone-100", p.sold_out && "opacity-50 grayscale")}>
          <ProductImage product={p} />
          {!p.sold_out && <AddBadge qty={inCart} />}
        </div>
      </button>
    </li>
  );
}

function PayOption({ active, onClick, icon, label, sub }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; sub: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn("flex w-full items-center gap-3 rounded-2xl border-2 p-3 text-left transition", active ? "border-brand-600 bg-brand-50/60" : "border-stone-200 hover:border-stone-300")}
    >
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", active ? "bg-brand-600 text-white" : "bg-stone-100 text-stone-600")}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        <span className="block text-xs text-stone-500">{sub}</span>
      </span>
      <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", active ? "border-brand-600" : "border-stone-300")}>
        {active && <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />}
      </span>
    </button>
  );
}
