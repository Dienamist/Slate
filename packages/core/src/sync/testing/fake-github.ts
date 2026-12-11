import { utf8ToBase64 } from '../encoding';
import type { FetchLike } from '../github';

interface Commit {
  tree: string;
  parents: string[];
  message: string;
  date: string;
}

/**
 * In-memory GitHub Git Data API, served through a fetch function, so tests exercise the real
 * HTTP client and the engine together. Implements only the endpoints Slate uses.
 */
export class FakeGitHub {
  blobs = new Map<string, string>();
  trees = new Map<string, Map<string, string>>();
  commits = new Map<string, Commit>();
  head: string | null = null;
  offline = false;
  requests: string[] = [];
  /** Called before a request is answered (to inject races). */
  beforeRequest: ((method: string, path: string) => Promise<void> | void) | null = null;
  private seq = 0;

  constructor(
    readonly owner = 'owner',
    readonly repo = 'slate-notes',
    readonly branch = 'main',
  ) {}

  private id(prefix: string, content?: string): string {
    if (content !== undefined) {
      // Same content → same blob SHA, like Git.
      for (const [sha, c] of this.blobs) if (c === content) return sha;
    }
    this.seq++;
    return (prefix + this.seq.toString(16)).padStart(40, '0');
  }

  private etag(): string {
    return `W/"${this.head}"`;
  }

  // ── test helpers ──────────────────────────────────────────────────────────

  /** Commit directly, as if edited on github.com. null deletes. */
  commitFiles(files: Record<string, string | null>, message = 'web edit'): string {
    const base = this.head ? (this.trees.get(this.commits.get(this.head)!.tree) ?? new Map()) : new Map<string, string>();
    const next = new Map(base);
    for (const [path, content] of Object.entries(files)) {
      if (content === null) next.delete(path);
      else {
        const sha = this.id('b', content);
        this.blobs.set(sha, content);
        next.set(path, sha);
      }
    }
    const treeSha = this.id('t');
    this.trees.set(treeSha, next);
    const commitSha = this.id('c');
    this.commits.set(commitSha, { tree: treeSha, parents: this.head ? [this.head] : [], message, date: new Date(this.seq * 1000).toISOString() });
    this.head = commitSha;
    return commitSha;
  }

  files(): Record<string, string> {
    if (!this.head) return {};
    const tree = this.trees.get(this.commits.get(this.head)!.tree)!;
    return Object.fromEntries([...tree].map(([p, sha]) => [p, this.blobs.get(sha)!]));
  }

  commitCount(): number {
    let n = 0;
    for (let c = this.head; c; c = this.commits.get(c)?.parents[0] ?? null) n++;
    return n;
  }

  headMessage(): string | undefined {
    return this.head ? this.commits.get(this.head)?.message : undefined;
  }

  // ── fetch ─────────────────────────────────────────────────────────────────

  fetch: FetchLike = async (input, init) => {
    if (this.offline) throw new TypeError('Failed to fetch');
    const url = new URL(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    const prefix = `/repos/${this.owner}/${this.repo}`;
    if (!url.pathname.startsWith(prefix)) return json(404, { message: 'Not Found' });
    const path = url.pathname.slice(prefix.length);
    this.requests.push(`${method} ${path}`);
    await this.beforeRequest?.(method, path);
    const headers = new Headers(init?.headers);
    if (!headers.get('Authorization')?.startsWith('Bearer ')) return json(401, { message: 'Bad credentials' });
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    let m: RegExpMatchArray | null;

    if (method === 'GET' && path === '') {
      return json(200, { private: true, default_branch: this.branch, permissions: { push: true, pull: true } });
    }
    if (method === 'GET' && path === `/git/ref/heads/${this.branch}`) {
      if (!this.head) return json(409, { message: 'Git Repository is empty.' });
      if (headers.get('If-None-Match') === this.etag()) return new Response(null, { status: 304, headers: rate() });
      return json(200, { object: { sha: this.head, type: 'commit' } }, { ETag: this.etag() });
    }
    if (method === 'GET' && (m = path.match(/^\/git\/commits\/(\w+)$/))) {
      const c = this.commits.get(m[1]!);
      return c ? json(200, { sha: m[1], tree: { sha: c.tree }, parents: c.parents.map((sha) => ({ sha })) }) : json(404, { message: 'Not Found' });
    }
    if (method === 'GET' && (m = path.match(/^\/git\/trees\/(\w+)$/))) {
      const t = this.trees.get(m[1]!);
      if (!t) return json(404, { message: 'Not Found' });
      const dirs = new Set<string>();
      for (const p of t.keys()) p.split('/').slice(0, -1).forEach((_, i, a) => dirs.add(a.slice(0, i + 1).join('/')));
      const tree = [
        ...[...dirs].map((d) => ({ path: d, type: 'tree', sha: 'd'.repeat(40), mode: '040000' })),
        ...[...t].map(([p, sha]) => ({ path: p, type: 'blob', sha, mode: '100644' })),
      ];
      return json(200, { sha: m[1], tree, truncated: false });
    }
    if (method === 'GET' && (m = path.match(/^\/git\/blobs\/(\w+)$/))) {
      const b = this.blobs.get(m[1]!);
      if (b === undefined) return json(404, { message: 'Not Found' });
      return json(200, { sha: m[1], content: utf8ToBase64(b).replace(/(.{60})/g, '$1\n'), encoding: 'base64' });
    }
    if (method === 'POST' && path === '/git/blobs') {
      const content = String(body.content);
      const sha = this.id('b', content);
      this.blobs.set(sha, content);
      return json(201, { sha });
    }
    if (method === 'POST' && path === '/git/trees') {
      const base = body.base_tree ? this.trees.get(String(body.base_tree)) : new Map<string, string>();
      if (!base) return json(422, { message: 'base_tree not found' });
      const next = new Map(base);
      for (const e of body.tree as Array<{ path: string; sha: string | null }>) {
        if (e.sha === null) next.delete(e.path);
        else next.set(e.path, e.sha);
      }
      const sha = this.id('t');
      this.trees.set(sha, next);
      return json(201, { sha });
    }
    if (method === 'POST' && path === '/git/commits') {
      const sha = this.id('c');
      this.commits.set(sha, { tree: String(body.tree), parents: body.parents as string[], message: String(body.message), date: new Date(this.seq * 1000).toISOString() });
      return json(201, { sha });
    }
    if (method === 'PATCH' && path === `/git/refs/heads/${this.branch}`) {
      const sha = String(body.sha);
      if (!this.isAncestor(this.head, sha) && body.force !== true) return json(422, { message: 'Update is not a fast forward' });
      this.head = sha;
      return json(200, { object: { sha } });
    }
    if (method === 'GET' && path === '/commits') {
      const file = url.searchParams.get('path');
      const out: unknown[] = [];
      for (let c = this.head; c; c = this.commits.get(c)?.parents[0] ?? null) {
        const commit = this.commits.get(c)!;
        const parent = commit.parents[0] ? this.commits.get(commit.parents[0]) : undefined;
        const before = parent ? this.trees.get(parent.tree)?.get(file ?? '') : undefined;
        const after = this.trees.get(commit.tree)?.get(file ?? '');
        if (!file || before !== after) out.push({ sha: c, commit: { message: commit.message, author: { date: commit.date, name: 'slate' } } });
      }
      return json(200, out);
    }
    return json(404, { message: `fake: no route for ${method} ${path}` });
  };

  private isAncestor(ancestor: string | null, of: string): boolean {
    if (ancestor === null) return true;
    const stack = [of];
    while (stack.length) {
      const c = stack.pop()!;
      if (c === ancestor) return true;
      stack.push(...(this.commits.get(c)?.parents ?? []));
    }
    return false;
  }
}

function rate(): Record<string, string> {
  return { 'x-ratelimit-limit': '5000', 'x-ratelimit-remaining': '4999', 'x-ratelimit-reset': '1999999999' };
}

function json(status: number, data: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...rate(), ...extra } });
}
