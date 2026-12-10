"use client";
import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export function Modal({
  open,
  onClose,
  title,
  children,
  className,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  footer?: React.ReactNode;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-stone-950/40 backdrop-blur-[2px] sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className={cn("max-h-[92dvh] w-full animate-sheet-in overflow-y-auto overscroll-contain rounded-t-[28px] bg-white shadow-float sm:max-w-lg sm:rounded-3xl", className)}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-stone-100 bg-white/90 px-5 py-3.5 backdrop-blur">
          <div className="min-w-0 truncate text-[17px] font-semibold tracking-tight">{title}</div>
          <button onClick={onClose} className="-mr-2 rounded-full p-2 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700" aria-label="ปิด">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
        {footer && <div className="sticky bottom-0 border-t border-stone-100 bg-white/95 px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] backdrop-blur">{footer}</div>}
      </div>
    </div>
  );
}
