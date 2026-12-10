"use client";
import { createContext, useContext } from "react";
import type { StoreTheme } from "@/lib/theme";

export type Brand = { theme: StoreTheme; logoUrl: string | null };
const Ctx = createContext<Brand | null>(null);

export function BrandProvider({ value, children }: { value: Brand; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useBrand = () => useContext(Ctx);
