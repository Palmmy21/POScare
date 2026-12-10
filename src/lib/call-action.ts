"use client";

/**
 * Run a server action from a button and never leave it hanging.
 * A server action can throw instead of returning { ok:false } — most often right after a new deploy,
 * when a tab opened earlier calls an action id the new server no longer knows. Without this the
 * button stayed on "กำลังบันทึก…" and nothing was saved, with no message.
 */
export async function callAction<T>(fn: () => Promise<T>): Promise<T | { ok: false; error: string }> {
  try {
    return await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // let Next.js handle redirects (e.g. session expired → login)
    if (msg.includes("NEXT_REDIRECT") || (e as { digest?: string })?.digest?.startsWith?.("NEXT_REDIRECT")) throw e;
    if (/server action|unexpected response|failed to find|deployment/i.test(msg)) {
      setTimeout(() => window.location.reload(), 1500);
      return { ok: false, error: "แอปเพิ่งอัปเดตเวอร์ชันใหม่ ยังไม่ได้บันทึก กำลังโหลดหน้าใหม่ แล้วกดอีกครั้งได้เลย" };
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return { ok: false, error: "ไม่มีอินเทอร์เน็ต ยังไม่ได้บันทึก ลองใหม่อีกครั้ง" };
    }
    return { ok: false, error: "เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ ดูในหน้าคิวออเดอร์ก่อนว่าบันทึกแล้วหรือยัง แล้วค่อยกดซ้ำ" };
  }
}
