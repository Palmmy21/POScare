"use client";
import { useRef } from "react";
import { Check, ImagePlus, MapPin, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { brandScale, onColor, pageBackground, readablePrimary, themeVars, THEME_PRESETS, type StoreTheme } from "@/lib/theme";
import { Segmented } from "@/components/ui/card";

export function brandStyle(theme: StoreTheme): React.CSSProperties {
  return themeVars(theme) as React.CSSProperties;
}

export function ThemePicker({
  theme, onChange, logoSrc, onLogoFile, onLogoRemove, logoBusy,
}: {
  theme: StoreTheme;
  onChange: (t: StoreTheme) => void;
  logoSrc: string | null;
  onLogoFile: (f: File) => void;
  onLogoRemove: () => void;
  logoBusy?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const isPreset = THEME_PRESETS.some((p) => p.color === theme.primary);
  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 text-sm font-medium text-stone-700">ชุดสีหลัก</div>
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-6">
          {THEME_PRESETS.map((p) => {
            const on = theme.primary === p.color;
            return (
              <button
                key={p.color}
                type="button"
                onClick={() => onChange({ ...theme, primary: p.color })}
                className={cn("group flex flex-col items-center gap-1 rounded-xl p-1.5 text-[11px] leading-tight text-stone-600 transition hover:bg-stone-50", on && "bg-stone-100 text-stone-900")}
                title={p.name}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full shadow-soft ring-2 ring-white" style={{ background: p.color, boxShadow: on ? `0 0 0 3px ${p.color}55` : undefined }}>
                  {on && <Check className="h-5 w-5" style={{ color: onColor(p.color) }} />}
                </span>
                <span className="line-clamp-1 text-center">{p.name}</span>
              </button>
            );
          })}
          <label className={cn("flex cursor-pointer flex-col items-center gap-1 rounded-xl p-1.5 text-[11px] text-stone-600 hover:bg-stone-50", !isPreset && "bg-stone-100 text-stone-900")} title="เลือกสีเอง">
            <span className="relative flex h-10 w-10 items-center justify-center rounded-full ring-2 ring-white" style={{ background: isPreset ? "conic-gradient(#ef4444,#f59e0b,#22c55e,#06b6d4,#6366f1,#ec4899,#ef4444)" : theme.primary }}>
              {isPreset ? <Plus className="h-5 w-5 text-white drop-shadow" /> : <Check className="h-5 w-5" style={{ color: onColor(theme.primary) }} />}
              <input type="color" value={theme.primary} onChange={(e) => onChange({ ...theme, primary: e.target.value.toLowerCase() })} className="absolute inset-0 cursor-pointer opacity-0" aria-label="เลือกสีเอง" />
            </span>
            สีเอง
          </label>
        </div>
      </div>

      <div className="grid gap-4">
        <div>
          <div className="mb-2 text-sm font-medium text-stone-700">พื้นหลัง</div>
          <Segmented className="w-full" value={theme.bg} onChange={(v) => onChange({ ...theme, bg: v })} options={[["white", "เรียบ"], ["warm", "ครีม"], ["tint", "อ่อนตามสี"]] as const} />
        </div>
        <div>
          <div className="mb-2 text-sm font-medium text-stone-700">หัวร้าน</div>
          <Segmented className="w-full" value={theme.header} onChange={(v) => onChange({ ...theme, header: v })} options={[["solid", "สีพื้น"], ["gradient", "ไล่เฉด"]] as const} />
        </div>
      </div>

      <div>
        <div className="mb-2 text-sm font-medium text-stone-700">โลโก้ร้าน</div>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onLogoFile(f); e.target.value = ""; }} />
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={logoBusy}
            className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-stone-300 bg-[repeating-conic-gradient(#f5f5f4_0_25%,#fff_0_50%)] bg-[length:16px_16px] text-stone-400 transition hover:border-brand-400"
            aria-label="อัปโหลดโลโก้"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logoSrc ? <img src={logoSrc} alt="" className="h-full w-full object-contain p-1" /> : <ImagePlus className="h-7 w-7" />}
          </button>
          <div className="min-w-0 text-sm text-stone-500">
            <p>PNG พื้นหลังโปร่งใสจะสวยที่สุด ระบบย่อขนาดให้อัตโนมัติ</p>
            <div className="mt-1.5 flex gap-3">
              <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => fileRef.current?.click()}>{logoBusy ? "กำลังอัปโหลด…" : logoSrc ? "เปลี่ยนรูป" : "เลือกรูป"}</button>
              {logoSrc && (
                <button type="button" className="inline-flex items-center gap-1 text-red-600 hover:underline" onClick={onLogoRemove}>
                  <Trash2 className="h-3.5 w-3.5" /> ลบ
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Small mock of the customer menu page, rendered with the chosen theme. */
export function PhonePreview({ theme, name, logoSrc }: { theme: StoreTheme; name: string; logoSrc: string | null }) {
  const primary = readablePrimary(theme.primary);
  const s = brandScale(primary);
  const fg = "#ffffff";
  const header = theme.header === "gradient" ? `linear-gradient(135deg, ${s["--color-brand-500"]}, ${s["--color-brand-800"]})` : primary;
  const initial = [...(name || "ร้าน").replace(/^[เแโใไ]/, "")][0];
  return (
    <div className="mx-auto w-[230px] rounded-[34px] border-[6px] border-stone-900 bg-stone-900 shadow-float">
      <div className="overflow-hidden rounded-[28px]" style={{ background: pageBackground(theme) }}>
        <div className="px-4 pb-6 pt-5" style={{ background: header, color: fg }}>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white text-sm font-bold" style={{ color: s["--color-brand-700"] }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {logoSrc ? <img src={logoSrc} alt="" className="h-full w-full object-contain p-0.5" /> : initial}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold">{name || "ชื่อร้านของคุณ"}</div>
              <div className="text-[10px] opacity-80">เลือกเมนู สั่ง และชำระเงินได้จากโต๊ะ</div>
            </div>
          </div>
          <span className="mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px]" style={{ background: "rgb(255 255 255 / .18)" }}>
            <MapPin className="h-2.5 w-2.5" /> โต๊ะ 3
          </span>
        </div>
        <div className="-mt-3 rounded-t-2xl bg-white px-3 pb-3 pt-3">
          <div className="mb-2 flex gap-3 text-[10px] font-semibold">
            <span style={{ color: s["--color-brand-700"], borderBottom: `2px solid ${primary}` }}>แนะนำ</span>
            <span className="text-stone-400">ไก่ทอด</span>
            <span className="text-stone-400">เครื่องดื่ม</span>
          </div>
          {["ไก่ทอดกรอบ", "ข้าวไก่เทอริยากิ", "ชาไทยเย็น"].map((n, i) => (
            <div key={n} className="flex items-center gap-2 border-b border-stone-100 py-1.5 last:border-0">
              <div className="h-9 w-9 rounded-lg" style={{ background: s[`--color-brand-${[100, 200, 50][i]}`] }} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-medium text-stone-800">{n}</div>
                <div className="text-[10px] font-semibold text-stone-600">฿{[59, 79, 35][i]}</div>
              </div>
              <span className="flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold" style={{ background: primary, color: fg }}>+</span>
            </div>
          ))}
          <div className="mt-2 rounded-xl py-1.5 text-center text-[11px] font-semibold" style={{ background: primary, color: fg }}>ดูตะกร้า · ฿138</div>
        </div>
      </div>
    </div>
  );
}
