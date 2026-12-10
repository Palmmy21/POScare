// Customer-page theme: one base colour → the brand-50…900 scale Tailwind utilities read.
export type ThemeBg = "white" | "warm" | "tint";
export type StoreTheme = { primary: string; bg: ThemeBg; header: "solid" | "gradient" };
export type QrPattern = "none" | "dots" | "stripes" | "checker" | "zigzag" | "confetti" | "logo";
export type QrDesign = {
  headline: string;
  subline: string;
  pattern: QrPattern;
  color: string | null; // null → follow theme primary
  showLogo: boolean;
};

export const DEFAULT_PRIMARY = "#ea580c";
export const THEME_PRESETS: { name: string; color: string }[] = [
  { name: "ส้ม", color: "#ea580c" },
  { name: "แดง", color: "#dc2626" },
  { name: "ชมพู", color: "#db2777" },
  { name: "ม่วง", color: "#7c3aed" },
  { name: "น้ำเงิน", color: "#2563eb" },
  { name: "ฟ้า", color: "#0891b2" },
  { name: "เขียว", color: "#16a34a" },
  { name: "มัทฉะ", color: "#4d7c0f" },
  { name: "กาแฟ", color: "#92400e" },
  { name: "ดำ", color: "#1c1917" },
];
export const QR_HEADLINES = ["สแกนเพื่อสั่งอาหาร", "สั่งข้าวสแกนเลย", "กินไก่สั่งเลย", "หิวไหม? สแกนเลย", "สั่งง่าย ไม่ต้องรอ", "เมนูอยู่ในนี้"];

const HEX = /^#[0-9a-f]{6}$/i;

export function parseTheme(raw: unknown): StoreTheme {
  const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    primary: typeof t.primary === "string" && HEX.test(t.primary) ? t.primary.toLowerCase() : DEFAULT_PRIMARY,
    bg: t.bg === "warm" || t.bg === "tint" ? t.bg : "white",
    header: t.header === "gradient" ? "gradient" : "solid",
  };
}

export function parseQrDesign(raw: unknown): QrDesign {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const patterns: QrPattern[] = ["none", "dots", "stripes", "checker", "zigzag", "confetti", "logo"];
  const str = (v: unknown, max: number, def: string) => (typeof v === "string" ? v.slice(0, max) : def);
  return {
    headline: str(d.headline, 40, "สแกนเพื่อสั่งอาหาร"),
    subline: str(d.subline, 60, "เลือกเมนู สั่ง และจ่ายได้จากโต๊ะ"),
    pattern: patterns.includes(d.pattern as QrPattern) ? (d.pattern as QrPattern) : "dots",
    color: typeof d.color === "string" && HEX.test(d.color) ? d.color.toLowerCase() : null,
    showLogo: d.showLogo !== false,
  };
}

const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb: number[]) => "#" + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

/** Base colour is used as brand-600; lighter steps mix with white, darker with black. */
export function brandScale(hex: string): Record<string, string> {
  const c = toRgb(HEX.test(hex) ? hex : DEFAULT_PRIMARY);
  const W = [255, 255, 255], K = [0, 0, 0];
  const steps: [number, number[], number][] = [
    [50, W, 0.93], [100, W, 0.85], [200, W, 0.7], [300, W, 0.5], [400, W, 0.28], [500, W, 0.12],
    [600, W, 0], [700, K, 0.16], [800, K, 0.32], [900, K, 0.45],
  ];
  return Object.fromEntries(steps.map(([k, to, t]) => [`--color-brand-${k}`, toHex(mix(c, to, t))]));
}

/** Readable text colour (white/near-black) on top of a background colour. */
export function onColor(hex: string) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#1c1917" : "#ffffff";
}

export function pageBackground(theme: StoreTheme) {
  return theme.bg === "warm" ? "#faf6ef" : theme.bg === "tint" ? brandScale(theme.primary)["--color-brand-50"] : "#f5f5f4";
}

/** Darken very light colours until white text on them is readable (buttons and header use white text). */
export function readablePrimary(hex: string) {
  let c = toRgb(HEX.test(hex) ? hex : DEFAULT_PRIMARY);
  for (let i = 0; i < 10 && onColor(toHex(c)) !== "#ffffff"; i++) c = mix(c, [0, 0, 0], 0.12);
  return toHex(c);
}

/** CSS variables for a themed subtree. */
export function themeVars(theme: StoreTheme): Record<string, string> {
  return { ...brandScale(readablePrimary(theme.primary)), "--page-bg": pageBackground(theme) };
}
