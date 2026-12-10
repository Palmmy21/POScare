"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CartLine, PublicModifier, PublicProduct, PublicSize } from "@/lib/types";
import type { ItemInput } from "@/actions/orders";

export function lineKey(productId: string, sizeId: string | null, mods: PublicModifier[], note: string) {
  return [productId, sizeId ?? "", ...mods.map((m) => m.id).sort(), note.trim()].join("|");
}

/** `storageKey` keeps the cart in sessionStorage so a reload (e.g. after an app update) does not lose the bill. */
export function useCart(storageKey?: string) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const loaded = useRef(false);
  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null");
      if (Array.isArray(saved) && saved.length) setLines(saved);
    } catch {
      /* ignore broken storage */
    }
    loaded.current = true;
  }, [storageKey]);
  useEffect(() => {
    if (!storageKey || !loaded.current) return;
    if (lines.length) sessionStorage.setItem(storageKey, JSON.stringify(lines));
    else sessionStorage.removeItem(storageKey);
  }, [storageKey, lines]);

  const add = useCallback((p: PublicProduct, size: PublicSize | null = null, mods: PublicModifier[] = [], note = "", qty = 1) => {
    const key = lineKey(p.id, size?.id ?? null, mods, note);
    const unit = Number(size ? size.price : p.price) + mods.reduce((s, m) => s + Number(m.price_delta), 0);
    setLines((ls) => {
      const found = ls.find((l) => l.key === key);
      if (found) return ls.map((l) => (l.key === key ? { ...l, quantity: Math.min(99, l.quantity + qty) } : l));
      return [...ls, { key, product_id: p.id, size_id: size?.id ?? null, size_name: size?.name ?? null, name: p.name, image_url: p.image_url, unit_price: unit, quantity: qty, modifiers: mods, note: note.trim() }];
    });
  }, []);

  const setQty = useCallback((key: string, qty: number) => {
    setLines((ls) => (qty <= 0 ? ls.filter((l) => l.key !== key) : ls.map((l) => (l.key === key ? { ...l, quantity: Math.min(99, qty) } : l))));
  }, []);

  const clear = useCallback(() => setLines([]), []);
  const total = useMemo(() => lines.reduce((s, l) => s + l.unit_price * l.quantity, 0), [lines]);
  const count = useMemo(() => lines.reduce((s, l) => s + l.quantity, 0), [lines]);
  const toItems = useCallback(
    (): ItemInput[] => lines.map((l) => ({ product_id: l.product_id, size_id: l.size_id, quantity: l.quantity, modifier_ids: l.modifiers.map((m) => m.id), note: l.note })),
    [lines],
  );

  /** How many of a product are already in the cart (for max_servings checks) */
  const qtyOf = useCallback((productId: string) => lines.filter((l) => l.product_id === productId).reduce((s, l) => s + l.quantity, 0), [lines]);

  /** How many of one size are already in the cart */
  const qtyOfSize = useCallback((sizeId: string) => lines.filter((l) => l.size_id === sizeId).reduce((s, l) => s + l.quantity, 0), [lines]);

  return { lines, add, setQty, clear, total, count, toItems, qtyOf, qtyOfSize };
}
