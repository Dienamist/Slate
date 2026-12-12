import type { z } from 'zod';

/**
 * OpenAI-compatible chat client (SPEC §8.1). Direct mode: the browser calls the provider with a key
 * from the device vault. api.deepseek.com and api.deepgram.com both allow CORS from the app origin
 * (checked 2026-12-12), so no relay is needed. Every structured answer is validated with zod;
 * a failed validation is retried once with the error, then surfaced with the raw text.
 */
export interface AiSettings {
  baseUrl: string;
  fastModel: string;
  strongModel: string;
  /** Auto-apply ops with confidence ≥ 0.95. Off by default (SPEC §8.2). */
  autoApply: boolean;
  /** Stable per-device id. OpenCode Go routes and caches by it (`x-opencode-session`). */
  sessionId?: string;
}

// Model IDs checked at api-docs.deepseek.com on 2026-12-12: deepseek-flash (V4.1 Flash), deepseek-v4-pro.
export const DEFAULT_AI_SETTINGS: AiSettings = {
  baseUrl: 'https://api.deepseek.com',
  fastModel: 'deepseek-flash',
  strongModel: 'deepseek-v4-pro',
  autoApply: false,
};

export type AiProviderId = 'deepseek' | 'opencode-go' | 'openrouter';

export interface AiProvider {
  id: AiProviderId;
  label: string;
  baseUrl: string;
  fastModel: string;
  strongModel: string;
}

/**
 * Built-in providers. IDs checked 2026-12-12: DeepSeek at api-docs.deepseek.com; OpenCode Go and
 * OpenRouter at models.dev. OpenCode Go sends no CORS headers, so a browser can only reach it
 * through the relay (SPEC §12); the address field takes the relay URL once it exists.
 */
export const AI_PROVIDERS: readonly AiProvider[] = [
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', fastModel: 'deepseek-flash', strongModel: 'deepseek-v4-pro' },
  {
    id: 'opencode-go',
    label: 'OpenCode Go',
    baseUrl: 'https://opencode.ai/inference/go/openai/v1',
    fastModel: 'deepseek-v4.1-flash',
    strongModel: 'deepseek-v4-pro',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    fastModel: 'deepseek/deepseek-v4.1-flash',
    strongModel: 'deepseek/deepseek-v4-pro',
  },
];

/** Which built-in provider an address belongs to, or null for a custom address (e.g. a relay). */
export function providerFor(baseUrl: string): AiProviderId | null {
  let host: string;
  try {
    host = new URL(baseUrl).hostname;
  } catch {
    return null;
  }
  if (/(^|\.)deepseek\.com$/.test(host)) return 'deepseek';
  if (host === 'opencode.ai') return 'opencode-go';
  if (host === 'openrouter.ai') return 'openrouter';
  return null;
}

export interface Usage {
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
}

export type AiErrorKind = 'key' | 'balance' | 'rate' | 'network' | 'server' | 'format' | 'config';

export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: AiErrorKind,
    /** The model's raw reply, when it could not be validated (shown to the user as-is). */
    readonly raw?: string,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  settings: AiSettings;
  key: string;
  tier: 'fast' | 'strong';
  messages: ChatMessage[];
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ChatResult<T> {
  data: T;
  text: string;
  usage: Usage;
  model: string;
}

/** Only https endpoints get the key (http only for localhost, i.e. tests and local servers). */
export function checkBaseUrl(baseUrl: string): URL {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new AiError('The AI address is not a valid URL.', 'config');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new AiError('The AI address must start with https://', 'config');
  if (url.username || url.password) throw new AiError('The AI address must not contain a user name or password.', 'config');
  return url;
}

function endpoint(baseUrl: string): string {
  const url = checkBaseUrl(baseUrl);
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}/chat/completions`;
}

async function callOnce(opts: ChatOptions, messages: ChatMessage[]): Promise<{ text: string; usage: Usage; model: string }> {
  if (!opts.key) throw new AiError('No AI key on this device. Add one in Settings → AI.', 'key');
  const model = opts.tier === 'fast' ? opts.settings.fastModel : opts.settings.strongModel;
  const body: Record<string, unknown> = { model, messages, response_format: { type: 'json_object' }, stream: false };
  // DeepSeek models think by default; structured answers don't need it and come back faster without.
  const provider = providerFor(checkBaseUrl(opts.settings.baseUrl).href);
  if (provider === 'deepseek') body.thinking = { type: 'disabled' };
  const headers: Record<string, string> = { Authorization: `Bearer ${opts.key}`, 'Content-Type': 'application/json' };
  // OpenCode Go refuses requests without a stable session id (400 MissingSessionID, checked 2026-12-12).
  if (provider === 'opencode-go') headers['x-opencode-session'] = opts.settings.sessionId || 'slate';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 90_000);
  const onAbort = () => ctrl.abort();
  opts.signal?.addEventListener('abort', onAbort);
  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(endpoint(opts.settings.baseUrl), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch {
    if (opts.signal?.aborted) throw new AiError('Cancelled.', 'network');
    if (ctrl.signal.aborted) throw new AiError('The AI took too long to answer.', 'network');
    if (provider === 'opencode-go') {
      throw new AiError('OpenCode Go does not accept calls from a web page. It works once the Slate relay is set up; put the relay address in Settings → AI.', 'network');
    }
    throw new AiError('Could not reach the AI. Check your connection.', 'network');
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new AiError('The AI provider rejected the key.', 'key');
    if (res.status === 402) throw new AiError('The AI account is out of balance.', 'balance');
    if (res.status === 429) throw new AiError('Too many AI requests right now. Try again in a minute.', 'rate');
    throw new AiError(`The AI provider answered ${res.status}.`, 'server');
  }
  let json: {
    model?: string;
    choices?: Array<{ message?: { content?: string | null } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
  };
  try {
    json = await res.json();
  } catch {
    throw new AiError('The AI provider sent an unreadable answer.', 'server');
  }
  const text = json.choices?.[0]?.message?.content ?? '';
  const u = json.usage ?? {};
  return {
    text,
    model: json.model ?? model,
    usage: {
      promptTokens: u.prompt_tokens ?? 0,
      completionTokens: u.completion_tokens ?? 0,
      cachedTokens: u.prompt_cache_hit_tokens ?? u.prompt_tokens_details?.cached_tokens ?? 0,
    },
  };
}

function addUsage(a: Usage, b: Usage): Usage {
  return { promptTokens: a.promptTokens + b.promptTokens, completionTokens: a.completionTokens + b.completionTokens, cachedTokens: a.cachedTokens + b.cachedTokens };
}

function parseAgainst<T>(schema: z.ZodType<T>, text: string): { ok: true; data: T } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch (err) {
    return { ok: false, error: `not valid JSON (${(err as Error).message})` };
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, data: parsed.data };
  const issues = parsed.error.issues.slice(0, 8).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
  return { ok: false, error: issues.join('; ') };
}

/** One JSON chat call validated against `schema`; one retry that tells the model what was wrong. */
export async function chatValidated<T>(schema: z.ZodType<T>, opts: ChatOptions): Promise<ChatResult<T>> {
  const first = await callOnce(opts, opts.messages);
  const a = parseAgainst(schema, first.text);
  if (a.ok) return { data: a.data, text: first.text, usage: first.usage, model: first.model };
  const retryMessages: ChatMessage[] = [
    ...opts.messages,
    { role: 'assistant', content: first.text },
    { role: 'user', content: `That JSON did not match the required shape: ${a.error}. Reply again with corrected JSON only.` },
  ];
  const second = await callOnce(opts, retryMessages);
  const usage = addUsage(first.usage, second.usage);
  const b = parseAgainst(schema, second.text);
  if (b.ok) return { data: b.data, text: second.text, usage, model: second.model };
  throw new AiError(`The AI answer could not be used (${b.error}).`, 'format', second.text);
}

// USD per million tokens at DeepSeek's peak rate (off-peak is half), api-docs.deepseek.com 2026-12-12.
const PRICES: Record<string, { hit: number; miss: number; out: number }> = {
  'deepseek-flash': { hit: 0.006, miss: 0.3, out: 1.2 },
  'deepseek-v4-flash': { hit: 0.006, miss: 0.3, out: 1.2 },
  'deepseek-v4-pro': { hit: 0.044, miss: 1.32, out: 3.96 },
};

/** Upper-bound cost in USD for the meter; null for a model without a known price. */
export function estimateCost(model: string, usage: Usage): number | null {
  const key = Object.keys(PRICES).find((k) => model === k || model.startsWith(`${k}-`));
  const p = key ? PRICES[key] : undefined;
  if (!p) return null;
  const miss = Math.max(0, usage.promptTokens - usage.cachedTokens);
  return (usage.cachedTokens * p.hit + miss * p.miss + usage.completionTokens * p.out) / 1_000_000;
}
