import { base64ToUtf8 } from './encoding';

export interface RepoRef {
  owner: string;
  repo: string;
  branch: string;
}

export interface RateLimit {
  limit: number;
  remaining: number;
  resetAt: number; // epoch ms
}

export interface TreeEntry {
  path: string;
  sha: string;
  type: 'blob' | 'tree' | 'commit';
}

export type TreeChange = { path: string; sha: string | null };

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

/** Thrown when the network itself is unreachable (offline, DNS, CORS). */
export class OfflineError extends Error {
  constructor(cause?: unknown) {
    super('offline', { cause });
    this.name = 'OfflineError';
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Minimal GitHub REST client for the Git Data API (SPEC §4.3).
 * The token never goes in a URL or a log line.
 */
export class GitHubClient {
  rateLimit: RateLimit | null = null;
  requestCount = 0;
  private readonly fetchFn: FetchLike;

  constructor(
    readonly repo: RepoRef,
    private readonly token: string,
    fetchFn?: FetchLike,
    private readonly apiBase = 'https://api.github.com',
  ) {
    this.fetchFn = fetchFn ?? ((i, init) => fetch(i, init));
  }

  private get base(): string {
    return `${this.apiBase}/repos/${encodeURIComponent(this.repo.owner)}/${encodeURIComponent(this.repo.repo)}`;
  }

  private async req(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<Response> {
    let res: Response;
    try {
      res = await this.fetchFn(`${this.base}${path}`, {
        method,
        cache: 'no-store',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${this.token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...extra,
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch (err) {
      throw new OfflineError(err);
    }
    this.requestCount++;
    const limit = res.headers.get('x-ratelimit-limit');
    const remaining = res.headers.get('x-ratelimit-remaining');
    const reset = res.headers.get('x-ratelimit-reset');
    if (limit && remaining && reset) this.rateLimit = { limit: +limit, remaining: +remaining, resetAt: +reset * 1000 };
    return res;
  }

  private async json<T>(res: Response): Promise<T> {
    if (!res.ok) {
      let msg = res.statusText;
      try {
        msg = ((await res.json()) as { message?: string }).message ?? msg;
      } catch {
        /* non-JSON error */
      }
      throw new GitHubError(res.status, msg);
    }
    return (await res.json()) as T;
  }

  /** Verifies the token can read and write the repo. Throws GitHubError on 401/403/404. */
  async checkAccess(): Promise<{ private: boolean; canPush: boolean; defaultBranch: string }> {
    const data = await this.json<{ private: boolean; default_branch: string; permissions?: { push?: boolean } }>(await this.req('GET', ''));
    return { private: data.private, canPush: data.permissions?.push === true, defaultBranch: data.default_branch };
  }

  /** Conditional ref read. Returns 'not-modified' on 304 (free against the rate limit), 'empty' for a repo with no commits. */
  async getHead(etag: string | null): Promise<{ sha: string; etag: string | null } | 'not-modified' | 'empty'> {
    const res = await this.req('GET', `/git/ref/heads/${encodeURIComponent(this.repo.branch)}`, undefined, etag ? { 'If-None-Match': etag } : {});
    if (res.status === 304) return 'not-modified';
    if (res.status === 404 || res.status === 409) return 'empty';
    const data = await this.json<{ object: { sha: string } }>(res);
    return { sha: data.object.sha, etag: res.headers.get('etag') };
  }

  async getCommitTree(commitSha: string): Promise<string> {
    const data = await this.json<{ tree: { sha: string } }>(await this.req('GET', `/git/commits/${commitSha}`));
    return data.tree.sha;
  }

  async getTree(treeSha: string): Promise<TreeEntry[]> {
    const data = await this.json<{ tree: TreeEntry[]; truncated: boolean }>(await this.req('GET', `/git/trees/${treeSha}?recursive=1`));
    if (data.truncated) throw new GitHubError(413, 'Repository tree too large for a recursive read');
    return data.tree;
  }

  async getBlob(sha: string): Promise<string> {
    const data = await this.json<{ content: string; encoding: string }>(await this.req('GET', `/git/blobs/${sha}`));
    if (data.encoding !== 'base64') throw new GitHubError(500, `unexpected blob encoding ${data.encoding}`);
    return base64ToUtf8(data.content);
  }

  async createBlob(content: string): Promise<string> {
    const data = await this.json<{ sha: string }>(await this.req('POST', '/git/blobs', { content, encoding: 'utf-8' }));
    return data.sha;
  }

  async createTree(baseTree: string | null, changes: TreeChange[]): Promise<string> {
    const tree = changes.map((c) => ({ path: c.path, mode: '100644', type: 'blob', sha: c.sha }));
    const data = await this.json<{ sha: string }>(await this.req('POST', '/git/trees', baseTree ? { base_tree: baseTree, tree } : { tree }));
    return data.sha;
  }

  async createCommit(message: string, tree: string, parents: string[]): Promise<string> {
    const data = await this.json<{ sha: string }>(await this.req('POST', '/git/commits', { message, tree, parents }));
    return data.sha;
  }

  /** Fast-forward only. Returns false when another device pushed first. */
  async updateHead(sha: string): Promise<boolean> {
    const res = await this.req('PATCH', `/git/refs/heads/${encodeURIComponent(this.repo.branch)}`, { sha, force: false });
    if (res.status === 422 || res.status === 409) return false;
    await this.json(res);
    return true;
  }

  async listCommits(path: string, perPage = 30): Promise<Array<{ sha: string; message: string; date: string; author: string }>> {
    const q = new URLSearchParams({ path, sha: this.repo.branch, per_page: String(perPage) });
    const data = await this.json<Array<{ sha: string; commit: { message: string; author: { date: string; name: string } } }>>(
      await this.req('GET', `/commits?${q.toString()}`),
    );
    return data.map((c) => ({ sha: c.sha, message: c.commit.message, date: c.commit.author.date, author: c.commit.author.name }));
  }

  /** File content at a given commit (History view). Returns null if the file did not exist. */
  async getFileAt(path: string, commitSha: string): Promise<string | null> {
    const tree = await this.getTree(await this.getCommitTree(commitSha));
    const entry = tree.find((e) => e.path === path && e.type === 'blob');
    return entry ? this.getBlob(entry.sha) : null;
  }
}
