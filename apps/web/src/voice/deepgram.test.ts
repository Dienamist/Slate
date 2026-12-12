import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildListenUrl,
  downsample,
  floatTo16BitPCM,
  startDictation,
  Transcript,
  type FetchLike,
  type WebSocketLike,
} from './deepgram';

function results(transcript: string, isFinal: boolean): unknown {
  return {
    type: 'Results',
    is_final: isFinal,
    speech_final: isFinal,
    channel: { alternatives: [{ transcript }] },
  };
}

class FakeTrack {
  stopped = false;
  stop(): void {
    this.stopped = true;
  }
}

class FakeStream {
  tracks = [new FakeTrack()];
  getTracks(): FakeTrack[] {
    return this.tracks;
  }
}

class FakeGain {
  gain = { value: 0 };
  connect(): void {
    // no-op
  }
  disconnect(): void {
    // no-op
  }
}

class FakeSource {
  connect(): void {
    // no-op
  }
  disconnect(): void {
    // no-op
  }
}

class FakeScriptNode {
  onaudioprocess: ((event: { inputBuffer: { getChannelData(n: number): Float32Array } }) => void) | null =
    null;
  connect(): void {
    // no-op
  }
  disconnect(): void {
    // no-op
  }
}

class FakeAudioContext {
  sampleRate = 48000;
  destination = {};
  closed = false;
  createMediaStreamSource(): FakeSource {
    return new FakeSource();
  }
  createGain(): FakeGain {
    return new FakeGain();
  }
  createScriptProcessor(): FakeScriptNode {
    return new FakeScriptNode();
  }
  async resume(): Promise<void> {
    // no-op
  }
  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }
}

class FakeWebSocket implements WebSocketLike {
  static instances: FakeWebSocket[] = [];
  url: string;
  protocols: string[];
  readyState = 0;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  sent: Array<string | ArrayBuffer> = [];

  constructor(url: string, protocols?: string[]) {
    this.url = url;
    this.protocols = protocols ?? [];
    FakeWebSocket.instances.push(this);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.({});
    }, 0);
  }

  send(data: string | ArrayBuffer): void {
    this.sent.push(data);
    if (typeof data === 'string' && data.includes('CloseStream')) {
      setTimeout(() => {
        this.readyState = 3;
        this.onclose?.({});
      }, 0);
    }
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({});
  }
}

function installAudio(): FakeStream {
  const stream = new FakeStream();
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: vi.fn(async () => stream) },
  });
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('AudioWorkletNode', undefined);
  return stream;
}

function grantOk(token = 'jwt-123'): FetchLike {
  return vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ access_token: token, expires_in: 30 }),
  })) as unknown as FetchLike;
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWebSocket.instances = [];
});

describe('buildListenUrl', () => {
  it('builds the Deepgram streaming URL for a language', () => {
    expect(buildListenUrl('ur')).toBe(
      'wss://api.deepgram.com/v1/listen?model=nova-3&language=ur&encoding=linear16&sample_rate=16000&channels=1&interim_results=true&smart_format=true&punctuate=true',
    );
    expect(buildListenUrl('multi')).toContain('language=multi');
    expect(buildListenUrl('en')).toContain('language=en');
  });
});

describe('downsample', () => {
  it('resamples to the requested length', () => {
    expect(downsample(new Float32Array(48000), 48000, 16000)).toHaveLength(16000);
    expect(downsample(new Float32Array(16000), 16000, 16000)).toHaveLength(16000);
    expect(downsample(new Float32Array(0), 48000, 16000)).toHaveLength(0);
  });

  it('averages each window and keeps a same-rate copy', () => {
    expect(Array.from(downsample(new Float32Array([0, 1, 0, 1]), 4, 2))).toEqual([0.5, 0.5]);
    expect(Array.from(downsample(new Float32Array([1, 1, 1, 1]), 4, 1))).toEqual([1]);

    const input = new Float32Array([0.25]);
    const copy = downsample(input, 16000, 16000);
    expect(copy).not.toBe(input);
    expect(copy[0]).toBeCloseTo(0.25);
  });
});

describe('floatTo16BitPCM', () => {
  it('clamps to [-1, 1] and writes little-endian signed 16-bit', () => {
    const buffer = floatTo16BitPCM(new Float32Array([1.5, -1.5, 0.5, -0.5, 0]));
    const view = new DataView(buffer);
    expect(buffer.byteLength).toBe(10);
    expect(view.getInt16(0, true)).toBe(32767);
    expect(view.getInt16(2, true)).toBe(-32768);
    expect(view.getInt16(4, true)).toBe(16384);
    expect(view.getInt16(6, true)).toBe(-16384);
    expect(view.getInt16(8, true)).toBe(0);
  });
});

describe('Transcript', () => {
  it('joins final segments and replaces the interim', () => {
    const transcript = new Transcript();
    transcript.onMessage(results('hel', false));
    expect(transcript.interim).toBe('hel');
    expect(transcript.final).toBe('');

    transcript.onMessage(results('hello', true));
    expect(transcript.final).toBe('hello');
    expect(transcript.interim).toBe('');

    transcript.onMessage(results('wor', false));
    expect(transcript.interim).toBe('wor');
    transcript.onMessage(results('world', true));
    expect(transcript.final).toBe('hello world');
    expect(transcript.interim).toBe('');
  });

  it('ignores malformed and unrelated messages', () => {
    const transcript = new Transcript();
    transcript.onMessage(results('keep', true));
    for (const junk of [
      null,
      undefined,
      'Results',
      { type: 'Other', channel: { alternatives: [{ transcript: 'nope' }] } },
      { type: 'Results' },
      { type: 'Results', channel: { alternatives: [] } },
      { type: 'Results', channel: { alternatives: [{ transcript: 42 }] } },
    ]) {
      transcript.onMessage(junk);
    }
    expect(transcript.final).toBe('keep');
    expect(transcript.interim).toBe('');
  });
});

describe('startDictation', () => {
  it('uses a bearer grant, reports words and closes the stream on stop', async () => {
    installAudio();
    const onUpdate = vi.fn();
    const onError = vi.fn();
    const session = await startDictation({
      key: 'dg-key',
      lang: 'multi',
      onUpdate,
      onError,
      fetchImpl: grantOk(),
      WebSocketImpl: FakeWebSocket,
    });

    const ws = FakeWebSocket.instances[0];
    expect(ws).toBeDefined();
    expect(ws?.protocols).toEqual(['bearer', 'jwt-123']);
    expect(ws?.url).toContain('language=multi');

    ws?.onmessage?.({ data: JSON.stringify(results('hello world', true)) });
    expect(onUpdate).toHaveBeenLastCalledWith('hello world', '');

    const text = await session.stop();
    expect(text).toBe('hello world');
    expect(ws?.sent.some((frame) => typeof frame === 'string' && frame.includes('CloseStream'))).toBe(
      true,
    );
    expect(onError).not.toHaveBeenCalled();
  });

  it('falls back to the token subprotocol when the grant is rejected', async () => {
    installAudio();
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status: 403,
      json: async () => ({}),
    })) as unknown as FetchLike;

    const session = await startDictation({
      key: 'dg-key',
      lang: 'ur',
      onUpdate: vi.fn(),
      onError: vi.fn(),
      fetchImpl,
      WebSocketImpl: FakeWebSocket,
    });

    const ws = FakeWebSocket.instances[0];
    expect(ws?.protocols).toEqual(['token', 'dg-key']);
    expect(ws?.url).toContain('language=ur');
    session.cancel();
  });

  it('explains a denied microphone', async () => {
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(async () => {
          const err = new Error('denied');
          err.name = 'NotAllowedError';
          throw err;
        }),
      },
    });
    const onError = vi.fn();
    await expect(
      startDictation({
        key: 'dg-key',
        lang: 'multi',
        onUpdate: vi.fn(),
        onError,
        fetchImpl: grantOk(),
        WebSocketImpl: FakeWebSocket,
      }),
    ).rejects.toThrow("Slate can't use the microphone.");
    expect(onError).toHaveBeenCalledWith(
      "Slate can't use the microphone. Allow it in Settings → Safari → Microphone (or the browser's site settings).",
    );
    expect(FakeWebSocket.instances).toHaveLength(0);
  });

  it('reports the network when the grant cannot be reached', async () => {
    installAudio();
    const fetchImpl = vi.fn(async () => {
      throw new Error('offline');
    }) as unknown as FetchLike;
    const onError = vi.fn();
    await expect(
      startDictation({
        key: 'dg-key',
        lang: 'multi',
        onUpdate: vi.fn(),
        onError,
        fetchImpl,
        WebSocketImpl: FakeWebSocket,
      }),
    ).rejects.toThrow('Could not reach Deepgram.');
    expect(onError).toHaveBeenCalledWith('Could not reach Deepgram.');
    expect(FakeWebSocket.instances).toHaveLength(0);
  });
});
