/**
 * Resolve user input (ticker, name, or Solana mint address) to a CoinGecko
 * coin id and, for Solana tokens, the mint address. Solana mints are base58
 * strings, 32-44 chars.
 */
import { cg } from "./client.js";

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface ResolvedToken {
  kind: "coin" | "solana-mint";
  coinId?: string;
  mint?: string;
  matchedVia: string; // source URL used for the match
}

export function looksLikeMint(input: string): boolean {
  return MINT_RE.test(input.trim());
}

export async function resolveToken(input: string): Promise<ResolvedToken> {
  const q = input.trim();
  if (looksLikeMint(q)) {
    // Try GeckoTerminal Solana token endpoint via search fallback in memo step;
    // here we just tag it as a mint. Coin id resolution happens in buildMemo
    // through the contract endpoint.
    return { kind: "solana-mint", mint: q, matchedVia: "input: solana mint address" };
  }
  const { data, source } = await cg.search(q);
  const lower = q.toLowerCase();
  const exact = data.coins.find((c) => c.symbol.toLowerCase() === lower || c.name.toLowerCase() === lower);
  const best = exact ?? data.coins[0];
  if (!best) throw new Error(`no CoinGecko match for "${q}"`);
  return { kind: "coin", coinId: best.id, matchedVia: source };
}
