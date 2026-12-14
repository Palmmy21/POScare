"use client";
import { useRef, useState } from "react";
import { CheckCircle2, ImageUp, Loader2 } from "lucide-react";
import { submitOrderSlip } from "@/actions/orders";
import { Button } from "@/components/ui/button";

/** Read the QR printed on a bank slip, in the browser (the picture never leaves the phone; only the QR text is sent). */
async function readSlipQr(file: File): Promise<string | null> {
  const { default: jsQR } = await import("jsqr"); // loaded only when a slip is attached
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  // try the whole slip at a few sizes, then the lower half (where banks print the QR) enlarged
  const tries: { sx: number; sy: number; sw: number; sh: number; w: number }[] = [];
  for (const w of [1000, 1600, 700]) tries.push({ sx: 0, sy: 0, sw: bitmap.width, sh: bitmap.height, w });
  tries.push({ sx: 0, sy: bitmap.height / 2, sw: bitmap.width, sh: bitmap.height / 2, w: 1200 });
  for (const t of tries) {
    const scale = Math.min(1, t.w / t.sw) || 1;
    canvas.width = Math.max(1, Math.round(t.sw * scale));
    canvas.height = Math.max(1, Math.round(t.sh * scale));
    ctx.drawImage(bitmap, t.sx, t.sy, t.sw, t.sh, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const hit = jsQR(img.data, img.width, img.height, { inversionAttempts: "attemptBoth" });
    if (hit?.data) return hit.data;
  }
  return null;
}

export function SlipUpload({ orderId, onPaid }: { orderId: string; onPaid: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const qr = await readSlipQr(file);
      if (!qr) return setMsg({ ok: false, text: "ไม่เจอ QR บนสลิป ลองใช้รูปสลิปเต็มใบจากแอปธนาคาร" });
      const res = await submitOrderSlip(orderId, qr);
      if (!res.ok) return setMsg({ ok: false, text: res.error });
      setMsg({ ok: true, text: "ตรวจสลิปผ่าน ชำระเงินเรียบร้อย" });
      onPaid();
    } catch {
      setMsg({ ok: false, text: "ส่งสลิปไม่สำเร็จ ลองอีกครั้ง" });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="mt-4">
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <Button type="button" className="w-full" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageUp className="h-4 w-4" />}
        {busy ? "กำลังตรวจสลิป…" : "โอนแล้ว แนบสลิปเพื่อยืนยันอัตโนมัติ"}
      </Button>
      {msg && (
        <p className={msg.ok ? "mt-2 flex items-center justify-center gap-1.5 text-sm font-medium text-emerald-700" : "mt-2 text-center text-sm text-red-600"}>
          {msg.ok && <CheckCircle2 className="h-4 w-4" />} {msg.text}
        </p>
      )}
    </div>
  );
}
