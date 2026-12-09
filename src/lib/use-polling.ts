"use client";
import { useEffect, useRef } from "react";

/**
 * Calls fn every `ms` while the tab is visible (and once immediately when it becomes visible again).
 * Pass ms = null to stop. Keeps Neon compute usage low: hidden tablets don't poll.
 */
export function usePolling(fn: () => Promise<void> | void, ms: number | null) {
  const ref = useRef(fn);
  ref.current = fn;

  useEffect(() => {
    if (ms == null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible") {
        try {
          await ref.current();
        } catch {
          /* network blip — try again next tick */
        }
      }
      timer = setTimeout(tick, ms);
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void tick();
      }
    };
    timer = setTimeout(tick, ms);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ms]);
}
