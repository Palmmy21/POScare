/** New-order chime using Web Audio (no asset file). Requires a prior user gesture. */
let ctx: AudioContext | null = null;

/**
 * Call from any tap. iPhone suspends the audio context whenever the screen locks or the app goes to the
 * background, so it has to be resumed again on a later tap, not only the first one.
 */
export function unlockAudio() {
  try {
    // iPhone: let the chime play even when the ring/silent switch is on silent (Safari 17+)
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== "playback") session.type = "playback";
    if (!ctx) ctx = new AudioContext();
    if (ctx.state !== "running") void ctx.resume();
  } catch {
    /* audio unsupported */
  }
}

/** true when a chime can actually be heard right now */
export function audioReady() {
  return !!ctx && ctx.state === "running";
}

export function playNewOrderChime() {
  if (!ctx) return;
  if (ctx.state !== "running") void ctx.resume().catch(() => {});
  const now = ctx.currentTime;
  // three rising tones, loud enough to hear over a kitchen
  [880, 1175, 1568].forEach((freq, i) => {
    const t = now + i * 0.16;
    const osc = ctx!.createOscillator();
    const gain = ctx!.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.6, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(t);
    osc.stop(t + 0.5);
  });
}
