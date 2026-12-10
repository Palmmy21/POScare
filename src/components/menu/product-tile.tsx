/* eslint-disable @next/next/no-img-element */
import { UtensilsCrossed } from "lucide-react";
import { cn, formatTHB } from "@/lib/utils";
import type { PublicProduct } from "@/lib/types";

const PALETTE = ["from-orange-100 to-amber-50", "from-rose-100 to-orange-50", "from-amber-100 to-yellow-50", "from-lime-100 to-emerald-50", "from-sky-100 to-cyan-50"];

export function ProductImage({ product, className }: { product: Pick<PublicProduct, "name" | "image_url">; className?: string }) {
  if (product.image_url) return <img src={product.image_url} alt={product.name} loading="lazy" className={cn("h-full w-full object-cover", className)} />;
  const tone = PALETTE[[...product.name].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETTE.length];
  return (
    <div className={cn("relative flex h-full w-full items-center justify-center bg-gradient-to-br text-stone-500", tone, className)}>
      <span className="text-[2.2em] font-bold text-stone-900/25">{[...product.name.replace(/^[เแโใไ]/, "")][0]}</span>
      <UtensilsCrossed className="absolute bottom-2 right-2 h-3.5 w-3.5 opacity-25" />
    </div>
  );
}

/** "฿45" or "เริ่ม ฿45" when sizes have different prices */
export function priceLabel(p: Pick<PublicProduct, "price" | "sizes">) {
  if (!p.sizes?.length) return formatTHB(p.price);
  const prices = p.sizes.map((s) => Number(s.price));
  const min = Math.min(...prices);
  return Math.max(...prices) > min ? `เริ่ม ${formatTHB(min)}` : formatTHB(min);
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
      type="button"
      onClick={onClick}
      disabled={soldOut}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-2xl bg-white text-left shadow-soft ring-1 ring-stone-200/80 transition duration-200 active:scale-[0.97]",
        soldOut ? "opacity-60" : "hover:-translate-y-0.5 hover:shadow-lift hover:ring-stone-300",
        inCart > 0 && "ring-2 ring-brand-500",
      )}
    >
      <div className={cn("relative w-full overflow-hidden bg-stone-100", size === "lg" ? "aspect-[4/3]" : "aspect-[5/4]")}>
        <ProductImage product={product} className={cn("transition duration-300 group-hover:scale-[1.03]", soldOut && "grayscale")} />
        {soldOut && (
          <div className="absolute inset-0 flex items-center justify-center bg-stone-900/40">
            <span className="rounded-full bg-white px-3 py-1 text-sm font-bold text-red-600">หมด</span>
          </div>
        )}
        {product.is_recommended && !soldOut && (
          <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-brand-700 shadow-soft">★ แนะนำ</span>
        )}
        {inCart > 0 && (
          <span className="tabular absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-full bg-brand-600 px-2 text-sm font-bold text-white shadow-lift">
            {inCart}
          </span>
        )}
        {low && <span className="absolute bottom-2 left-2 rounded-full bg-amber-500/95 px-2 py-0.5 text-[11px] font-semibold text-white">เหลือ {product.max_servings}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-0.5 p-3">
        <div className="line-clamp-2 text-[15px] font-semibold leading-snug text-stone-900">{product.name}</div>
        {size === "lg" && product.description && <div className="line-clamp-1 text-xs text-stone-500">{product.description}</div>}
        <div className="mt-auto flex items-end justify-between gap-1 pt-1.5">
          <span className="tabular text-base font-bold text-stone-900">{priceLabel(product)}</span>
          {product.sizes?.length > 0 && <span className="text-[11px] font-medium text-stone-400">{product.sizes.length} ไซซ์</span>}
        </div>
      </div>
    </button>
  );
}
