"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Armchair, Banknote, ChefHat, ChevronUp, Minus, Plus, QrCode, Search, ShoppingBag, Star, Trash2, UserRound } from "lucide-react";
import { useCart } from "@/lib/cart";
import { cn, formatTHB } from "@/lib/utils";
import type { PublicMenu, PublicProduct, PublicSize } from "@/lib/types";
import { posCreateOrder } from "@/actions/orders";
import { callAction } from "@/lib/call-action";
import { ProductTile } from "@/components/menu/product-tile";
import { ModifierDialog } from "@/components/menu/modifier-dialog";
import { CategoryBar } from "@/components/menu/category-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PromptPayQR } from "@/components/promptpay-qr";
import { useToast } from "@/components/ui/toast";
import { TablePicker, type TableRef } from "@/components/staff/table-picker";
import { CustomerPicker, type CustomerRef } from "@/components/staff/customer-picker";

export default function PosScreen({
  menu,
  promptpayId,
  lowStock,
  tables,
  busyTables,
  initialTable,
}: {
  menu: PublicMenu;
  promptpayId: string | null;
  lowStock: { name: string; current_stock: number; unit: string }[];
  tables: TableRef[];
  busyTables: string[];
  initialTable: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const cart = useCart("poscare:pos-cart");
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [picking, setPicking] = useState<PublicProduct | null>(null);
  const [checkout, setCheckout] = useState<null | "CASH" | "PROMPTPAY">(null);
  const [cash, setCash] = useState("");
  const [tableId, setTableId] = useState<string | null>(initialTable && tables.some((t) => t.id === initialTable) ? initialTable : null);
  const [customer, setCustomer] = useState<CustomerRef | null>(null);
  // Re-sync when navigating to /pos?table=… while the screen is already mounted.
  const [seenInitial, setSeenInitial] = useState(initialTable);
  if (seenInitial !== initialTable) {
    setSeenInitial(initialTable);
    if (initialTable && tables.some((t) => t.id === initialTable)) setTableId(initialTable);
  }
  const [pickTable, setPickTable] = useState(false);
  const [pickCustomer, setPickCustomer] = useState(false);
  const tableName = tables.find((t) => t.id === tableId)?.name ?? null;
  const [busy, setBusy] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [receipt, setReceipt] = useState<{ order_number: string; total: number; change: number | null; later: boolean; table: string | null } | null>(null);

  const products = useMemo(() => {
    let list = cat === "all" ? menu.products : menu.products.filter((p) => p.category_id === cat);
    if (q.trim()) list = list.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
    return list;
  }, [cat, q, menu.products]);

  function tap(p: PublicProduct) {
    if (p.max_servings !== null && cart.qtyOf(p.id) >= p.max_servings) return toast(`${p.name}: วัตถุดิบเหลือพอแค่ ${p.max_servings} ที่`, "error");
    if (p.modifier_groups.length || p.sizes.length) setPicking(p);
    else cart.add(p);
  }

  function remainingFor(p: PublicProduct | null, s: PublicSize | null) {
    if (!p) return 0;
    const max = s ? s.max_servings : p.max_servings;
    return max == null ? 99 : Math.max(0, max - (s ? cart.qtyOfSize(s.id) : cart.qtyOf(p.id)));
  }

  const cashNum = Number(cash || 0);
  const change = cashNum - cart.total;
  const quickCash = Array.from(new Set([cart.total, ...[100, 500, 1000].map((b) => Math.ceil(cart.total / b) * b)])).filter((v) => v >= cart.total).slice(0, 4);

  async function pay(method: "CASH" | "PROMPTPAY" | "LATER") {
    setBusy(true);
    const later = method === "LATER";
    const res = await callAction(() => posCreateOrder({
      items: cart.toItems(),
      payment_method: later ? null : method,
      pay_later: later,
      cash_received: method === "CASH" ? cashNum || cart.total : null,
      table_id: tableId,
      customer,
    }));
    setBusy(false);
    if (!res.ok) return toast(res.error, "error");
    setReceipt({ order_number: res.data.order_number, total: Number(res.data.total_amount), change: res.data.change_amount, later, table: tableName });
    setCheckout(null);
    setCartOpen(false);
    setCash("");
    setTableId(null);
    setCustomer(null);
    cart.clear();
    router.refresh(); // refresh stock-based availability
  }

  const billContext = (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" onClick={() => setPickTable(true)} className={cn("flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm", tableId ? "border-brand-300 bg-brand-50 text-brand-900" : "border-stone-200 bg-white text-stone-600")}>
        <Armchair className="h-4 w-4 shrink-0" />
        <span className="min-w-0">
          <span className="block text-[11px] leading-tight text-stone-500">โต๊ะ</span>
          <span className="block truncate font-semibold leading-tight">{tableName ?? "กลับบ้าน"}</span>
        </span>
      </button>
      <button type="button" onClick={() => setPickCustomer(true)} className={cn("flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm", customer ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-stone-200 bg-white text-stone-600")}>
        {customer ? <Star className="h-4 w-4 shrink-0" /> : <UserRound className="h-4 w-4 shrink-0" />}
        <span className="min-w-0">
          <span className="block text-[11px] leading-tight text-stone-500">ลูกค้า</span>
          <span className="block truncate font-semibold leading-tight">{customer ? customer.name || customer.phone : "ไม่ระบุ"}</span>
        </span>
      </button>
    </div>
  );

  const cartLines = (
    <>
      {cart.lines.length === 0 && <p className="py-10 text-center text-stone-400">แตะเมนูเพื่อเพิ่มลงบิล</p>}
      {cart.lines.map((l) => (
        <div key={l.key} className="flex items-center gap-2 rounded-xl bg-stone-50 p-2 ring-1 ring-stone-100">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 truncate font-medium">
              <span className="truncate">{l.name}</span>
              {l.size_name && <span className="shrink-0 rounded-md bg-stone-200/70 px-1.5 text-xs font-semibold text-stone-700">{l.size_name}</span>}
            </div>
            {(l.modifiers.length > 0 || l.note) && (
              <div className="truncate text-xs text-stone-500">{[...l.modifiers.map((m) => m.name), l.note].filter(Boolean).join(" · ")}</div>
            )}
            <div className="tabular text-sm font-semibold text-brand-700">{formatTHB(l.unit_price * l.quantity)}</div>
          </div>
          <button type="button" aria-label="ลด" className="flex h-9 w-9 items-center justify-center rounded-full bg-white ring-1 ring-stone-200 active:bg-stone-100" onClick={() => cart.setQty(l.key, l.quantity - 1)}>
            <Minus className="h-4 w-4" />
          </button>
          <span className="tabular w-6 text-center text-lg font-bold">{l.quantity}</span>
          <button type="button" aria-label="เพิ่ม" className="flex h-9 w-9 items-center justify-center rounded-full bg-white ring-1 ring-stone-200 active:bg-stone-100" onClick={() => cart.setQty(l.key, l.quantity + 1)}>
            <Plus className="h-4 w-4" />
          </button>
        </div>
      ))}
    </>
  );

  const payButtons = (size: "lg" | "xl") => (
    <div className="grid grid-cols-2 gap-2">
      <Button size="md" variant="outline" className="col-span-2 h-11" disabled={!cart.count || busy} onClick={() => pay("LATER")}>
        <ChefHat className="h-5 w-5" /> ส่งครัว · จ่ายทีหลัง{tableName ? ` (${tableName})` : ""}
      </Button>
      <Button size={size} variant="success" disabled={!cart.count} onClick={() => { setCartOpen(false); setCheckout("CASH"); }}>
        <Banknote className="h-5 w-5" /> เงินสด
      </Button>
      <Button size={size} disabled={!cart.count || !promptpayId} onClick={() => { setCartOpen(false); setCheckout("PROMPTPAY"); }} title={!promptpayId ? "ตั้งค่า PromptPay ในหน้า ตั้งค่า" : ""}>
        <QrCode className="h-5 w-5" /> PromptPay
      </Button>
    </div>
  );

  return (
    <div className="flex h-full flex-col lg:flex-row">
      {/* product grid */}
      <section className="relative flex min-h-0 flex-1 flex-col">
        <div className="space-y-2 border-b border-stone-200/80 bg-stone-100 p-2.5 sm:space-y-3 sm:p-3">
          {lowStock.length > 0 && (
            <Link href="/inventory" className="flex items-center gap-2 rounded-xl bg-amber-100 px-3 py-1.5 text-xs text-amber-900 sm:py-2 sm:text-sm">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="truncate">
                สต็อกใกล้หมด: {lowStock.slice(0, 4).map((i) => `${i.name} (${Math.round(i.current_stock)}${i.unit})`).join(", ")}
                {lowStock.length > 4 && ` และอีก ${lowStock.length - 4} รายการ`}
              </span>
            </Link>
          )}
          <div className="flex gap-2">
            <div className="relative w-32 shrink-0 sm:w-48">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <Input className="h-10 pl-9" placeholder="ค้นหาเมนู" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <CategoryBar categories={menu.categories} active={cat} onChange={setCat} className="flex-1" />
          </div>
        </div>
        <div className="grid flex-1 auto-rows-min grid-cols-2 gap-2.5 overflow-y-auto p-2.5 pb-24 sm:grid-cols-3 sm:gap-3 sm:p-3 lg:pb-3 xl:grid-cols-4 2xl:grid-cols-5">
          {products.map((p) => (
            <ProductTile key={p.id} product={p} onClick={() => tap(p)} inCart={cart.qtyOf(p.id)} />
          ))}
          {menu.products.length === 0 && (
            <div className="col-span-full py-16 text-center text-stone-500">
              ยังไม่มีเมนู —{" "}
              <Link href="/menu" className="text-brand-700 underline">
                เพิ่มเมนูแรก
              </Link>
            </div>
          )}
        </div>

        {/* mobile / tablet: compact bill bar */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-2.5 lg:hidden">
          <div className="pointer-events-auto flex items-center gap-2 rounded-2xl bg-stone-900 p-1.5 pl-3 text-white shadow-float">
            <button type="button" onClick={() => setCartOpen(true)} className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left">
              <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10">
                <ShoppingBag className="h-5 w-5" />
                {cart.count > 0 && (
                  <span className="tabular absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[11px] font-bold">{cart.count}</span>
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[11px] text-white/60">{cart.count ? `ดูบิล · ${cart.lines.length} รายการ` : "บิลว่าง"}{tableName ? ` · ${tableName}` : ""}</span>
                <span className="tabular block text-lg font-bold leading-tight">{formatTHB(cart.total)}</span>
              </span>
              {cart.count > 0 && <ChevronUp className="ml-auto h-5 w-5 shrink-0 text-white/50" />}
            </button>
            <Button size="lg" className="h-12 shrink-0 rounded-xl px-5" disabled={!cart.count} onClick={() => setCartOpen(true)}>
              ชำระเงิน
            </Button>
          </div>
        </div>
      </section>

      {/* desktop: cart side panel */}
      <aside className="hidden w-[380px] shrink-0 flex-col border-l border-stone-200 bg-white lg:flex">
        <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
          <div className="text-lg font-bold tracking-tight">บิลปัจจุบัน</div>
          {cart.count > 0 && (
            <button type="button" onClick={cart.clear} className="flex items-center gap-1 text-sm text-red-600">
              <Trash2 className="h-4 w-4" /> ล้าง
            </button>
          )}
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto p-3">{cartLines}</div>
        <div className="space-y-3 border-t border-stone-100 p-4">
          {billContext}
          <div className="flex items-end justify-between">
            <span className="text-stone-500">รวม {cart.count} รายการ</span>
            <span className="tabular text-3xl font-bold">{formatTHB(cart.total)}</span>
          </div>
          {payButtons("xl")}
        </div>
      </aside>

      {/* mobile: bill sheet */}
      <Modal
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        title={
          <span className="flex items-center gap-3">
            บิลปัจจุบัน
            {cart.count > 0 && (
              <button type="button" onClick={() => { cart.clear(); setCartOpen(false); }} className="flex items-center gap-1 text-sm font-medium text-red-600">
                <Trash2 className="h-4 w-4" /> ล้าง
              </button>
            )}
          </span>
        }
        footer={
          <div className="space-y-3">
            {billContext}
            <div className="flex items-end justify-between">
              <span className="text-sm text-stone-500">รวม {cart.count} ชิ้น</span>
              <span className="tabular text-2xl font-bold">{formatTHB(cart.total)}</span>
            </div>
            {payButtons("lg")}
          </div>
        }
      >
        <div className="space-y-2">{cartLines}</div>
      </Modal>

      <ModifierDialog
        product={picking}
        onClose={() => setPicking(null)}
        remaining={(s) => remainingFor(picking, s)}
        onAdd={(size, mods, note, qty) => {
          cart.add(picking!, size, mods, note, qty);
          setPicking(null);
        }}
      />

      <Modal
        open={checkout === "CASH"}
        onClose={() => setCheckout(null)}
        title="รับเงินสด"
        footer={
          <Button size="xl" variant="success" className="w-full" disabled={busy || (!!cash && change < 0)} onClick={() => pay("CASH")}>
            {busy ? "กำลังบันทึก…" : "ยืนยันรับเงิน & ส่งเข้าครัว"}
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="flex justify-between text-lg">
            <span>ยอดที่ต้องชำระ</span>
            <b className="text-2xl">{formatTHB(cart.total)}</b>
          </div>
          <Input inputMode="decimal" className="h-16 text-center text-3xl font-bold" placeholder="รับเงินมา" value={cash} onChange={(e) => setCash(e.target.value.replace(/[^0-9.]/g, ""))} />
          <div className="grid grid-cols-4 gap-2">
            {quickCash.map((v) => (
              <Button key={v} variant="outline" size="lg" onClick={() => setCash(String(v))}>
                {v === cart.total ? "พอดี" : v}
              </Button>
            ))}
          </div>
          <div className={cn("rounded-2xl p-4 text-center", cash && change < 0 ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800")}>
            <div className="text-sm">เงินทอน</div>
            <div className="text-4xl font-black">{cash ? (change < 0 ? `ขาด ${formatTHB(-change)}` : formatTHB(change)) : formatTHB(0)}</div>
          </div>
        </div>
      </Modal>

      <Modal open={checkout === "PROMPTPAY"} onClose={() => setCheckout(null)} title="ให้ลูกค้าสแกนจ่าย">
        {promptpayId && <PromptPayQR promptpayId={promptpayId} amount={cart.total} size={260} />}
        <Button size="xl" className="mt-4 w-full" disabled={busy} onClick={() => pay("PROMPTPAY")}>
          {busy ? "กำลังบันทึก…" : "ตรวจสลิปแล้ว · ยืนยันยอดโอน"}
        </Button>
      </Modal>

      <TablePicker open={pickTable} onClose={() => setPickTable(false)} tables={tables} value={tableId} onChange={setTableId} busyIds={busyTables} />
      <CustomerPicker open={pickCustomer} onClose={() => setPickCustomer(false)} value={customer} onChange={setCustomer} />

      <Modal open={!!receipt} onClose={() => setReceipt(null)} title="บันทึกออเดอร์แล้ว">
        {receipt && (
          <div className="space-y-3 text-center">
            <div className="text-6xl font-black">#{receipt.order_number}</div>
            <div className="text-stone-500">ยอด {formatTHB(receipt.total)} · ส่งเข้าคิวครัวแล้ว{receipt.table ? ` · ${receipt.table}` : ""}</div>
            {receipt.later && <div className="rounded-2xl bg-amber-50 p-3 text-sm font-medium text-amber-900">ยังไม่ชำระเงิน — เก็บเงินได้ที่หน้า “ผังโต๊ะ” หรือ “คิวออเดอร์”</div>}
            {receipt.change != null && (
              <div className="rounded-2xl bg-emerald-50 p-4 text-emerald-800">
                <div className="text-sm">ทอนเงิน</div>
                <div className="text-5xl font-black">{formatTHB(receipt.change)}</div>
              </div>
            )}
            <Button size="lg" className="w-full" onClick={() => setReceipt(null)}>
              บิลถัดไป
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
