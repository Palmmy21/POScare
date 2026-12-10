"use client";
import { useEffect } from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function StaffError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <TriangleAlert className="h-10 w-10 text-amber-500" />
      <h2 className="text-lg font-semibold">เกิดข้อผิดพลาดชั่วคราว</h2>
      <p className="max-w-sm text-sm text-stone-500">ข้อมูลของคุณยังปลอดภัย ลองโหลดใหม่อีกครั้ง หากยังไม่หายให้ตรวจสอบอินเทอร์เน็ต</p>
      <Button onClick={reset}>
        <RotateCcw className="h-4 w-4" /> ลองใหม่
      </Button>
      {error.digest && <p className="text-xs text-stone-400">รหัส: {error.digest}</p>}
    </div>
  );
}
