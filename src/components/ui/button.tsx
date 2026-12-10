import * as React from "react";
import { cn } from "@/lib/utils";

type Variant = "default" | "secondary" | "outline" | "ghost" | "destructive" | "success" | "dark";
type Size = "sm" | "md" | "lg" | "xl" | "icon" | "icon-sm";

const variants: Record<Variant, string> = {
  default: "bg-brand-600 text-white shadow-soft hover:bg-brand-700 shadow-brand-600/20",
  secondary: "bg-stone-100 text-stone-900 hover:bg-stone-200",
  outline: "border border-stone-200 bg-white text-stone-800 shadow-soft hover:bg-stone-50 hover:border-stone-300",
  ghost: "text-stone-600 hover:bg-stone-100 hover:text-stone-900",
  destructive: "bg-red-600 text-white shadow-soft hover:bg-red-700",
  success: "bg-emerald-600 text-white shadow-soft hover:bg-emerald-700",
  dark: "bg-stone-900 text-white shadow-soft hover:bg-stone-800",
};
const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-sm rounded-lg",
  md: "h-11 px-4 text-[15px]",
  lg: "h-13 px-6 text-base",
  xl: "h-16 px-8 text-lg",
  icon: "h-11 w-11",
  "icon-sm": "h-9 w-9 rounded-lg",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "md", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";
