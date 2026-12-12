import { describe, expect, it } from 'vitest';
import { appendCapture } from '../inbox';
import { newList, parseList, serializeList } from '../formats/list';
import { applyOps, unsortedCaptures, type FileAccess } from './executor';
import { Op, OpsResponse } from './ops';
import { AI_PROVIDERS, AiError, chatValidated, checkBaseUrl, DEFAULT_AI_SETTINGS, estimateCost, providerFor } from './provider';
import { buildSortContext, sortInbox } from './sort';

const TASKS = serializeList({
  ...newList({
    title: 'Tasks',
    columns: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'due', label: 'Due', type: 'datetime' },
      { key: 'area', label: 'Area', type: 'select', options: ['Business', 'School', 'Life'] },
      { key: 'status', label: 'Status', type: 'select', options: ['Todo', 'Done'] },
    ],
    views: [],
  }),
  rows: [{ id: 'aa11', title: 'Old', due: '', area: 'Life', status: 'Done' }],
});
const CLIENTS = serializeList({
  ...newList({
    title: 'Clients',
    columns: [
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'stage', label: 'Stage', type: 'select', options: ['Lead', 'Active', 'Paused'] },
      { key: 'next', label: 'Next step', type: 'date' },
    ],
    views: [],
  }),
  rows: [{ id: 'k3f9', name: 'Ahmed', stage: 'Lead', next: '' }],
});

function memFiles(init: Record<string, string>): FileAccess & { files: Record<string, string | null> } {
  const files: Record<string, string | null> = { ...init };
  return {
    files,
    async read(p) {
      return files[p] ?? null;
    },
    async update(p, fn) {
      const out = fn(files[p] ?? null);
      files[p] = out;
      return out;
    },
  };
}

function fakeFetch(replies: Array<{ status?: number; content?: string }>, seen: unknown[] = []): typeof fetch {
  let i = 0;
  return (async (_url: string, init: RequestInit) => {
    seen.push(JSON.parse(String(init.body)));
    const r = replies[Math.min(i++, replies.length - 1)]!;
    const body = { model: 'deepseek-flash', choices: [{ message: { content: r.content ?? '' } }], usage: { prompt_tokens: 1000, completion_tokens: 100, prompt_cache_hit_tokens: 400 } };
    return new Response(JSON.stringify(body), { status: r.status ?? 200 });
  }) as unknown as typeof fetch;
}

describe('provider', () => {
  it('only sends keys over https (http only for localhost) and never to URLs with credentials', () => {
    expect(() => checkBaseUrl('http://api.deepseek.com')).toThrow(AiError);
    expect(() => checkBaseUrl('https://user:pw@api.deepseek.com')).toThrow(AiError);
    expect(checkBaseUrl('http://localhost:8080').hostname).toBe('localhost');
  });

  it('retries once with the validation error, then succeeds', async () => {
    const seen: Array<{ messages: Array<{ content: string }>; thinking?: unknown; response_format: unknown }> = [];
    const res = await chatValidated(OpsResponse, {
      settings: DEFAULT_AI_SETTINGS,
      key: 'k',
      tier: 'fast',
      messages: [{ role: 'user', content: 'hi' }],
      fetchImpl: fakeFetch([{ content: '{"ops":[{"op":"nope"}]}' }, { content: '{"ops":[]}' }], seen),
    });
    expect(res.data.ops).toEqual([]);
    expect(seen).toHaveLength(2);
    expect(seen[1]!.messages.at(-1)!.content).toMatch(/did not match/);
    expect(seen[0]!.thinking).toEqual({ type: 'disabled' });
    expect(seen[0]!.response_format).toEqual({ type: 'json_object' });
    expect(res.usage.promptTokens).toBe(2000);
  });

  it('OpenCode Go gets its session header and no DeepSeek thinking flag', async () => {
    const go = AI_PROVIDERS.find((p) => p.id === 'opencode-go')!;
    const calls: Array<{ url: string; headers: Record<string, string>; body: { thinking?: unknown; model: string } }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ops":[]}' } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    await chatValidated(OpsResponse, {
      settings: { ...DEFAULT_AI_SETTINGS, ...go, sessionId: 'dev-1' },
      key: 'k',
      tier: 'fast',
      messages: [],
      fetchImpl,
    });
    expect(calls[0]!.url).toBe('https://opencode.ai/inference/go/openai/v1/chat/completions');
    expect(calls[0]!.headers['x-opencode-session']).toBe('dev-1');
    expect(calls[0]!.body.thinking).toBeUndefined();
    expect(calls[0]!.body.model).toBe('deepseek-v4.1-flash');
  });

  it('a blocked OpenCode Go call explains the relay instead of blaming the connection', async () => {
    const go = AI_PROVIDERS.find((p) => p.id === 'opencode-go')!;
    const err = await chatValidated(OpsResponse, {
      settings: { ...DEFAULT_AI_SETTINGS, ...go },
      key: 'k',
      tier: 'fast',
      messages: [],
      fetchImpl: (async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch,
    }).catch((e: unknown) => e);
    expect((err as AiError).message).toMatch(/relay/);
  });

  it('recognises the built-in providers by address', () => {
    expect(providerFor('https://api.deepseek.com')).toBe('deepseek');
    expect(providerFor('https://opencode.ai/inference/go/openai/v1')).toBe('opencode-go');
    expect(providerFor('https://openrouter.ai/api/v1')).toBe('openrouter');
    expect(providerFor('https://slate-relay.example.workers.dev/ai')).toBeNull();
  });

  it('gives up after the retry and keeps the raw text', async () => {
    const err = await chatValidated(OpsResponse, {
      settings: DEFAULT_AI_SETTINGS,
      key: 'k',
      tier: 'fast',
      messages: [],
      fetchImpl: fakeFetch([{ content: 'sorry, here you go: ops' }]),
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).kind).toBe('format');
    expect((err as AiError).raw).toBe('sorry, here you go: ops');
  });

  it('maps HTTP errors to plain messages', async () => {
    const run = (status: number) =>
      chatValidated(OpsResponse, { settings: DEFAULT_AI_SETTINGS, key: 'k', tier: 'fast', messages: [], fetchImpl: fakeFetch([{ status }]) }).catch((e: AiError) => e.kind);
    expect(await run(401)).toBe('key');
    expect(await run(402)).toBe('balance');
    expect(await run(429)).toBe('rate');
    expect(await run(500)).toBe('server');
  });

  it('estimates cost from cache hits, misses and output', () => {
    expect(estimateCost('deepseek-flash', { promptTokens: 1_000_000, cachedTokens: 0, completionTokens: 0 })).toBeCloseTo(0.3);
    expect(estimateCost('some-other-model', { promptTokens: 1, cachedTokens: 0, completionTokens: 1 })).toBeNull();
  });
});

describe('ops schema', () => {
  it('rejects paths outside the notes areas', () => {
    expect(Op.safeParse({ op: 'add_row', list: '../.git/config', values: {} }).success).toBe(false);
    expect(Op.safeParse({ op: 'add_row', list: '.slate/config.yml', values: {} }).success).toBe(false);
    expect(Op.safeParse({ op: 'append_note', path: 'notes/../x.md', markdown: 'x' }).success).toBe(false);
    expect(Op.safeParse({ op: 'append_note', path: 'notes/ideas.md', markdown: 'x' }).success).toBe(true);
  });
  it('coerces numbers and booleans in values to strings and defaults missing fields', () => {
    const r = Op.parse({ op: 'add_task', values: { title: 'x', priority: 1 } });
    expect(r).toMatchObject({ values: { title: 'x', priority: '1' }, confidence: 0.5, from: [] });
  });
});

describe('applyOps', () => {
  it('adds, updates, appends and marks the source captures sorted', async () => {
    let inbox = appendCapture(null, { time: '09:00', kind: 'text', device: 'ipad', text: 'call printer friday' });
    inbox = appendCapture(inbox, { time: '09:05', kind: 'voice', device: 'ipad', text: 'ahmed is active now' });
    inbox = appendCapture(inbox, { time: '09:06', kind: 'text', device: 'ipad', text: 'idea: dark mode stand' });
    const fs = memFiles({ 'tasks/tasks.md': TASKS, 'business/clients.md': CLIENTS, 'inbox/2026-12-12.md': inbox });
    const caps = unsortedCaptures(inbox);
    const ops = OpsResponse.parse({
      ops: [
        { op: 'add_task', values: { title: 'Call the printer', due: '2026-12-18T10:00', area: 'business', extra: 'x' }, confidence: 0.9, why: 'task', from: [1] },
        { op: 'update_row', list: 'business/clients.md', id: 'k3f9', set: { stage: 'Active' }, confidence: 0.95, why: 'status', from: [2] },
        { op: 'append_note', path: 'notes/ideas.md', markdown: '- Dark mode for stand', confidence: 0.8, why: 'idea', from: [3] },
      ],
    }).ops;
    const results = await applyOps(ops, fs, { path: 'inbox/2026-12-12.md', captureLines: caps.map((c) => c.line) });
    expect(results.map((r) => r.ok)).toEqual([true, true, true]);
    expect(results[0]!.dropped).toEqual(['extra']);
    const tasks = parseList(fs.files['tasks/tasks.md']!);
    expect(tasks.rows.at(-1)).toMatchObject({ title: 'Call the printer', due: '2026-12-18T10:00', area: 'Business' });
    expect(parseList(fs.files['business/clients.md']!).rows[0]!.stage).toBe('Active');
    expect(fs.files['notes/ideas.md']).toBe('- Dark mode for stand\n');
    expect(unsortedCaptures(fs.files['inbox/2026-12-12.md']!)).toEqual([]);
  });

  it('refuses bad option values, bad dates and missing rows, without touching the file', async () => {
    const fs = memFiles({ 'tasks/tasks.md': TASKS, 'business/clients.md': CLIENTS });
    const ops = OpsResponse.parse({
      ops: [
        { op: 'update_row', list: 'business/clients.md', id: 'k3f9', set: { stage: 'Hot' } },
        { op: 'add_task', values: { title: 'x', due: 'next friday' } },
        { op: 'update_row', list: 'business/clients.md', id: 'zzzz', set: { stage: 'Lead' } },
        { op: 'add_row', list: 'business/missing.md', values: { name: 'x' } },
      ],
    }).ops;
    const results = await applyOps(ops, fs);
    expect(results.map((r) => r.ok)).toEqual([false, false, false, false]);
    expect(results[0]!.error).toMatch(/not an option/);
    expect(results[1]!.error).toMatch(/date and time/);
    expect(results[2]!.error).toMatch(/no longer/);
    expect(results[3]!.error).toMatch(/not a list/);
    expect(fs.files['business/clients.md']).toBe(CLIENTS);
    expect(fs.files['tasks/tasks.md']).toBe(TASKS);
  });
});

describe('sort', () => {
  const input = {
    today: '2026-12-12',
    weekday: 'Saturday',
    now: '10:00',
    timeZone: 'Asia/Karachi',
    inboxText: appendCapture(null, { time: '09:00', kind: 'voice', device: 'ipad', text: 'ahmed replied, send quote monday' }),
    lists: { 'tasks/tasks.md': TASKS, 'business/clients.md': CLIENTS, 'notes/x.md': 'not a list' },
    notePaths: ['notes/ideas.md'],
  };

  it('builds a compact context: captures numbered, list columns with options, open rows only', () => {
    const ctx = buildSortContext(input);
    expect(ctx.text).toContain('1. [09:00, voice] ahmed replied, send quote monday');
    expect(ctx.text).toContain('stage (select: Lead | Active | Paused');
    expect(ctx.text).toContain('k3f9,Ahmed,Lead,');
    expect(ctx.text).not.toContain('aa11'); // done task left out
    expect(ctx.text).toContain('notes/ideas.md');
    expect(ctx.captureCount).toBe(1);
  });

  it('runs end to end against a fake provider', async () => {
    const reply = JSON.stringify({ ops: [{ op: 'add_task', values: { title: 'Send quote to Ahmed', due: '2026-12-14T10:00' }, confidence: 0.9, why: 'x', from: [1] }] });
    const res = await sortInbox({ settings: DEFAULT_AI_SETTINGS, key: 'k', input, fetchImpl: fakeFetch([{ content: reply }]) });
    expect(res.ops).toHaveLength(1);
    expect(res.cost).toBeGreaterThan(0);
    expect(res.contextSent).toContain('Captures to sort');
  });

  it('does not call the AI when nothing is unsorted', async () => {
    const res = await sortInbox({ settings: DEFAULT_AI_SETTINGS, key: 'k', input: { ...input, inboxText: null }, fetchImpl: fakeFetch([{ status: 500 }]) });
    expect(res.ops).toEqual([]);
  });
});

