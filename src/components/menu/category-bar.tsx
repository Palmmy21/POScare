"use client";
import { cn } from "@/lib/utils";

export function CategoryBar({
  categories,
  active,
  onChange,
  className,
}: {
  categories: { id: string; name: string }[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("no-scrollbar flex gap-2 overflow-x-auto", className)}>
      {[{ id: "all", name: "ทั้งหมด" }, ...categories].map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onChange(c.id)}
          className={cn(
            "h-10 shrink-0 rounded-full px-4 text-sm font-medium transition",
            active === c.id ? "bg-stone-900 text-white shadow-soft" : "bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-50 hover:text-stone-900",
          )}
        >
          {c.name}
        </button>
      ))}
    </div>
  );
}
