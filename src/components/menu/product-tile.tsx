/* eslint-disable @next/next/no-img-element */
import { ImageOff } from "lucide-react";
import { cn, formatTHB } from "@/lib/utils";
import type { PublicProduct } from "@/lib/types";

const PALETTE = ["from-orange-200 to-amber-100", "from-rose-200 to-orange-100", "from-amber-200 to-yellow-100", "from-lime-200 to-emerald-100", "from-sky-200 to-cyan-100"];

export function ProductImage({ product, className }: { product: Pick<PublicProduct, "name" | "image_url">; className?: string }) {
  if (product.image_url) return <img src={product.image_url} alt={product.name} loading="lazy" className={cn("h-full w-full object-cover", className)} />;
  const tone = PALETTE[[...product.name].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETTE.length];
  return (
    <div className={cn("flex h-full w-full flex-col items-center justify-center bg-gradient-to-br text-stone-600", tone, className)}>
      <span className="text-3xl font-bold opacity-70">{[...product.name.replace(/^[เแโใไ]/, "")][0]}</span>
      <ImageOff className="mt-1 h-4 w-4 opacity-30" />
    </div>
  );
}

export function ProductTile({
  product,
  onClick,
  inCart = 0,
  size = "md",
}: {
  product: PublicProduct;
  onClick: () => void;
  inCart?: number;
  size?: "md" | "lg";
}) {
  const soldOut = product.sold_out;
  const low = !soldOut && product.max_servings !== null && product.max_servings <= 5;
  return (
    <button
      onClick={onClick}
      disabled={soldOut}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white text-left shadow-sm transition active:scale-[0.97]",
        soldOut ? "opacity-60" : "hover:border-brand-400 hover:shadow-md",
      )}
    >
      <div className={cn("relative w-full overflow-hidden bg-stone-100", size === "lg" ? "aspect-[4/3]" : "aspect-square")}>
        <ProductImage product={product} className={soldOut ? "grayscale" : ""} />
        {soldOut && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            <span className="rounded-full bg-white px-4 py-1 text-base font-bold text-red-600">หมด</span>
          </div>
        )}
        {product.is_recommended && !soldOut && (
          <span className="absolute left-2 top-2 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white shadow">แนะนำ</span>
        )}
        {inCart > 0 && (
          <span className="absolute right-2 top-2 flex h-8 min-w-8 items-center justify-center rounded-full bg-emerald-600 px-2 text-sm font-bold text-white shadow">
            {inCart}
          </span>
        )}
        {low && <span className="absolute bottom-2 left-2 rounded-full bg-amber-500 px-2 py-0.5 text-xs font-semibold text-white">เหลือ {product.max_servings}</span>}
      </div>
      <div className="flex flex-1 flex-col p-3">
        <div className="line-clamp-2 font-semibold leading-tight text-stone-900">{product.name}</div>
        {size === "lg" && product.description && <div className="mt-0.5 line-clamp-1 text-xs text-stone-500">{product.description}</div>}
        <div className="mt-auto pt-1 text-lg font-bold text-brand-700">{formatTHB(product.price)}</div>
      </div>
    </button>
  );
}
