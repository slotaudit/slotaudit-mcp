export const USER_AGENT = "slotaudit-mcp/0.2 (+https://slotaudit.com/data)";
export const DEFAULT_BASE_URL = "https://slotaudit.com";

export class NotFoundError extends Error {
  constructor(public readonly url: string) {
    super(`Not found: ${url}`);
    this.name = "NotFoundError";
  }
}

export class SlotAuditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SlotAuditError";
  }
}

export interface ClientOptions {
  baseUrl?: string;
  ttlMs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

type Entry = { at: number; value: unknown } | { at: number; missing: true };

/** Small read-only JSON client with an in-memory cache (404s are cached too). */
export class SlotAuditClient {
  readonly baseUrl: string;
  private readonly ttlMs: number;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly now: () => number;
  private readonly cache = new Map<string, Entry>();

  constructor(opts: ClientOptions = {}) {
    this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    // The data page asks clients to fetch a file at most once an hour.
    this.ttlMs = opts.ttlMs ?? 60 * 60 * 1000;
    this.timeoutMs = opts.timeoutMs ?? 15_000;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.now = opts.now ?? Date.now;
  }

  /** Resolve a site-relative path or pass an absolute URL through. */
  url(pathOrUrl: string): string {
    return /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : `${this.baseUrl}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
  }

  async getJson<T>(path: string): Promise<T> {
    const url = this.url(path);
    const hit = this.cache.get(url);
    if (hit && this.now() - hit.at < this.ttlMs) {
      if ("missing" in hit) throw new NotFoundError(url);
      return hit.value as T;
    }
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      throw new SlotAuditError(
        timedOut
          ? `SlotAudit did not answer within ${Math.round(this.timeoutMs / 1000)} seconds (${url}). Try again later.`
          : `Could not reach SlotAudit (${url}): ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    if (res.status === 404) {
      this.cache.set(url, { at: this.now(), missing: true });
      throw new NotFoundError(url);
    }
    if (!res.ok) throw new SlotAuditError(`SlotAudit answered HTTP ${res.status} for ${url}.`);
    let value: unknown;
    try {
      value = await res.json();
    } catch {
      throw new SlotAuditError(`SlotAudit returned something that is not JSON for ${url}.`);
    }
    this.cache.set(url, { at: this.now(), value });
    return value as T;
  }
}
