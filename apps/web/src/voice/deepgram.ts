/**
 * Deepgram streaming dictation (SPEC §9), direct from the browser. No relay: the key comes from
 * the device vault and is never logged or put in a URL. Audio is raw 16-bit PCM mono at 16 kHz
 * because the 2017 iPad's Safari can only record `audio/mp4`, which streaming cannot take.
 */

export type VoiceLang = 'multi' | 'ur' | 'en';

const LANG_KEY = 'slate.voiceLang';
const LISTEN_URL = 'wss://api.deepgram.com/v1/listen';
const GRANT_URL = 'https://api.deepgram.com/v1/auth/grant';

const MIC_DENIED =
  "Slate can't use the microphone. Allow it in Settings → Safari → Microphone (or the browser's site settings).";
const MIC_FAILED = 'Slate could not start the microphone.';
const KEY_REJECTED = 'Deepgram rejected the key.';
const NETWORK = 'Could not reach Deepgram.';

const OPEN = 1;

export function buildListenUrl(lang: VoiceLang): string {
  const params = new URLSearchParams({
    model: 'nova-3',
    language: lang,
    encoding: 'linear16',
    sample_rate: '16000',
    channels: '1',
    interim_results: 'true',
    smart_format: 'true',
    punctuate: 'true',
  });
  return `${LISTEN_URL}?${params.toString()}`;
}

export function loadVoiceLang(): VoiceLang {
  try {
    const value = globalThis.localStorage?.getItem(LANG_KEY);
    return value === 'ur' || value === 'en' || value === 'multi' ? value : 'multi';
  } catch {
    return 'multi';
  }
}

export function saveVoiceLang(lang: VoiceLang): void {
  try {
    globalThis.localStorage?.setItem(LANG_KEY, lang);
  } catch {
    // Private mode or a full disk: the choice just won't stick.
  }
}

/** Average samples into the target rate; no anti-aliasing, which is fine for speech. */
export function downsample(input: Float32Array, inRate: number, outRate: number): Float32Array {
  if (inRate <= 0 || outRate <= 0 || input.length === 0) return new Float32Array(0);
  if (inRate === outRate) return new Float32Array(input);
  const ratio = inRate / outRate;
  const length = Math.floor(input.length / ratio);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j] ?? 0;
      count += 1;
    }
    out[i] = count > 0 ? sum / count : (input[start] ?? 0);
  }
  return out;
}

/** Clamp to [-1, 1] and write little-endian signed 16-bit PCM, as Deepgram expects. */
export function floatTo16BitPCM(input: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, input[i] ?? 0));
    view.setInt16(i * 2, Math.round(sample < 0 ? sample * 0x8000 : sample * 0x7fff), true);
  }
  return buffer;
}

/** Collects final segments and the latest interim transcript from Deepgram `Results` frames. */
export class Transcript {
  private finals: string[] = [];
  private pending = '';

  get final(): string {
    return this.finals.join(' ');
  }

  get interim(): string {
    return this.pending;
  }

  onMessage(msg: unknown): void {
    if (typeof msg !== 'object' || msg === null) return;
    const frame = msg as {
      type?: unknown;
      is_final?: unknown;
      channel?: { alternatives?: Array<{ transcript?: unknown }> };
    };
    if (frame.type !== 'Results') return;
    const text = frame.channel?.alternatives?.[0]?.transcript;
    if (typeof text !== 'string') return;
    const trimmed = text.trim();
    if (frame.is_final === true) {
      if (trimmed) this.finals.push(trimmed);
      this.pending = '';
    } else {
      this.pending = trimmed;
    }
  }
}

export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export interface WebSocketLike {
  readyState: number;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: unknown) => void) | null;
  send(data: string | ArrayBuffer): void;
  close(): void;
}

export type WebSocketCtor = new (url: string, protocols?: string[]) => WebSocketLike;

type AudioContextCtor = new () => AudioContext;
type AudioWorkletNodeCtor = new (context: BaseAudioContext, name: string) => AudioWorkletNode;

export interface StartDictationOptions {
  key: string;
  lang: VoiceLang;
  onUpdate(final: string, interim: string): void;
  onError(message: string): void;
  fetchImpl?: FetchLike;
  WebSocketImpl?: WebSocketCtor;
}

export interface DictationSession {
  stop(): Promise<string>;
  cancel(): void;
}

class DictationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DictationError';
  }
}

async function getProtocols(key: string, fetchImpl: FetchLike): Promise<string[]> {
  try {
    const res = await fetchImpl(GRANT_URL, {
      method: 'POST',
      headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl_seconds: 30 }),
    });
    if (res.ok) {
      const data = await res.json();
      const token =
        typeof data === 'object' && data !== null && 'access_token' in data
          ? (data as { access_token?: unknown }).access_token
          : undefined;
      if (typeof token === 'string' && token !== '') return ['bearer', token];
      throw new DictationError(NETWORK);
    }
    if (res.status === 401 || res.status === 403) return ['token', key];
    throw new DictationError(KEY_REJECTED);
  } catch (err) {
    if (err instanceof DictationError) throw err;
    throw new DictationError(NETWORK);
  }
}

function connectSocket(
  ctor: WebSocketCtor,
  url: string,
  protocols: string[],
): Promise<WebSocketLike> {
  return new Promise((resolve, reject) => {
    let socket: WebSocketLike;
    try {
      socket = new ctor(url, protocols);
    } catch {
      reject(new DictationError(NETWORK));
      return;
    }
    let settled = false;
    socket.onopen = () => {
      if (settled) return;
      settled = true;
      resolve(socket);
    };
    socket.onerror = () => {
      if (settled) return;
      settled = true;
      reject(new DictationError(NETWORK));
    };
    socket.onclose = () => {
      if (settled) return;
      settled = true;
      reject(new DictationError(NETWORK));
    };
  });
}

function micError(err: unknown): DictationError {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name)
      : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return new DictationError(MIC_DENIED);
  }
  return new DictationError(MIC_FAILED);
}

async function openMic(): Promise<MediaStream> {
  try {
    return await globalThis.navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
  } catch (err) {
    throw micError(err);
  }
}

interface AudioRig {
  stop(): void;
}

function audioContextCtor(): AudioContextCtor | null {
  const scope = globalThis as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/** Same-origin worklet module (apps/web/public), so the CSP needs no blob: scripts. */
const WORKLET_URL = `${import.meta.env.BASE_URL}slate-mic-worklet.js`;

async function startAudio(
  stream: MediaStream,
  onSamples: (samples: Float32Array, sampleRate: number) => void,
): Promise<AudioRig> {
  const Ctor = audioContextCtor();
  if (!Ctor) throw new DictationError(MIC_FAILED);
  let ctx: AudioContext;
  try {
    ctx = new Ctor();
    await ctx.resume();
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    throw new DictationError(MIC_FAILED);
  }

  const cleanups: Array<() => void> = [];
  let source: MediaStreamAudioSourceNode | null = null;

  const WorkletNode = (globalThis as unknown as { AudioWorkletNode?: AudioWorkletNodeCtor })
    .AudioWorkletNode;
  try {
    source = ctx.createMediaStreamSource(stream);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    let workletReady = false;
    if (ctx.audioWorklet && typeof WorkletNode === 'function') {
      try {
        await ctx.audioWorklet.addModule(WORKLET_URL);
        const node = new WorkletNode(ctx, 'slate-mic');
        node.port.onmessage = (event: MessageEvent) => {
          onSamples(event.data as Float32Array, ctx.sampleRate);
        };
        source.connect(node);
        node.connect(mute);
        mute.connect(ctx.destination);
        cleanups.push(() => {
          node.port.onmessage = null;
          node.disconnect();
        });
        workletReady = true;
      } catch {
        // A missing module or an old engine: use the script processor instead.
      }
    }
    if (!workletReady) {
      const node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (event) => {
        onSamples(event.inputBuffer.getChannelData(0), ctx.sampleRate);
      };
      source.connect(node);
      node.connect(mute);
      mute.connect(ctx.destination);
      cleanups.push(() => {
        node.onaudioprocess = null;
        node.disconnect();
      });
    }
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    void ctx.close();
    throw new DictationError(MIC_FAILED);
  }

  return {
    stop() {
      for (const cleanup of cleanups) {
        try {
          cleanup();
        } catch {
          // Already torn down.
        }
      }
      try {
        source?.disconnect();
      } catch {
        // Already torn down.
      }
      try {
        stream.getTracks().forEach((track) => track.stop());
      } catch {
        // Already stopped.
      }
      try {
        void ctx.close();
      } catch {
        // Already closed.
      }
    },
  };
}

/**
 * Connect to Deepgram, stream the mic, and return a handle. Resolves once the socket is open;
 * rejects (after calling `onError`) if the mic, key or network is unusable.
 */
export async function startDictation(opts: StartDictationOptions): Promise<DictationSession> {
  const fail = (message: string): never => {
    opts.onError(message);
    throw new DictationError(message);
  };

  const fetchImpl = opts.fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined);
  const SocketCtor =
    opts.WebSocketImpl ?? (globalThis.WebSocket as unknown as WebSocketCtor | undefined);
  if (!fetchImpl || !SocketCtor) throw new DictationError(NETWORK);

  let stream: MediaStream;
  try {
    stream = await openMic();
  } catch (err) {
    return fail(err instanceof Error ? err.message : MIC_FAILED);
  }
  let rig: AudioRig | null = null;
  let socket: WebSocketLike | null = null;
  let stopped = false;
  const transcript = new Transcript();
  const pending: Float32Array[] = [];
  let pendingLength = 0;
  let sampleRate = 48000;

  function flush(rate: number): void {
    if (pendingLength === 0 || !socket || socket.readyState !== OPEN) return;
    const all = new Float32Array(pendingLength);
    let offset = 0;
    for (const chunk of pending) {
      all.set(chunk, offset);
      offset += chunk.length;
    }
    pending.length = 0;
    pendingLength = 0;
    const down = downsample(all, rate, 16000);
    if (down.length > 0) socket.send(floatTo16BitPCM(down));
  }

  function onSamples(samples: Float32Array, rate: number): void {
    if (stopped || !socket || socket.readyState !== OPEN) return;
    sampleRate = rate;
    pending.push(new Float32Array(samples));
    pendingLength += samples.length;
    if (pendingLength >= Math.max(1, Math.floor(rate / 10))) flush(rate);
  }

  try {
    rig = await startAudio(stream, onSamples);
  } catch (err) {
    stream.getTracks().forEach((track) => track.stop());
    return fail(err instanceof Error ? err.message : MIC_FAILED);
  }

  const teardown = (): void => {
    try {
      rig?.stop();
    } catch {
      // Already torn down.
    }
    try {
      socket?.close();
    } catch {
      // Already closed.
    }
  };

  let protocols: string[];
  try {
    protocols = await getProtocols(opts.key, fetchImpl);
  } catch (err) {
    teardown();
    return fail(err instanceof Error ? err.message : NETWORK);
  }

  try {
    socket = await connectSocket(SocketCtor, buildListenUrl(opts.lang), protocols);
  } catch (err) {
    teardown();
    return fail(err instanceof Error ? err.message : NETWORK);
  }

  const live = socket;
  const abort = (): void => {
    if (stopped) return;
    stopped = true;
    opts.onError(NETWORK);
    try {
      rig?.stop();
    } catch {
      // Already torn down.
    }
    try {
      live.close();
    } catch {
      // Already closed.
    }
  };

  live.onmessage = (event: { data: unknown }) => {
    try {
      const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      transcript.onMessage(data);
      opts.onUpdate(transcript.final, transcript.interim);
    } catch {
      // Malformed frame: Transcript ignores it too; nothing to do.
    }
  };
  live.onerror = abort;
  live.onclose = () => {
    if (!stopped) abort();
  };

  return {
    async stop(): Promise<string> {
      if (stopped) return transcript.final;
      stopped = true;
      try {
        rig?.stop();
      } catch {
        // Already torn down.
      }
      const ws = live;
      if (ws.readyState !== OPEN) {
        try {
          ws.close();
        } catch {
          // Already closed.
        }
        return transcript.final;
      }
      try {
        flush(sampleRate);
      } catch {
        // The socket may have gone away.
      }
      const closed = new Promise<void>((resolve) => {
        let done = false;
        const timer = setTimeout(finish, 3000);
        function finish(): void {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve();
        }
        ws.onclose = finish;
      });
      try {
        ws.send(JSON.stringify({ type: 'CloseStream' }));
      } catch {
        // Already closed: fall through to the close wait below.
      }
      await closed;
      try {
        ws.close();
      } catch {
        // Already closed.
      }
      return transcript.final;
    },
    cancel(): void {
      if (stopped) return;
      stopped = true;
      teardown();
    },
  };
}
