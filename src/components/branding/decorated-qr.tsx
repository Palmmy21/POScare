"use client";
import { forwardRef, useId } from "react";
import { QRCodeSVG } from "qrcode.react";
import { brandScale, onColor, readablePrimary, type QrDesign } from "@/lib/theme";

export const QR_W = 600;
export const QR_H = 860;
const FONT = "var(--font-thai), 'Noto Sans Thai', 'Sukhumvit Set', 'Leelawadee UI', Tahoma, sans-serif";

/** Approximate rendered width of Thai/Latin text, ignoring zero-width marks (tone marks, upper/lower vowels). */
const visibleLen = (s: string) => s.replace(/[ัิ-ฺ็-๎]/g, "").length;
const fit = (s: string, max: number, width: number, k = 0.56) => Math.round(Math.min(max, width / Math.max(1, visibleLen(s) * k)));

type Props = {
  url: string;
  design: QrDesign;
  themeColor: string;
  storeName: string;
  label: string | null;
  logo: string | null; // data: URL (or same-origin URL for on-screen preview)
  className?: string;
};

/** Printable table card: headline, decorative pattern around a QR with the store logo in the middle. */
export const DecoratedQR = forwardRef<SVGSVGElement, Props>(function DecoratedQR({ url, design, themeColor, storeName, label, logo, className }, ref) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const base = readablePrimary(design.color ?? themeColor);
  const scale = brandScale(base);
  const ink = onColor(base);
  const qrInk = scale["--color-brand-900"];
  const withLogo = design.showLogo && !!logo;
  const pattern = design.pattern === "logo" && !logo ? "dots" : design.pattern;
  const pat = `p${uid}`;
  const mark = ink === "#ffffff" ? "#ffffff" : "#000000";

  return (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" xmlnsXlink="http://www.w3.org/1999/xlink" viewBox={`0 0 ${QR_W} ${QR_H}`} className={className} role="img" aria-label={`QR สั่งอาหาร ${label ?? ""}`}>
      <defs>
        <clipPath id={`c${uid}`}><rect width={QR_W} height={QR_H} rx="44" /></clipPath>
        {pattern === "dots" && (
          <pattern id={pat} width="30" height="30" patternUnits="userSpaceOnUse">
            <circle cx="15" cy="15" r="4.5" fill={mark} opacity="0.22" />
          </pattern>
        )}
        {pattern === "stripes" && (
          <pattern id={pat} width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="11" height="28" fill={mark} opacity="0.14" />
          </pattern>
        )}
        {pattern === "checker" && (
          <pattern id={pat} width="44" height="44" patternUnits="userSpaceOnUse">
            <rect width="22" height="22" fill={mark} opacity="0.13" />
            <rect x="22" y="22" width="22" height="22" fill={mark} opacity="0.13" />
          </pattern>
        )}
        {pattern === "zigzag" && (
          <pattern id={pat} width="40" height="24" patternUnits="userSpaceOnUse">
            <path d="M0 17 L10 7 L20 17 L30 7 L40 17" fill="none" stroke={mark} strokeWidth="3.5" strokeLinejoin="round" opacity="0.24" />
          </pattern>
        )}
        {pattern === "confetti" && (
          <pattern id={pat} width="96" height="96" patternUnits="userSpaceOnUse">
            <g fill={mark} opacity="0.28">
              <circle cx="14" cy="16" r="5" />
              <rect x="56" y="10" width="14" height="6" rx="3" transform="rotate(35 63 13)" />
              <path d="M30 60 l9 -15 l9 15 z" />
              <rect x="74" y="58" width="5" height="16" rx="2.5" />
              <rect x="68" y="63.5" width="16" height="5" rx="2.5" />
              <circle cx="10" cy="82" r="3" />
              <rect x="40" y="82" width="12" height="5" rx="2.5" transform="rotate(-25 46 84)" />
            </g>
          </pattern>
        )}
        {pattern === "logo" && logo && (
          <pattern id={pat} width="76" height="76" patternUnits="userSpaceOnUse" patternTransform="rotate(-12)">
            <image href={logo} x="20" y="20" width="36" height="36" opacity="0.22" preserveAspectRatio="xMidYMid meet" />
          </pattern>
        )}
      </defs>

      <g clipPath={`url(#c${uid})`}>
        <rect width={QR_W} height={QR_H} fill={base} />
        <circle cx={QR_W} cy="0" r="260" fill={scale["--color-brand-500"]} opacity="0.55" />
        <circle cx="0" cy={QR_H} r="240" fill={scale["--color-brand-800"]} opacity="0.5" />
        {pattern !== "none" && <rect width={QR_W} height={QR_H} fill={`url(#${pat})`} />}
      </g>

      <text x={QR_W / 2} y="122" textAnchor="middle" fill={ink} fontWeight="800" fontSize={fit(design.headline, 66, 520)} style={{ fontFamily: FONT }}>
        {design.headline}
      </text>
      {design.subline && (
        <text x={QR_W / 2} y="172" textAnchor="middle" fill={ink} opacity="0.88" fontWeight="500" fontSize={fit(design.subline, 26, 500, 0.5)} style={{ fontFamily: FONT }}>
          {design.subline}
        </text>
      )}

      {/* white card holding the QR */}
      <rect x="60" y="214" width="480" height="522" rx="40" fill="#000" opacity="0.12" />
      <rect x="60" y="204" width="480" height="522" rx="40" fill="#fff" />
      <QRCodeSVG
        value={url}
        x={100}
        y={234}
        size={400}
        level={withLogo ? "H" : "M"}
        fgColor={qrInk}
        bgColor="#ffffff"
        marginSize={0}
        imageSettings={withLogo ? { src: logo!, width: 92, height: 92, excavate: true } : undefined}
      />
      {label && (
        <text x={QR_W / 2} y="692" textAnchor="middle" fill={base} fontWeight="800" fontSize={fit(label, 44, 420)} style={{ fontFamily: FONT }}>
          {label}
        </text>
      )}

      <text x={QR_W / 2} y="796" textAnchor="middle" fill={ink} fontWeight="700" fontSize={fit(storeName, 32, 500)} style={{ fontFamily: FONT }}>
        {storeName}
      </text>
      <text x={QR_W / 2} y="832" textAnchor="middle" fill={ink} opacity="0.8" fontSize="18" style={{ fontFamily: FONT }}>
        เปิดกล้องมือถือแล้วสแกนได้เลย
      </text>
    </svg>
  );
});

/** Rasterise a DecoratedQR <svg> to a PNG download (2× resolution). */
export async function downloadSvgAsPng(svg: SVGSVGElement, filename: string, scale = 2) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("width", String(QR_W));
  clone.setAttribute("height", String(QR_H));
  // CSS variables are not available inside an <img>; swap in a concrete font stack.
  clone.querySelectorAll("text").forEach((t) => (t.style.fontFamily = "'Noto Sans Thai', 'Sukhumvit Set', 'Leelawadee UI', Tahoma, sans-serif"));
  const xml = new XMLSerializer().serializeToString(clone);
  const src = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("render failed")); img.src = src; });
    const canvas = document.createElement("canvas");
    canvas.width = QR_W * scale;
    canvas.height = QR_H * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    if (!blob) throw new Error("render failed");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Fetch a same-origin image and return it as a data: URL (needed so it survives PNG export). */
export async function toDataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}
