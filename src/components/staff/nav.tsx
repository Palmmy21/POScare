"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutGrid, ListOrdered, Package, UtensilsCrossed, BarChart3, Settings, LogOut, Armchair, Users, Wallet, Menu as MenuIcon,
  BellRing, Bell, BellOff, Check, ChevronRight, Palette } from "lucide-react";
import { cn, formatTHB, formatTime } from "@/lib/utils";
import { signOut } from "@/actions/auth";
import { ackOrders } from "@/actions/tables";
import type { MemberRole } from "@/lib/types";
import { Modal } from "@/components/ui/modal";
import { PulseProvider, usePulse } from "./pulse";

type Item = { href: string; label: string; short?: string; icon: typeof LayoutGrid; manager?: boolean };
const ITEMS: Item[] = [
  { href: "/pos", label: "ขายหน้าร้าน", short: "ขาย", icon: LayoutGrid },
  { href: "/tables", label: "ผังโต๊ะ", short: "โต๊ะ", icon: Armchair },
  { href: "/orders", label: "คิวออเดอร์", short: "ออเดอร์", icon: ListOrdered },
  { href: "/inventory", label: "คลังวัตถุดิบ", short: "คลัง", icon: Package },
  { href: "/customers", label: "ลูกค้า CRM", icon: Users },
  { href: "/menu", label: "เมนู & สูตร", icon: UtensilsCrossed, manager: true },
  { href: "/finance", label: "กำไร-ขาดทุน", icon: Wallet, manager: true },
  { href: "/dashboard", label: "แดชบอร์ด", icon: BarChart3, manager: true },
  { href: "/branding", label: "แบรนด์ & QR", icon: Palette, manager: true },
  { href: "/settings", label: "ตั้งค่า", icon: Settings, manager: true },
];
const PRIMARY = ["/pos", "/tables", "/orders", "/inventory"];

const isActive = (path: string, href: string) => path === href || path.startsWith(href + "/");

function useBadges() {
  const { pulse } = usePulse();
  return (href: string): { n: number; alarm?: boolean } | null => {
    if (href === "/tables" && pulse.unseen.length) return { n: pulse.unseen.length, alarm: true };
    if (href === "/orders" && pulse.unseen.length) return { n: pulse.unseen.length, alarm: true };
    if (href === "/orders" && pulse.pending_payment) return { n: pulse.pending_payment };
    if (href === "/inventory" && pulse.low_stock) return { n: pulse.low_stock };
    return null;
  };
}

function CountBadge({ n, alarm, className }: { n: number; alarm?: boolean; className?: string }) {
  return (
    <span className={cn("absolute flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ring-2 ring-white", alarm ? "bg-red-600" : "bg-stone-800", className)}>
      {alarm && <span className="absolute inset-0 animate-ping-slow rounded-full bg-red-500/70" />}
      <span className="relative">{n > 99 ? "99+" : n}</span>
    </span>
  );
}

export function StaffShell({ storeName, role, email, children }: { storeName: string; role: MemberRole; email: string; children: React.ReactNode }) {
  return (
    <PulseProvider>
      <Shell storeName={storeName} role={role} email={email}>
        {children}
      </Shell>
    </PulseProvider>
  );
}

function Shell({ storeName, role, email, children }: { storeName: string; role: MemberRole; email: string; children: React.ReactNode }) {
  const path = usePathname();
  const badge = useBadges();
  const [more, setMore] = useState(false);
  const items = ITEMS.filter((i) => !i.manager || role !== "cashier");
  const secondary = items.filter((i) => !PRIMARY.includes(i.href));
  const moreActive = secondary.some((i) => isActive(path, i.href));
  const moreBadge = secondary.reduce((a, i) => a + (badge(i.href)?.n ?? 0), 0);

  return (
    <div className="flex h-dvh flex-col bg-stone-100 md:flex-row">
      {/* ---------- desktop / tablet sidebar ---------- */}
      <nav className="no-print hidden w-[92px] shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-stone-200/80 bg-white px-2 py-3 no-scrollbar md:flex">
        <div className="mb-2 flex flex-col items-center gap-1" title={`${storeName} · ${email}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="POS Care" width={44} height={44} className="h-11 w-11 object-contain" />
          <div className="max-w-[80px] truncate text-[11px] font-semibold text-stone-700">{storeName}</div>
        </div>
        {items.map((item) => {
          const active = isActive(path, item.href);
          const Icon = item.icon;
          const b = badge(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch
              aria-current={active ? "page" : undefined}
              className={cn("group relative flex w-full flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-center text-[11px] font-medium leading-tight transition", active ? "text-brand-700" : "text-stone-500 hover:text-stone-900")}
            >
              <span className={cn("relative flex h-9 w-12 items-center justify-center rounded-xl transition", active ? "bg-brand-50 ring-1 ring-brand-200/70" : "group-hover:bg-stone-100")}>
                <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
                {b && <CountBadge n={b.n} alarm={b.alarm} className="-right-1.5 -top-1.5" />}
              </span>
              {item.label}
            </Link>
          );
        })}
        <form action={signOut} className="mt-auto w-full pt-2">
          <button className="flex w-full flex-col items-center gap-0.5 rounded-xl px-2 py-2 text-[11px] text-stone-500 hover:bg-stone-100">
            <LogOut className="h-5 w-5" />
            ออกจากระบบ
          </button>
        </form>
      </nav>

      {/* ---------- phone top bar ---------- */}
      <header className="no-print flex h-[52px] shrink-0 items-center gap-2 border-b border-stone-200/80 bg-white/95 px-3 backdrop-blur md:hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="POS Care" width={32} height={32} className="h-8 w-8 object-contain" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold leading-tight">{storeName}</div>
          <div className="truncate text-[11px] leading-tight text-stone-500">{items.find((i) => isActive(path, i.href))?.label ?? "POS Care"}</div>
        </div>
        <BellButton />
      </header>

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <AlertBanner />
        <main id="main" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {children}
        </main>
      </div>

      {/* ---------- phone bottom tabs ---------- */}
      <nav className="no-print pb-safe shrink-0 border-t border-stone-200/80 bg-white/95 backdrop-blur md:hidden">
        <div className="grid h-[60px] grid-cols-5">
          {items
            .filter((i) => PRIMARY.includes(i.href))
            .map((item) => {
              const active = isActive(path, item.href);
              const Icon = item.icon;
              const b = badge(item.href);
              return (
                <Link key={item.href} href={item.href} prefetch aria-current={active ? "page" : undefined} className={cn("relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active ? "text-brand-700" : "text-stone-500")}>
                  <span className={cn("relative flex h-7 w-12 items-center justify-center rounded-full transition", active && "bg-brand-50")}>
                    <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.3 : 1.8} />
                    {b && <CountBadge n={b.n} alarm={b.alarm} className="-top-1 right-0.5" />}
                  </span>
                  {item.short ?? item.label}
                </Link>
              );
            })}
          <button onClick={() => setMore(true)} className={cn("relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium", moreActive ? "text-brand-700" : "text-stone-500")}>
            <span className={cn("relative flex h-7 w-12 items-center justify-center rounded-full", moreActive && "bg-brand-50")}>
              <MenuIcon className="h-[22px] w-[22px]" />
              {moreBadge > 0 && <CountBadge n={moreBadge} className="-top-1 right-0.5" />}
            </span>
            เพิ่มเติม
          </button>
        </div>
      </nav>

      <Modal open={more} onClose={() => setMore(false)} title="เมนูทั้งหมด">
        <div className="grid grid-cols-3 gap-2 pb-2">
          {items.map((item) => {
            const Icon = item.icon;
            const active = isActive(path, item.href);
            const b = badge(item.href);
            return (
              <Link key={item.href} href={item.href} onClick={() => setMore(false)} className={cn("relative flex flex-col items-center gap-2 rounded-2xl border p-3 text-center text-[13px] font-medium", active ? "border-brand-300 bg-brand-50 text-brand-800" : "border-stone-200 bg-white text-stone-700 active:bg-stone-50")}>
                <Icon className="h-6 w-6" strokeWidth={1.8} />
                {item.label}
                {b && <CountBadge n={b.n} alarm={b.alarm} className="right-2 top-2" />}
              </Link>
            );
          })}
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl bg-stone-50 p-3 text-sm">
          <div className="min-w-0">
            <div className="truncate font-semibold">{storeName}</div>
            <div className="truncate text-xs text-stone-500">{email}</div>
          </div>
          <form action={signOut}>
            <button className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 font-medium text-stone-700">
              <LogOut className="h-4 w-4" /> ออก
            </button>
          </form>
        </div>
      </Modal>
    </div>
  );
}

/** Bell in the phone header: sound / notification permission, plus the unseen count. */
function BellButton() {
  const { pulse, sound, setSound, notify, askNotify } = usePulse();
  const [open, setOpen] = useState(false);
  const n = pulse.unseen.length;
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="การแจ้งเตือน" className={cn("relative flex h-10 w-10 items-center justify-center rounded-xl", n ? "text-red-600" : "text-stone-600 active:bg-stone-100")}>
        {n ? <BellRing className="h-5 w-5 animate-ring" /> : sound ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
        {n > 0 && <CountBadge n={n} alarm className="right-0.5 top-0.5" />}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="การแจ้งเตือน">
        <NotifySettings sound={sound} setSound={setSound} notify={notify} askNotify={askNotify} />
      </Modal>
    </>
  );
}

export function NotifySettings({ sound, setSound, notify, askNotify }: { sound: boolean; setSound: (v: boolean) => void; notify: string; askNotify: () => void }) {
  return (
    <div className="space-y-2 pb-2">
      <button onClick={() => setSound(!sound)} className="flex w-full items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3 text-left">
        {sound ? <Bell className="h-5 w-5 text-emerald-600" /> : <BellOff className="h-5 w-5 text-stone-400" />}
        <div className="flex-1">
          <div className="font-semibold">เสียงเตือนออเดอร์ใหม่</div>
          <div className="text-xs text-stone-500">{sound ? "เปิดอยู่ · แตะเพื่อปิด" : "ปิดอยู่ · แตะเพื่อเปิด (จะเล่นเสียงทดสอบ)"}</div>
        </div>
      </button>
      <button onClick={askNotify} disabled={notify === "granted" || notify === "unsupported" || notify === "ios-install"} className="flex w-full items-center gap-3 rounded-2xl border border-stone-200 bg-white p-3 text-left disabled:opacity-70">
        <BellRing className={cn("h-5 w-5", notify === "granted" ? "text-emerald-600" : "text-stone-400")} />
        <div className="flex-1">
          <div className="font-semibold">แจ้งเตือนบนเครื่อง</div>
          <div className="text-xs text-stone-500">
            {notify === "granted" ? "อนุญาตแล้ว · เด้งเตือนแม้สลับไปแอปอื่น" : notify === "denied" ? "ถูกบล็อกไว้ · เปิดได้ในการตั้งค่าเบราว์เซอร์" : notify === "unsupported" ? "เบราว์เซอร์นี้ไม่รองรับ (ยังมีเสียงและแถบแดงเตือน)" : notify === "ios-install" ? "iPhone ต้องติดตั้งเป็นแอปก่อน (ดูวิธีด้านล่าง)" : "แตะเพื่ออนุญาต"}
          </div>
        </div>
      </button>
      {notify === "ios-install" && (
        <div className="rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">
          <div className="mb-1 font-semibold">เปิดแจ้งเตือนบน iPhone / iPad</div>
          <ol className="list-decimal space-y-0.5 pl-5">
            <li>กดปุ่ม <b>แชร์</b> (สี่เหลี่ยมมีลูกศรขึ้น) ใน Safari</li>
            <li>เลือก <b>เพิ่มไปยังหน้าจอโฮม</b></li>
            <li>เปิด POS Care จากไอคอนบนหน้าจอโฮม แล้วกลับมากดเปิดแจ้งเตือนที่นี่</li>
          </ol>
          <p className="mt-1 text-xs text-sky-800">ต้องเป็น iOS 16.4 ขึ้นไป</p>
        </div>
      )}
    </div>
  );
}

/** Red flashing strip across every staff page while customer orders are waiting to be acknowledged. */
function AlertBanner() {
  const { pulse, refresh } = usePulse();
  const router = useRouter();
  const path = usePathname();
  const [busy, setBusy] = useState(false);
  const list = pulse.unseen;
  if (!list.length) return null;
  const tables = [...new Set(list.map((o) => o.table_label ?? "ไม่ระบุโต๊ะ"))];
  const total = list.reduce((a, o) => a + Number(o.total_amount), 0);

  async function ack() {
    setBusy(true);
    await ackOrders(list.map((o) => o.id));
    await refresh();
    setBusy(false);
  }

  return (
    <div role="alert" className="no-print z-20 flex shrink-0 animate-alarm items-center gap-3 bg-red-600 px-3 py-2 text-white shadow-lift">
      <BellRing className="h-6 w-6 shrink-0 animate-ring" />
      <button className="min-w-0 flex-1 text-left" onClick={() => {
          // already on the queue: jump to the first new card instead of leaving the page
          if (path === "/orders") document.querySelector("[data-unseen]")?.scrollIntoView({ behavior: "smooth", block: "start" });
          else router.push(path === "/tables" ? "/orders" : "/tables");
        }}>
        <div className="text-[15px] font-bold leading-tight">
          ออเดอร์ใหม่ {list.length} รายการ <span className="font-medium opacity-90">· {formatTHB(total)}</span>
        </div>
        <div className="truncate text-xs leading-tight opacity-95">
          {tables.join(" · ")} · ล่าสุด {formatTime(list[list.length - 1].created_at)}
          <ChevronRight className="ml-0.5 inline h-3.5 w-3.5" />
        </div>
      </button>
      <button onClick={ack} disabled={busy} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-white px-3 text-sm font-bold text-red-700 shadow-soft active:scale-95 disabled:opacity-60">
        <Check className="h-4 w-4" /> รับออเดอร์
      </button>
    </div>
  );
}
