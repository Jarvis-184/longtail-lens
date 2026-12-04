/**
 * CoinGecko v3 + GeckoTerminal v2 REST client.
 * Free tier only: works keyless (public rate limits) or with a demo/Analyst
 * key via COINGECKO_API_KEY. Every response is cached on disk so a memo can
 * be regenerated without re-hitting the API, and every fetch records the
 * exact URL so figures can be traced back to their source.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const CG_BASE = "https://api.coingecko.com/api/v3";
const GT_BASE = "https://api.geckoterminal.com/api/v2";
const CACHE_DIR = process.env.LENS_CACHE ?? "/tmp/lens-cache";
const MIN_INTERVAL_MS = Number(process.env.LENS_MIN_INTERVAL_MS ?? 2500); // polite keyless pacing
const MAX_RETRIES = 4;

export interface Sourced<T> {
  data: T;
  source: string; // the exact URL the data came from
}

let lastCall = 0;

function cachePath(url: string): string {
  const h = createHash("sha256").update(url).digest("hex").slice(0, 24);
  return join(CACHE_DIR, `${h}.json`);
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function fetchJson<T>(url: string, opts: { cacheTtlMs?: number } = {}): Promise<Sourced<T>> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const ttl = opts.cacheTtlMs ?? 15 * 60 * 1000;
  const p = cachePath(url);
  if (existsSync(p)) {
    const age = Date.now() - Number(readFileSync(join(CACHE_DIR, `${p.split("/").pop()!.replace(".json", "")}.ts`), "utf8"));
    if (age < ttl) {
      return { data: JSON.parse(readFileSync(p, "utf8")) as T, source: url };
    }
  }
  const headers: Record<string, string> = { accept: "application/json" };
  const key = process.env.COINGECKO_API_KEY;
  if (key) headers["x-cg-demo-api-key"] = key;

  let attempt = 0;
  for (;;) {
    const wait = MIN_INTERVAL_MS - (Date.now() - lastCall);
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const res = await fetch(url, { headers });
    if (res.ok) {
      const json = (await res.json()) as T;
      writeFileSync(p, JSON.stringify(json));
      writeFileSync(p.replace(".json", ".ts"), String(Date.now()));
      return { data: json, source: url };
    }
    if (res.status === 429 && attempt < MAX_RETRIES) {
      attempt++;
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    if (res.status === 404) {
      const err = new Error(`not found: ${url}`) as Error & { status?: number };
      err.status = 404;
      throw err;
    }
    throw new Error(`CoinGecko/GeckoTerminal error ${res.status} for ${url}`);
  }
}

export const cg = {
  search: (query: string) =>
    fetchJson<{ coins: Array<{ id: string; name: string; symbol: string; market_cap_rank: number | null }> }>(
      `${CG_BASE}/search?query=${encodeURIComponent(query)}`,
      { cacheTtlMs: 60 * 60 * 1000 },
    ),
  coin: (id: string) =>
    fetchJson<any>(
      `${CG_BASE}/coins/${id}?localization=false&tickers=false&community_data=true&developer_data=false&sparkline=false`,
      { cacheTtlMs: 15 * 60 * 1000 },
    ),
  marketChart: (id: string, days: number) =>
    fetchJson<{ prices: [number, number][] }>(`${CG_BASE}/coins/${id}/market_chart?vs_currency=usd&days=${days}`, {
      cacheTtlMs: 30 * 60 * 1000,
    }),
  contract: (id: string, platform: string, address: string) =>
    fetchJson<any>(`${CG_BASE}/coins/${id}/contract/${address}`, { cacheTtlMs: 15 * 60 * 1000 }),
};

export const gt = {
  tokenInfo: (network: string, address: string) =>
    fetchJson<any>(`${GT_BASE}/networks/${network}/tokens/${address}`, { cacheTtlMs: 30 * 60 * 1000 }),
  tokenPools: (network: string, address: string) =>
    fetchJson<any>(`${GT_BASE}/networks/${network}/tokens/${address}/pools?page=1`, { cacheTtlMs: 15 * 60 * 1000 }),
  search: (query: string) =>
    fetchJson<any>(`${GT_BASE}/search/pools?query=${encodeURIComponent(query)}&network=solana`, {
      cacheTtlMs: 30 * 60 * 1000 },
    ),
};
