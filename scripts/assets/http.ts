/**
 * A polite HTTP client for the asset fetcher: one request at a time, a minimum gap per host,
 * retries with backoff on 429/5xx (honouring Retry-After), and an identifying User-Agent, as
 * Poly Haven's and ambientCG's API terms ask.
 */

export type Http = {
  getJson: (url: string) => Promise<unknown>;
  getBytes: (url: string) => Promise<Uint8Array>;
};

export type HttpOptions = {
  readonly fetch?: typeof globalThis.fetch;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
  /** Minimum time between two requests to the same host. */
  readonly minIntervalMs?: number;
  readonly retries?: number;
  readonly timeoutMs?: number;
  readonly log?: (msg: string) => void;
};

export const USER_AGENT =
  'DeadSignal-asset-pipeline/1.0 (+https://github.com/arunishrajput/dead-signal)';

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);

export function createHttp(opts: HttpOptions = {}): Http {
  const doFetch = opts.fetch ?? globalThis.fetch;
  const sleep = opts.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;
  const minIntervalMs = opts.minIntervalMs ?? 500;
  const retries = opts.retries ?? 3;
  const timeoutMs = opts.timeoutMs ?? 120_000;
  const lastByHost = new Map<string, number>();

  async function request(url: string): Promise<Response> {
    const host = new URL(url).host;
    for (let attempt = 0; ; attempt++) {
      const wait = (lastByHost.get(host) ?? Number.NEGATIVE_INFINITY) + minIntervalMs - now();
      if (wait > 0) await sleep(wait);
      lastByHost.set(host, now());
      let res: Response | undefined;
      let error: unknown;
      try {
        res = await doFetch(url, {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        error = err;
      }
      if (res?.ok) return res;
      const retryable = res === undefined || RETRYABLE.has(res.status);
      if (!retryable || attempt >= retries) {
        const why = res ? `HTTP ${res.status}` : String(error);
        throw new Error(`GET ${url} failed: ${why}`);
      }
      const after = Number(res?.headers.get('retry-after'));
      const backoffMs = Number.isFinite(after) && after > 0 ? after * 1000 : 1000 * 2 ** attempt;
      opts.log?.(`  retry ${attempt + 1}/${retries} in ${backoffMs} ms: ${url}`);
      await sleep(backoffMs);
    }
  }

  return {
    getJson: async (url) => (await request(url)).json(),
    getBytes: async (url) => new Uint8Array(await (await request(url)).arrayBuffer()),
  };
}
