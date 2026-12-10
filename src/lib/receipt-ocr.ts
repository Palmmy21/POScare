import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export interface ReceiptLine {
  raw_name: string;
  ingredient_id: string | null;
  quantity: number;
  unit: string;
  total_price: number;
  confidence: "high" | "medium" | "low";
  note: string | null;
}
export interface ReceiptScan {
  vendor: string | null;
  receipt_date: string | null;
  total: number | null;
  items: ReceiptLine[];
}

const nullable = (type: "string" | "number") => ({ anyOf: [{ type }, { type: "null" }] });

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["vendor", "receipt_date", "total", "items"],
  properties: {
    vendor: nullable("string"),
    receipt_date: { ...nullable("string"), description: "YYYY-MM-DD (convert Buddhist-era years to CE)" },
    total: { ...nullable("number"), description: "grand total paid, THB" },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["raw_name", "ingredient_id", "quantity", "unit", "total_price", "confidence", "note"],
        properties: {
          raw_name: { type: "string", description: "line text as printed" },
          ingredient_id: { ...nullable("string"), description: "id from the ingredient list, or null when nothing fits" },
          quantity: { type: "number", description: "amount bought, converted into the matched ingredient's unit" },
          unit: { type: "string", description: "the matched ingredient's unit; for unmatched lines a sensible stock unit (g, ml, pcs)" },
          total_price: { type: "number", description: "what this line cost in THB after line discounts" },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          note: { ...nullable("string"), description: "short Thai note on the conversion or doubt, e.g. '12 กระป๋อง × 385 ml'" },
        },
      },
    },
  },
} as const;

const SYSTEM = `You read photos of supplier receipts and invoices for a small Thai restaurant and turn them into stock-in lines.

For each purchased item line:
- Match it to the restaurant's ingredient list when it is clearly the same thing (brand or pack wording may differ). Leave ingredient_id null for anything that is not a food/packaging ingredient they stock (bags, deposits, delivery fees) or when unsure between several.
- Convert the bought amount into the matched ingredient's unit. Use pack sizes printed on the line (e.g. "นมข้นจืด 385ml x12" = 4620 ml; "ไก่ 2.5 กก." = 2500 g; a carton of 30 eggs in pcs = 30). If the size is not printed, use the common Thai retail size and say so in note with confidence "medium" or "low".
- total_price is the line amount actually charged (after any per-line discount), not the unit price.
Skip subtotal, VAT, rounding and payment lines. Read Thai and English. If the photo is not a receipt, return an empty items list.`;

export class ReceiptOcrUnavailable extends Error {}

export async function scanReceiptImage(
  image: { data: string; mediaType: "image/jpeg" | "image/png" | "image/webp" },
  ingredients: { id: string; name: string; unit: string }[],
): Promise<ReceiptScan> {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    throw new ReceiptOcrUnavailable("ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY บนเซิร์ฟเวอร์");
  }
  const client = new Anthropic({ timeout: 90_000, maxRetries: 1 });
  const list = ingredients.map((i) => `${i.id}\t${i.name}\t${i.unit}`).join("\n");

  const res = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } },
          { type: "text", text: `Ingredient list (id, name, unit):\n${list || "(empty)"}\n\nExtract the receipt.` },
        ],
      },
    ],
  });

  if (res.stop_reason === "refusal") throw new Error("ระบบอ่านใบเสร็จนี้ไม่ได้ ลองถ่ายใหม่ให้ชัดขึ้น");
  if (res.stop_reason === "max_tokens") throw new Error("ใบเสร็จยาวเกินไป ลองถ่ายทีละส่วน");
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  let parsed: ReceiptScan;
  try {
    parsed = JSON.parse(text) as ReceiptScan;
  } catch {
    throw new Error("อ่านผลลัพธ์ไม่สำเร็จ ลองใหม่อีกครั้ง");
  }

  const known = new Set(ingredients.map((i) => i.id));
  return {
    vendor: parsed.vendor ?? null,
    receipt_date: parsed.receipt_date && /^\d{4}-\d{2}-\d{2}$/.test(parsed.receipt_date) ? parsed.receipt_date : null,
    total: typeof parsed.total === "number" ? parsed.total : null,
    items: (parsed.items ?? [])
      .filter((l) => l && typeof l.raw_name === "string")
      .slice(0, 100)
      .map((l) => ({
        raw_name: l.raw_name.slice(0, 120),
        ingredient_id: l.ingredient_id && known.has(l.ingredient_id) ? l.ingredient_id : null,
        quantity: Number.isFinite(l.quantity) && l.quantity > 0 ? l.quantity : 0,
        unit: String(l.unit ?? "").slice(0, 12),
        total_price: Number.isFinite(l.total_price) && l.total_price >= 0 ? l.total_price : 0,
        confidence: ["high", "medium", "low"].includes(l.confidence) ? l.confidence : "low",
        note: l.note ? String(l.note).slice(0, 160) : null,
      })),
  };
}
