"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { audioReady, playNewOrderChime, unlockAudio } from "@/lib/sound";
import type { Pulse } from "@/lib/types";

/**
 * Staff heartbeat: polls /api/staff/pulse (one SQL round trip) and raises an alarm for new customer orders —
 * chime, vibration, a system notification and a flashing tab title. Every staff page shares one poller.
 */
type Ctx = {
  pulse: Pulse;
  refresh: () => Promise<void>;
  sound: boolean;
  setSound: (v: boolean) => void;
  notify: NotificationPermission | "unsupported" | "ios-install";
  askNotify: () => void;
  /** bumps whenever new orders arrive, so pages can reload their own data */
  tick: number;
  /** sound is on but the browser has not allowed audio yet: one tap anywhere fixes it */
  needsTap: boolean;
};

const EMPTY: Pulse = { unseen: [], pending_payment: 0, open_tabs: 0, low_stock: 0 };
const PulseCtx = React.createContext<Ctx>({
  pulse: EMPTY,
  refresh: async () => {},
  sound: true,
  setSound: () => {},
  notify: "unsupported",
  askNotify: () => {},
  tick: 0,
  needsTap: false,
});
export const usePulse = () => React.useContext(PulseCtx);

export function PulseProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [pulse, setPulse] = React.useState<Pulse>(EMPTY);
  const [sound, setSoundState] = React.useState(true);
  const [notify, setNotify] = React.useState<Ctx["notify"]>("unsupported");
  const [tick, setTick] = React.useState(0);
  const [needsTap, setNeedsTap] = React.useState(false);
  const known = React.useRef<Set<string> | null>(null);
  const soundRef = React.useRef(sound);
  soundRef.current = sound;

  React.useEffect(() => {
    setSoundState(localStorage.getItem("poscare:sound") !== "off");
    if ("Notification" in window) setNotify(Notification.permission);
    else if (isIOS() && !isStandalone()) setNotify("ios-install");
    // a service worker is needed for notifications on iPhone home-screen apps and Android Chrome
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    // browsers only allow audio after a gesture, and iPhone suspends it again after the screen locks:
    // resume on every tap anywhere
    const unlock = () => {
      unlockAudio();
      setTimeout(() => setNeedsTap(!audioReady()), 300);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const setSound = React.useCallback((v: boolean) => {
    unlockAudio();
    if (v) playNewOrderChime();
    localStorage.setItem("poscare:sound", v ? "on" : "off");
    setSoundState(v);
  }, []);

  const askNotify = React.useCallback(() => {
    if (!("Notification" in window)) return;
    unlockAudio();
    void Notification.requestPermission().then(setNotify);
  }, []);

  const refresh = React.useCallback(async () => {
    const res = await fetch("/api/staff/pulse", { cache: "no-store" });
    if (res.status === 401) return router.refresh();
    if (!res.ok) return;
    const next = (await res.json()) as Pulse;
    const ids = next.unseen.map((o) => o.id);
    if (known.current) {
      const fresh = next.unseen.filter((o) => !known.current!.has(o.id));
      if (fresh.length) {
        if (soundRef.current) {
          playNewOrderChime();
          setTimeout(playNewOrderChime, 900);
        }
        navigator.vibrate?.([200, 100, 200]);
        if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") {
          const where = [...new Set(fresh.map((o) => o.table_label).filter(Boolean))].join(", ");
          void showNotification(`ออเดอร์ใหม่ ${fresh.length} รายการ`, {
            body: fresh.map((o) => `#${o.order_number}`).join(" ") + (where ? ` · ${where}` : ""),
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            tag: "poscare-new-order",
            data: { url: "/tables" },
          });
        }
        setTick((t) => t + 1);
      }
    }
    known.current = new Set(ids);
    setPulse(next);
    setNeedsTap(soundRef.current && !audioReady());
  }, [router]);

  // poll: every 4s while visible, every 15s in the background (so a hidden tablet still alerts)
  React.useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      try {
        await refresh();
      } catch {
        /* offline blip */
      }
      if (!stop) timer = setTimeout(loop, document.visibilityState === "visible" ? 4000 : 15000);
    };
    void loop();
    const onVis = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        void loop();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  // flashing tab title while there are unseen orders
  const unseen = pulse.unseen.length;

  // keep ringing every 20s until someone taps "รับออเดอร์" — one chime is easy to miss in a busy kitchen
  React.useEffect(() => {
    if (!unseen || !sound) return;
    const t = setInterval(() => {
      playNewOrderChime();
      navigator.vibrate?.([200, 100, 200]);
    }, 20000);
    return () => clearInterval(t);
  }, [unseen, sound]);
  React.useEffect(() => {
    if (!unseen) return;
    const base = document.title.replace(/^\(\d+\) .*? · /, "");
    let on = false;
    const t = setInterval(() => {
      on = !on;
      document.title = on ? `(${unseen}) ออเดอร์ใหม่! · ${base}` : base;
    }, 1000);
    return () => {
      clearInterval(t);
      document.title = base;
    };
  }, [unseen]);

  const value = React.useMemo(
    () => ({ pulse, refresh, sound, setSound, notify, askNotify, tick, needsTap: sound && needsTap }),
    [pulse, refresh, sound, setSound, notify, askNotify, tick, needsTap],
  );
  return <PulseCtx.Provider value={value}>{children}</PulseCtx.Provider>;
}

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Prefer the service worker (the only way on iPhone and Android); fall back to the page API on desktop. */
async function showNotification(title: string, options: NotificationOptions) {
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) return await reg.showNotification(title, options);
    new Notification(title, options);
  } catch {
    /* notification blocked or unsupported: sound, vibration and the red banner still fire */
  }
}
