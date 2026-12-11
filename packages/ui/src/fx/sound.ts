/**
 * Synthesized sound engine (SPEC §6.6). Web Audio API only, no sample files.
 * Every entry point is a no-op when the platform has no AudioContext, when the
 * context has not been unlocked by a gesture yet, or when playback is muted.
 */

export type SoundName = 'key' | 'button' | 'check' | 'signalDone' | 'signalAll' | 'refresh' | 'nag';

interface AudioContextGlobals {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

interface SoundState {
  ctx: AudioContext | null;
  master: GainNode | null;
  noise: AudioBuffer | null;
  volume: number;
  muted: boolean;
  unlocked: boolean;
  gestureBound: boolean;
  quietCheck: (() => boolean) | null;
}

const state: SoundState = {
  ctx: null,
  master: null,
  noise: null,
  volume: 0.5,
  muted: false,
  unlocked: false,
  gestureBound: false,
  quietCheck: null,
};

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as AudioContextGlobals;
  return g.AudioContext ?? g.webkitAudioContext ?? null;
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.5));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function ensureContext(): AudioContext | null {
  if (state.ctx) return state.ctx;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = state.muted ? 0 : state.volume;
    master.connect(ctx.destination);
    state.ctx = ctx;
    state.master = master;
    state.noise = createNoiseBuffer(ctx);
    state.unlocked = true;
    return ctx;
  } catch {
    return null;
  }
}

function env(ctx: AudioContext, param: AudioParam, start: number, peak: number, attack: number, decay: number): void {
  const top = Math.max(peak, 0.0001);
  param.setValueAtTime(0.0001, start);
  param.exponentialRampToValueAtTime(top, start + Math.max(attack, 0.0005));
  param.exponentialRampToValueAtTime(0.0001, start + Math.max(attack, 0.0005) + Math.max(decay, 0.001));
}

interface NoiseFilter {
  type: BiquadFilterType;
  frequency: number;
  q?: number;
}

function noiseBurst(
  ctx: AudioContext,
  dest: AudioNode,
  start: number,
  decay: number,
  peak: number,
  filter?: NoiseFilter,
): void {
  if (!state.noise) return;
  const src = ctx.createBufferSource();
  src.buffer = state.noise;
  const gain = ctx.createGain();
  let tail: AudioNode = src;
  let filterNode: BiquadFilterNode | null = null;
  if (filter) {
    filterNode = ctx.createBiquadFilter();
    filterNode.type = filter.type;
    filterNode.frequency.value = filter.frequency;
    if (filter.q !== undefined) filterNode.Q.value = filter.q;
    src.connect(filterNode);
    tail = filterNode;
  }
  tail.connect(gain);
  gain.connect(dest);
  env(ctx, gain.gain, start, peak, 0.001, decay);
  src.start(start, 0, decay + 0.01);
  src.stop(start + decay + 0.02);
  src.onended = () => {
    src.disconnect();
    gain.disconnect();
    filterNode?.disconnect();
  };
}

interface ToneOptions {
  type: OscillatorType;
  freq: number;
  endFreq?: number;
  peak: number;
  attack?: number;
  decay: number;
}

function tone(ctx: AudioContext, dest: AudioNode, start: number, opts: ToneOptions): void {
  const attack = opts.attack ?? 0.002;
  const osc = ctx.createOscillator();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(Math.max(opts.freq, 1), start);
  if (opts.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(opts.endFreq, 1), start + opts.decay);
  }
  const gain = ctx.createGain();
  env(ctx, gain.gain, start, opts.peak, attack, opts.decay);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(start);
  osc.stop(start + attack + opts.decay + 0.02);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
}

function playRecipe(ctx: AudioContext, master: GainNode, name: SoundName, now: number): void {
  switch (name) {
    case 'key':
      noiseBurst(ctx, master, now, 0.002, 0.12, { type: 'bandpass', frequency: 3200, q: 4 });
      break;
    case 'button':
      noiseBurst(ctx, master, now, 0.006, 0.12);
      tone(ctx, master, now, { type: 'sine', freq: 1200, peak: 0.16, decay: 0.02 });
      break;
    case 'check':
      noiseBurst(ctx, master, now, 0.006, 0.14, { type: 'bandpass', frequency: 3000, q: 3 });
      noiseBurst(ctx, master, now + 0.03, 0.006, 0.14, { type: 'bandpass', frequency: 3000, q: 3 });
      tone(ctx, master, now, { type: 'sine', freq: 180, peak: 0.2, decay: 0.12 });
      break;
    case 'signalDone':
      tone(ctx, master, now, { type: 'sine', freq: 180, peak: 0.18, decay: 0.12 });
      tone(ctx, master, now, { type: 'sine', freq: 880, endFreq: 1320, peak: 0.14, attack: 0.01, decay: 0.4 });
      break;
    case 'signalAll': {
      const notes = [660, 880, 1320];
      notes.forEach((freq, index) => {
        tone(ctx, master, now + index * 0.09, { type: 'sine', freq, peak: 0.12, attack: 0.005, decay: 0.3 });
      });
      break;
    }
    case 'refresh':
      noiseBurst(ctx, master, now, 0.01, 0.12, { type: 'bandpass', frequency: 2500, q: 2 });
      break;
    case 'nag':
      noiseBurst(ctx, master, now, 0.006, 0.14, { type: 'bandpass', frequency: 2800, q: 3 });
      noiseBurst(ctx, master, now + 0.06, 0.006, 0.14, { type: 'bandpass', frequency: 2800, q: 3 });
      for (let i = 0; i < 3; i += 1) {
        tone(ctx, master, now + 0.12 + i * 0.1, { type: 'square', freq: 600, peak: 0.08, decay: 0.06 });
      }
      break;
  }
}

function play(name: SoundName): void {
  if (state.muted || !state.unlocked) return;
  if (state.quietCheck && state.quietCheck()) return;
  const ctx = state.ctx;
  const master = state.master;
  if (!ctx || !master) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
  try {
    playRecipe(ctx, master, name, ctx.currentTime);
  } catch {
    return;
  }
}

function setVolume(v: number): void {
  const value = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
  state.volume = value;
  if (state.ctx && state.master) {
    state.master.gain.setTargetAtTime(state.muted ? 0 : value, state.ctx.currentTime, 0.01);
  }
}

function getVolume(): number {
  return state.volume;
}

function setMuted(m: boolean): void {
  state.muted = m;
  if (state.ctx && state.master) {
    state.master.gain.setTargetAtTime(m ? 0 : state.volume, state.ctx.currentTime, 0.01);
  }
}

function isMuted(): boolean {
  return state.muted;
}

function setQuietCheck(fn: () => boolean): void {
  state.quietCheck = fn;
}

function unlockOnFirstGesture(target?: EventTarget): void {
  if (state.gestureBound) return;
  const targetEl = target ?? (typeof window !== 'undefined' ? window : null);
  if (!targetEl) return;
  state.gestureBound = true;
  const events = ['pointerdown', 'keydown', 'touchend'] as const;
  const handler = (): void => {
    for (const eventName of events) targetEl.removeEventListener(eventName, handler);
    const ctx = ensureContext();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => undefined);
  };
  for (const eventName of events) targetEl.addEventListener(eventName, handler, { passive: true });
}

export const sound = {
  play,
  setVolume,
  getVolume,
  setMuted,
  isMuted,
  setQuietCheck,
  unlockOnFirstGesture,
};
