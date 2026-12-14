/** Online order link (/s/{slug}?mode=online): pickup or delivery orders from anyone with the link, no table. */

export type OnlineKind = "pickup" | "delivery";

const PREFIX: Record<OnlineKind, string> = { pickup: "รับที่ร้าน", delivery: "ส่ง" };

/** What staff see in the table column: "รับที่ร้าน · คุณเอ" / "ส่ง · คุณเอ" (orders.table_label is max 30 chars). */
export function onlineLabel(kind: OnlineKind, name: string): string {
  return `${PREFIX[kind]} · ${name.trim()}`.slice(0, 30);
}

export function onlineKind(label: string | null | undefined): OnlineKind | null {
  if (!label) return null;
  if (label.startsWith(PREFIX.pickup + " · ")) return "pickup";
  if (label.startsWith(PREFIX.delivery + " · ")) return "delivery";
  return null;
}

export function onlineOrderUrl(menuUrl: string): string {
  return `${menuUrl}?mode=online`;
}
