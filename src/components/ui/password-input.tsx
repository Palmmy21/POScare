"use client";
import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "./input";

/** Password field with a show / hide (eye) toggle. */
export function PasswordInput({ className, ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [show, setShow] = React.useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? "text" : "password"} className={cn("pr-12", className)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-1 top-1/2 flex h-9 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
        aria-label={show ? "ซ่อนรหัสผ่าน" : "แสดงรหัสผ่าน"}
        aria-pressed={show}
      >
        {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
      </button>
    </div>
  );
}

/** Rough strength score 0–4 for a short hint under the password field. */
export function passwordStrength(p: string) {
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  else if (/\d/.test(p) || /[^A-Za-z0-9]/.test(p)) s += 0.5;
  return Math.min(4, Math.floor(s));
}

export function StrengthBar({ password }: { password: string }) {
  if (!password) return null;
  const s = password.length < 8 ? 0 : Math.max(1, passwordStrength(password));
  const label = ["สั้นเกินไป (อย่างน้อย 8 ตัว)", "พอใช้", "ดี", "แข็งแรง", "แข็งแรงมาก"][s];
  const color = ["bg-red-500", "bg-amber-500", "bg-lime-500", "bg-emerald-500", "bg-emerald-600"][s];
  return (
    <div className="mt-1.5">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => <span key={i} className={cn("h-1 flex-1 rounded-full", i <= Math.max(s, password.length < 8 ? 1 : 0) ? color : "bg-stone-200")} />)}
      </div>
      <p className="mt-1 text-xs text-stone-500">{label}</p>
    </div>
  );
}

/** Four single-digit boxes; supports paste, backspace and SMS autofill (one-time-code). */
export function OtpInput({ value, onChange, onComplete, disabled, error }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean; error?: boolean }) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  const set = (v: string) => {
    const d = v.replace(/\D/g, "").slice(0, 4);
    onChange(d);
    if (d.length === 4) onComplete?.(d);
    refs.current[Math.min(d.length, 3)]?.focus();
  };
  return (
    <div className="flex justify-center gap-3">
      {[0, 1, 2, 3].map((i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={value[i] ?? ""}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`รหัสหลักที่ ${i + 1}`}
          autoFocus={i === 0}
          maxLength={i === 0 ? 4 : 1}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, "");
            if (!typed) return;
            if (typed.length > 1) return set(value.slice(0, i) + typed); // paste / autofill
            set((value.slice(0, i) + typed + value.slice(i + 1)).slice(0, 4));
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace") {
              e.preventDefault();
              if (value[i]) onChange(value.slice(0, i) + value.slice(i + 1));
              else if (i > 0) { onChange(value.slice(0, i - 1)); refs.current[i - 1]?.focus(); }
            } else if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
            else if (e.key === "ArrowRight" && i < 3) refs.current[i + 1]?.focus();
          }}
          onPaste={(e) => { e.preventDefault(); set(e.clipboardData.getData("text")); }}
          className={cn(
            "h-16 w-14 rounded-2xl border-2 bg-white text-center text-3xl font-bold tabular-nums outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 disabled:opacity-60",
            error ? "border-red-400 text-red-600" : value[i] ? "border-stone-400" : "border-stone-200",
          )}
        />
      ))}
    </div>
  );
}
