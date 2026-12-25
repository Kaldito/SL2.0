import { useSyncExternalStore } from "react";

const STORAGE_KEY = "ceremonySound";

type Listener = () => void;
const listeners = new Set<Listener>();

function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isCeremonySoundEnabled() {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setCeremonySoundEnabled(enabled: boolean) {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch {
      // Ignora entornos sin almacenamiento persistente.
    }
  }
  for (const listener of listeners) listener();
}

export function useCeremonySound() {
  return useSyncExternalStore(subscribe, isCeremonySoundEnabled, () => true);
}

let sharedCtx: AudioContext | null = null;
let lastStarNoteTime = 0;
let lastStarRating = 0;

function getAudioContext(): AudioContext | null {
  if (!isCeremonySoundEnabled() || typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!sharedCtx || sharedCtx.state === "closed") {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

/**
 * Escala lidia cristalina para los 9 escalones de calificación (1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5):
 * las notas bajas suenan contenidas y nobles; 4.5 y 5 abren un brillo armónico luminoso.
 */
const STAR_FREQUENCIES: Record<number, number> = {
  0.5: 329.63, // E4
  1: 392.0, // G4
  1.5: 440.0, // A4
  2: 493.88, // B4
  2.5: 554.37, // C#5
  3: 587.33, // D5
  3.5: 659.25, // E5
  4: 739.99, // F#5
  4.5: 783.99, // G5
  5: 987.77, // B5
};

/**
 * Armónico cristalino al deslizar o fijar estrellas (1.0 -> 5.0).
 * Coalescido para que pasar el cursor rápido suene como cristal fino sin saturar.
 */
export function playStarChime(rating: number, locked = false) {
  if (rating < 0.5) return;
  const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (!locked && rating === lastStarRating && nowMs - lastStarNoteTime < 90) return;
  if (!locked && nowMs - lastStarNoteTime < 38) return;
  lastStarRating = rating;
  lastStarNoteTime = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const t0 = ctx.currentTime;
    const freq = STAR_FREQUENCIES[rating] ?? 587.33;
    const peakGain = locked ? 0.052 : 0.028;
    const decay = locked ? 0.34 : 0.2;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, t0);
    master.gain.linearRampToValueAtTime(peakGain, t0 + 0.01);
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
    master.connect(ctx.destination);

    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t0);
    osc.connect(master);
    osc.start(t0);
    osc.stop(t0 + decay + 0.02);

    // Sobretono de cristal una octava + quinta arriba en calificaciones altas o al fijar nota.
    if (rating >= 3.5 || locked) {
      const shimmerGain = ctx.createGain();
      shimmerGain.gain.setValueAtTime(0.0001, t0);
      shimmerGain.gain.linearRampToValueAtTime(peakGain * (rating >= 4.5 ? 0.48 : 0.26), t0 + 0.012);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0001, t0 + decay * 0.85);
      shimmerGain.connect(ctx.destination);

      const shimmer = ctx.createOscillator();
      shimmer.type = "triangle";
      shimmer.frequency.setValueAtTime(freq * (rating >= 4.5 ? 2 : 1.5), t0);
      shimmer.connect(shimmerGain);
      shimmer.start(t0);
      shimmer.stop(t0 + decay);
    }
  } catch {
    // Nunca interrumpe la UI si el dispositivo de audio falla.
  }
}

export type ForgeHumHandle = {
  update: (progress: number) => void;
  stop: (sealed: boolean, rating?: number) => void;
};

/**
 * Resonancia cálida ascendente mientras se mantiene pulsado «Mantén para consagrar» (~520ms).
 * Si se suelta antes se enfría suavemente; al completarse detona `playSealImpact`.
 */
export function startForgeHum(): ForgeHumHandle {
  const ctx = getAudioContext();
  if (!ctx) {
    return {
      update: () => {},
      stop: (sealed, rating = 4) => {
        if (sealed) playSealImpact(rating);
      },
    };
  }

  try {
    const t0 = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.028, t0 + 0.06);
    gain.connect(ctx.destination);

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(280, t0);
    filter.connect(gain);

    const low = ctx.createOscillator();
    low.type = "triangle";
    low.frequency.setValueAtTime(110, t0);
    low.connect(filter);
    low.start(t0);

    const high = ctx.createOscillator();
    high.type = "sine";
    high.frequency.setValueAtTime(220, t0);
    high.connect(filter);
    high.start(t0);

    let active = true;

    return {
      update(progress: number) {
        if (!active) return;
        const p = Math.max(0, Math.min(1, progress));
        const now = ctx.currentTime;
        low.frequency.setTargetAtTime(110 + p * 86, now, 0.025);
        high.frequency.setTargetAtTime(220 + p * 220, now, 0.025);
        filter.frequency.setTargetAtTime(280 + p * 920, now, 0.025);
        gain.gain.setTargetAtTime(0.018 + p * 0.032, now, 0.025);
      },
      stop(sealed: boolean, rating = 4) {
        if (!active) return;
        active = false;
        const now = ctx.currentTime;
        try {
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value || 0.02), now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
          low.stop(now + 0.13);
          high.stop(now + 0.13);
        } catch {
          // Ignora si el nodo ya paró.
        }
        if (sealed) {
          playSealImpact(rating);
        }
      },
    };
  } catch {
    return {
      update: () => {},
      stop: () => {},
    };
  }
}

/**
 * El golpe físico del sello + acorde de consagración:
 * - Pulso grave táctil corto (68Hz -> 34Hz) como lacre estampado sobre cristal.
 * - Acorde resuelto adaptado a la nota (sobrio en <3★, dorado en 3–4★, radiante en ≥4.5★).
 */
export function playSealImpact(rating: number) {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const t0 = ctx.currentTime;

    // 1. Golpe físico sub-grave (sello estampado)
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.085, t0);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17);
    thudGain.connect(ctx.destination);

    const thud = ctx.createOscillator();
    thud.type = "sine";
    thud.frequency.setValueAtTime(74, t0);
    thud.frequency.exponentialRampToValueAtTime(34, t0 + 0.16);
    thud.connect(thudGain);
    thud.start(t0);
    thud.stop(t0 + 0.18);

    // 2. Acorde cristalino de consagración
    const chord =
      rating >= 4.5
        ? [392.0, 587.33, 739.99, 987.77] // Gmaj7 radiante (Obra maestra)
        : rating >= 3
          ? [392.0, 587.33, 783.99] // Quinta + octava cálida Ember
          : [293.66, 440.0]; // Quinta sobria Cobalt

    chord.forEach((freq, index) => {
      const start = t0 + index * 0.024;
      const duration = rating >= 4.5 ? 0.95 : 0.68;
      const voiceGain = ctx.createGain();
      voiceGain.gain.setValueAtTime(0.0001, start);
      voiceGain.gain.linearRampToValueAtTime(0.036 / (1 + index * 0.25), start + 0.016);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      voiceGain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      osc.type = index === chord.length - 1 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);
      osc.connect(voiceGain);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    });
  } catch {
    // Silencioso en entornos sin soporte de Web Audio.
  }
}

/**
 * Armónico cristalino suave al surgir «La Estela de Sesión» tras cerrar un juego.
 * Principal (Ember) resuena en quinta cálida; Secundario (Ice Teal) en quinta más aireada.
 */
export function playSessionWake(slot: "main" | "secondary") {
  playNotes(slot === "main" ? [587.33, 880.0] : [659.25, 987.77], 0.085, 0.55, [0.018, 0.022]); // D5→A5 | E5→B5
}

/**
 * «El Cenit»: arpegio ascendente al cumplir la meta del día, con dos notas más al completar la semana. Más fuerte que la
 * estela, porque suena encima del juego.
 */
export function playGoalZenith(week: boolean) {
  const notes = week ? [493.88, 659.25, 830.61, 987.77, 1318.51] : [493.88, 659.25, 987.77]; // Mi mayor
  playNotes(notes, 0.11, 0.9, notes.map(() => 0.055));
}

/** Notas suaves, una tras otra cada `gap` segundos; `peaks`, el volumen de cada una. */
function playNotes(notes: number[], gap: number, duration: number, peaks: number[]) {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const t0 = ctx.currentTime;

    notes.forEach((freq, index) => {
      const start = t0 + index * gap;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(peaks[index], start + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      gain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, start);
      osc.connect(gain);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    });
  } catch {
    // Silencioso en entornos sin soporte de Web Audio.
  }
}

/**
 * Acorde luminoso compacto cuando la estela de sesión cruza el 100 % de la meta.
 */
export function playSessionGoalReached(slot: "main" | "secondary") {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const t0 = ctx.currentTime;
    const chord =
      slot === "main"
        ? [392.0, 587.33, 739.99, 987.77] // Gmaj7 cálido Ember
        : [440.0, 659.25, 830.61, 1108.73]; // Amaj7 cristalino Ice Teal

    chord.forEach((freq, index) => {
      const start = t0 + index * 0.035;
      const duration = 0.85;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.026 / (1 + index * 0.2), start + 0.022);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      gain.connect(ctx.destination);

      const osc = ctx.createOscillator();
      osc.type = index === chord.length - 1 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, start);
      osc.connect(gain);
      osc.start(start);
      osc.stop(start + duration + 0.03);
    });
  } catch {
    // Silencioso en entornos sin soporte de Web Audio.
  }
}
