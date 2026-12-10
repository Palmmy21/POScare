"use client";
import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, ListOrdered, Package, UtensilsCrossed, BarChart3, Settings, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { signOut } from "@/actions/auth";
import type { MemberRole } from "@/lib/types";

const ITEMS = [
  { href: "/pos", label: "ขายหน้าร้าน", icon: LayoutGrid, roles: ["owner", "manager", "cashier"] },
  { href: "/orders", label: "คิวออเดอร์", icon: ListOrdered, roles: ["owner", "manager", "cashier"] },
  { href: "/inventory", label: "คลังวัตถุดิบ", icon: Package, roles: ["owner", "manager", "cashier"] },
  { href: "/menu", label: "เมนู & สูตร", icon: UtensilsCrossed, roles: ["owner", "manager"] },
  { href: "/dashboard", label: "แดชบอร์ด", icon: BarChart3, roles: ["owner", "manager"] },
  { href: "/settings", label: "ตั้งค่า", icon: Settings, roles: ["owner", "manager"] },
];

export function StaffNav({ storeName, role, email, lowStock }: { storeName: string; role: MemberRole; email: string; lowStock: number }) {
  const path = usePathname();
  const navRef = useRef<HTMLElement>(null);
  // phones: the nav scrolls sideways — keep the current page's tab in view
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && el && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: el.offsetLeft - nav.clientWidth / 2 + el.clientWidth / 2 });
  }, [path]);
  return (
    <nav ref={navRef} className="no-print sticky top-0 z-30 flex shrink-0 items-center gap-1 overflow-x-auto border-b border-stone-200/80 bg-white/90 h-[60px] px-2 py-1 backdrop-blur md:h-dvh md:w-[88px] md:flex-col md:overflow-visible md:border-b-0 md:border-r md:px-2 md:py-4">
      <div className="mr-2 flex shrink-0 items-center gap-2 md:mb-3 md:mr-0 md:flex-col" title={`${storeName} · ${email}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="POS Care" width={36} height={36} className="h-9 w-9 shrink-0 rounded-xl bg-white shadow-soft ring-1 ring-stone-200/80" />
        <div className="hidden max-w-20 truncate text-[11px] font-semibold text-stone-700 sm:block">{storeName}</div>
      </div>
      {ITEMS.filter((i) => i.roles.includes(role)).map((item) => {
        const active = path === item.href || path.startsWith(item.href + "/");
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex shrink-0 flex-col items-center gap-0.5 rounded-xl px-1.5 py-0.5 text-[10px] font-medium transition md:w-full md:gap-1 md:px-3 md:py-2 md:text-[11px]",
              active ? "text-brand-700" : "text-stone-500 hover:text-stone-900",
            )}
          >
            <span className={cn("flex h-8 w-11 items-center justify-center rounded-xl transition md:h-9 md:w-12", active ? "bg-brand-50 ring-1 ring-brand-200/70" : "group-hover:bg-stone-100")}>
              <Icon className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
            </span>
            {item.label}
            {item.href === "/inventory" && lowStock > 0 && (
              <span className="absolute right-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{lowStock}</span>
            )}
          </Link>
        );
      })}
      <form action={signOut} className="ml-auto md:ml-0 md:mt-auto md:w-full">
        <button className="flex w-full flex-col items-center gap-0.5 rounded-xl px-3 py-2 text-[11px] text-stone-500 hover:bg-stone-100">
          <LogOut className="h-5 w-5" />
          ออก
        </button>
      </form>
    </nav>
  );
}
