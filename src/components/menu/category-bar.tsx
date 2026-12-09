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
          onClick={() => onChange(c.id)}
          className={cn(
            "h-11 shrink-0 rounded-full px-5 text-base font-medium transition",
            active === c.id ? "bg-stone-900 text-white" : "bg-white text-stone-700 ring-1 ring-stone-200 hover:bg-stone-50",
          )}
        >
          {c.name}
        </button>
      ))}
    </div>
  );
}
