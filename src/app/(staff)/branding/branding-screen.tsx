"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Download, ExternalLink, Loader2, Printer, Save } from "lucide-react";
import { saveBranding } from "@/actions/settings";
import { uploadImage } from "@/actions/menu";
import { compressToWebp } from "@/lib/image";
import { cn } from "@/lib/utils";
import { QR_HEADLINES, THEME_PRESETS, type QrDesign, type QrPattern, type StoreTheme } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, Switch } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { PhonePreview, ThemePicker } from "@/components/branding/theme-picker";
import { DecoratedQR, downloadSvgAsPng, toDataUrl } from "@/components/branding/decorated-qr";

const PATTERNS: { id: QrPattern; label: string }[] = [
  { id: "dots", label: "จุด" },
  { id: "stripes", label: "ริ้ว" },
  { id: "checker", label: "ตาราง" },
  { id: "zigzag", label: "ซิกแซก" },
  { id: "confetti", label: "ปาร์ตี้" },
  { id: "logo", label: "โลโก้" },
  { id: "none", label: "เรียบ" },
];

export default function BrandingScreen({
  store, menuUrl, initialTheme, initialLogo, initialQr, tables, focusTable,
}: {
  store: { name: string; slug: string };
  menuUrl: string;
  initialTheme: StoreTheme;
  initialLogo: string | null;
  initialQr: QrDesign;
  tables: { id: string; name: string; zone: string | null }[];
  focusTable: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [theme, setTheme] = useState(initialTheme);
  const [logoUrl, setLogoUrl] = useState(initialLogo);
  const [logoData, setLogoData] = useState<string | null>(null);
  const [logoBusy, setLogoBusy] = useState(false);
  const [qr, setQr] = useState(initialQr);
  // printed cards: tables from the floor plan (QR carries the table id) + free labels such as "กลับบ้าน"
  const [picked, setPicked] = useState<Set<string>>(() => new Set(focusTable ? [focusTable] : tables.map((t) => t.id)));
  const [extras, setExtras] = useState(focusTable ? "" : "กลับบ้าน");
  const cards = useMemo(() => {
    const fromTables = tables.filter((t) => picked.has(t.id)).map((t) => ({ key: t.id, label: t.name, t: t.id }));
    const fromExtras = [...new Set(extras.split("\n").map((x) => x.trim()).filter(Boolean))].slice(0, 20).map((x) => ({ key: `x:${x}`, label: x, t: x }));
    return [...fromTables, ...fromExtras];
  }, [tables, picked, extras]);
  const zones = useMemo(() => [...new Set(tables.map((t) => t.zone || "ไม่ระบุโซน"))], [tables]);
  const [previewKey, setPreviewKey] = useState(cards[0]?.key ?? "");
  const [saving, setSaving] = useState(false);
  const previewRef = useRef<SVGSVGElement>(null);
  const dirty =
    JSON.stringify(theme) !== JSON.stringify(initialTheme) || logoUrl !== initialLogo || JSON.stringify(qr) !== JSON.stringify(initialQr);

  // the logo is inlined as a data: URL so it survives PNG export and printing
  useEffect(() => {
    let alive = true;
    if (!logoUrl) { setLogoData(null); return; }
    toDataUrl(logoUrl).then((d) => alive && setLogoData(d)).catch(() => alive && setLogoData(null));
    return () => { alive = false; };
  }, [logoUrl]);

  const preview = cards.find((c) => c.key === previewKey) ?? cards[0] ?? null;
  const label = preview?.label ?? null;
  const qrUrl = (t: string | null | undefined) => (t ? `${menuUrl}?t=${encodeURIComponent(t)}` : menuUrl);
  const togglePick = (ids: string[], on: boolean) =>
    setPicked((p) => { const n = new Set(p); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); return n; });
  useEffect(() => {
    if (focusTable || location.hash === "#qr-cards") document.getElementById("qr-cards")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [focusTable]);

  async function pickLogo(f: File) {
    setLogoBusy(true);
    try {
      const blob = await compressToWebp(f, 120 * 1024, 512);
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      const r = await uploadImage(btoa(bin));
      if (!r.ok) toast(r.error, "error");
      else setLogoUrl(r.data);
    } catch (e) {
      toast(e instanceof Error ? e.message : "อัปโหลดไม่สำเร็จ", "error");
    } finally {
      setLogoBusy(false);
    }
  }

  async function save() {
    setSaving(true);
    const r = await saveBranding({ theme, logo_url: logoUrl, qr_design: qr });
    setSaving(false);
    if (r.error) return toast(r.error, "error");
    toast("บันทึกแล้ว หน้าลูกค้าเปลี่ยนตามทันที");
    router.refresh();
  }

  async function download() {
    if (!previewRef.current) return;
    try {
      await downloadSvgAsPng(previewRef.current, `qr-${store.slug}-${(label ?? "menu").replace(/\s+/g, "-")}.png`);
    } catch {
      toast("สร้างรูปไม่สำเร็จ", "error");
    }
  }

  return (
    <div className="p-4 pb-28 md:p-6 md:pb-28">
      <div className="no-print mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">แบรนด์ & QR</h1>
          <p className="text-sm text-stone-500">ธีมสีและโลโก้ของหน้าสั่งอาหาร และออกแบบป้าย QR ตั้งโต๊ะ</p>
        </div>
        <a href={menuUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
          เปิดหน้าลูกค้า <ExternalLink className="h-4 w-4" />
        </a>
      </div>

      <div className="no-print grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>ธีมหน้าลูกค้า</CardTitle></CardHeader>
          <CardContent>
            <div className="grid gap-6 sm:grid-cols-[1fr_240px]">
              <ThemePicker theme={theme} onChange={setTheme} logoSrc={logoUrl} onLogoFile={pickLogo} onLogoRemove={() => setLogoUrl(null)} logoBusy={logoBusy} />
              <PhonePreview theme={theme} name={store.name} logoSrc={logoUrl} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>ป้าย QR ตั้งโต๊ะ</CardTitle></CardHeader>
          <CardContent>
            <div className="grid gap-6 sm:grid-cols-[1fr_250px]">
              <div className="space-y-4">
                <Field label="ข้อความหลัก">
                  <Input value={qr.headline} maxLength={40} onChange={(e) => setQr({ ...qr, headline: e.target.value })} />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {QR_HEADLINES.map((h) => (
                      <button key={h} type="button" onClick={() => setQr({ ...qr, headline: h })} className={cn("rounded-full px-2.5 py-1 text-xs ring-1 transition", qr.headline === h ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-stone-600 ring-stone-200 hover:ring-stone-300")}>
                        {h}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="ข้อความรอง (ไม่ใส่ก็ได้)">
                  <Input value={qr.subline} maxLength={60} onChange={(e) => setQr({ ...qr, subline: e.target.value })} />
                </Field>
                <div>
                  <div className="mb-2 text-sm font-medium text-stone-700">ลายรอบ QR</div>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-7 xl:grid-cols-4 2xl:grid-cols-7">
                    {PATTERNS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={p.id === "logo" && !logoUrl}
                        onClick={() => setQr({ ...qr, pattern: p.id })}
                        className={cn("flex flex-col items-center gap-1 rounded-xl border-2 p-1.5 text-[11px] font-medium transition disabled:opacity-40", qr.pattern === p.id ? "border-brand-600 text-brand-700" : "border-stone-200 text-stone-600 hover:border-stone-300")}
                        title={p.id === "logo" && !logoUrl ? "อัปโหลดโลโก้ก่อน" : p.label}
                      >
                        <PatternSwatch id={p.id} />
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-2 text-sm font-medium text-stone-700">สีป้าย</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setQr({ ...qr, color: null })} className={cn("rounded-full px-3 py-1.5 text-xs font-medium ring-1", qr.color === null ? "bg-stone-900 text-white ring-stone-900" : "ring-stone-200")}>ตามธีม</button>
                    {THEME_PRESETS.map((p) => (
                      <button key={p.color} type="button" title={p.name} onClick={() => setQr({ ...qr, color: p.color })} className="flex h-7 w-7 items-center justify-center rounded-full ring-2 ring-white" style={{ background: p.color, boxShadow: qr.color === p.color ? `0 0 0 2px ${p.color}` : undefined }}>
                        {qr.color === p.color && <Check className="h-4 w-4 text-white" />}
                      </button>
                    ))}
                  </div>
                </div>
                <Switch checked={qr.showLogo && !!logoUrl} disabled={!logoUrl} onChange={(v) => setQr({ ...qr, showLogo: v })} label={logoUrl ? "แปะโลโก้กลาง QR" : "แปะโลโก้กลาง QR (อัปโหลดโลโก้ก่อน)"} />
              </div>

              <div>
                <DecoratedQR ref={previewRef} className="mx-auto w-full max-w-[250px] drop-shadow-lg" url={qrUrl(preview?.t)} design={qr} themeColor={theme.primary} storeName={store.name} label={label} logo={logoData} />
                <Select className="mt-3" value={preview?.key ?? ""} onChange={(e) => setPreviewKey(e.target.value)} aria-label="ดูตัวอย่างโต๊ะ">
                  {cards.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </Select>
                <Button variant="outline" className="mt-2 w-full" onClick={download}>
                  <Download className="h-4 w-4" /> ดาวน์โหลด PNG
                </Button>
              </div>
            </div>

            <div id="qr-cards" className="mt-6 scroll-mt-4 border-t border-stone-100 pt-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">เลือกโต๊ะที่จะพิมพ์ · {cards.length} ป้าย</div>
                  <div className="text-xs text-stone-500">ดึงจากผังโต๊ะอัตโนมัติ QR ผูกกับโต๊ะ เปลี่ยนชื่อโต๊ะภายหลังป้ายเดิมก็ยังใช้ได้</div>
                </div>
                <Link href="/tables" className="text-sm font-medium text-brand-700 hover:underline">แก้ไขผังโต๊ะ →</Link>
              </div>
              {tables.length === 0 ? (
                <Link href="/tables" className="block rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
                  ยังไม่มีโต๊ะในผัง — ไปสร้างโต๊ะที่หน้า “ผังโต๊ะ” ก่อน แล้วกลับมาพิมพ์ QR
                </Link>
              ) : (
                <div className="space-y-3">
                  <div className="flex gap-2 text-xs">
                    <button type="button" className="rounded-full bg-stone-100 px-3 py-1 font-medium hover:bg-stone-200" onClick={() => togglePick(tables.map((t) => t.id), true)}>เลือกทั้งหมด</button>
                    <button type="button" className="rounded-full bg-stone-100 px-3 py-1 font-medium hover:bg-stone-200" onClick={() => togglePick(tables.map((t) => t.id), false)}>ไม่เลือกเลย</button>
                  </div>
                  {zones.map((z) => {
                    const zt = tables.filter((t) => (t.zone || "ไม่ระบุโซน") === z);
                    const all = zt.every((t) => picked.has(t.id));
                    return (
                      <div key={z}>
                        <button type="button" className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500" onClick={() => togglePick(zt.map((t) => t.id), !all)}>
                          <span className={cn("flex h-4 w-4 items-center justify-center rounded border", all ? "border-brand-600 bg-brand-600 text-white" : "border-stone-300")}>{all && <Check className="h-3 w-3" />}</span>
                          {z}
                        </button>
                        <div className="flex flex-wrap gap-1.5">
                          {zt.map((t) => {
                            const on = picked.has(t.id);
                            return (
                              <button key={t.id} type="button" onClick={() => togglePick([t.id], !on)} className={cn("inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-sm font-medium ring-1 transition", on ? "bg-brand-50 text-brand-800 ring-brand-300" : "bg-white text-stone-500 ring-stone-200")}>
                                {on && <Check className="h-3.5 w-3.5" />}{t.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <Field label="ป้ายเพิ่มเติมที่ไม่ใช่โต๊ะ (บรรทัดละ 1)" hint="เช่น กลับบ้าน, เคาน์เตอร์ — ลูกค้าจะเห็นชื่อนี้ตอนสั่ง">
                  <Textarea rows={2} value={extras} onChange={(e) => setExtras(e.target.value)} />
                </Field>
                <Button onClick={() => window.print()} disabled={!cards.length}>
                  <Printer className="h-4 w-4" /> พิมพ์ {cards.length} ป้าย
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* sticky save bar */}
      <div className={cn("no-print fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-30 px-4 transition md:bottom-4 md:left-[92px]", dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0")}>
        <div className="mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-stone-900 px-4 py-3 text-white shadow-float">
          <span className="flex-1 text-sm">มีการเปลี่ยนแปลงที่ยังไม่ได้บันทึก</span>
          <Button size="sm" variant="ghost" className="text-stone-300 hover:bg-white/10 hover:text-white" onClick={() => { setTheme(initialTheme); setLogoUrl(initialLogo); setQr(initialQr); }}>ยกเลิก</Button>
          <Button size="sm" onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} บันทึก
          </Button>
        </div>
      </div>

      {/* printable sheet: two cards per A4 page */}
      <div className="hidden print:block">
        <div className="grid grid-cols-2 gap-[8mm]">
          {cards.map((c) => (
            <div key={c.key} className="break-inside-avoid">
              <DecoratedQR className="w-full" url={qrUrl(c.t)} design={qr} themeColor={theme.primary} storeName={store.name} label={c.label} logo={logoData} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PatternSwatch({ id }: { id: QrPattern }) {
  const common = "h-8 w-full rounded-md bg-brand-600";
  const style: Record<QrPattern, React.CSSProperties> = {
    dots: { backgroundImage: "radial-gradient(rgb(255 255 255/.45) 2px, transparent 2.5px)", backgroundSize: "8px 8px" },
    stripes: { backgroundImage: "repeating-linear-gradient(45deg, rgb(255 255 255/.35) 0 3px, transparent 3px 8px)" },
    checker: { backgroundImage: "repeating-conic-gradient(rgb(255 255 255/.3) 0 25%, transparent 0 50%)", backgroundSize: "10px 10px" },
    zigzag: { backgroundImage: "linear-gradient(135deg, rgb(255 255 255/.4) 25%, transparent 25%), linear-gradient(225deg, rgb(255 255 255/.4) 25%, transparent 25%)", backgroundSize: "10px 10px" },
    confetti: { backgroundImage: "radial-gradient(circle at 20% 30%, rgb(255 255 255/.6) 2px, transparent 2.5px), radial-gradient(circle at 70% 70%, rgb(255 255 255/.6) 1.5px, transparent 2px), radial-gradient(circle at 80% 20%, rgb(255 255 255/.5) 2px, transparent 2.5px)", backgroundSize: "16px 16px" },
    logo: { backgroundImage: "radial-gradient(circle, rgb(255 255 255/.5) 3px, transparent 3.5px)", backgroundSize: "12px 12px" },
    none: {},
  };
  return <span className={common} style={style[id]} />;
}
