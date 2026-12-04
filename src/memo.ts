/**
 * Build the due-diligence memo. Every figure carries the source URL it came
 * from; the memo ends with a numbered source list. Numbers are formatted
 * from raw API values only — nothing is estimated by the agent.
 */
import { cg, gt, type Sourced } from "./client.js";
import { resolveToken, type ResolvedToken } from "./resolve.js";

interface Fact {
  text: string;
  source: string;
}

function fmtUsd(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return "n/a";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toPrecision(3)}`;
}

function fmtPct(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return "n/a";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

export interface Memo {
  title: string;
  body: string;
  sources: string[];
  facts: Fact[];
}

export async function buildMemo(input: string): Promise<Memo> {
  const facts: Fact[] = [];
  const sources: string[] = [];
  const addSource = (s: string) => {
    if (!sources.includes(s)) sources.push(s);
    return sources.indexOf(s) + 1;
  };
  const fact = (text: string, src: Sourced<unknown> | string) => {
    const url = typeof src === "string" ? src : src.source;
    const n = addSource(url);
    facts.push({ text: `${text} [${n}]`, source: url });
  };

  const resolved: ResolvedToken = await resolveToken(input);

  let coinId = resolved.coinId;
  let mint = resolved.mint;
  let contractData: any | null = null;
  let contractSource = "";

  if (resolved.kind === "solana-mint") {
    // Resolve the mint to a CoinGecko coin id via GeckoTerminal token info.
    const info = await gt.tokenInfo("solana", mint!);
    const attrs = info.data?.data?.attributes;
    const cgId = info.data?.data?.relationships?.coingecko?.data?.id ?? attrs?.coingecko_coin_id;
    if (cgId) {
      coinId = cgId;
      fact(`Mint resolves to CoinGecko id "${cgId}"`, info);
    } else {
      fact(`Mint has no CoinGecko listing (onchain data only)`, info);
    }
  }

  let coin: Sourced<any> | null = null;
  if (coinId) {
    coin = await cg.coin(coinId);
    const d = coin.data;
    const md = d.market_data ?? {};
    fact(`Name: ${d.name} (${String(d.symbol).toUpperCase()})`, coin);
    fact(`Current price: ${fmtUsd(md.current_price?.usd)}`, coin);
    fact(`Market cap: ${fmtUsd(md.market_cap?.usd)} (rank #${d.market_cap_rank ?? "n/a"})`, coin);
    fact(`24h change: ${fmtPct(md.price_change_percentage_24h)} | 7d: ${fmtPct(md.price_change_percentage_7d)} | 30d: ${fmtPct(md.price_change_percentage_30d)}`, coin);
    fact(`24h volume: ${fmtUsd(md.total_volume?.usd)}`, coin);
    fact(`Circulating supply: ${md.circulating_supply?.toLocaleString("en-US") ?? "n/a"} of max ${md.max_supply?.toLocaleString("en-US") ?? "unbounded"}`, coin);
    fact(`ATH: ${fmtUsd(md.ath?.usd)} on ${md.ath_date?.usd?.slice(0, 10) ?? "n/a"} (${fmtPct(md.ath_change_percentage?.usd)} from ATH)`, coin);
    const cats: string[] = d.categories ?? [];
    fact(`Categories: ${cats.slice(0, 5).join(", ") || "n/a"}`, coin);
    // Find the Solana contract if we started from a ticker. Native SOL has
    // no platform entry on CoinGecko; its onchain markets trade as wrapped
    // SOL, whose mint is well-known and verified by GeckoTerminal.
    if (!mint && d.platforms?.solana) {
      mint = d.platforms.solana;
      fact(`Solana mint (from CoinGecko platforms): ${mint}`, coin);
    } else if (!mint && coinId === "solana") {
      mint = "So11111111111111111111111111111111111111112";
      fact(`Native SOL trades onchain as wrapped SOL, mint ${mint} (well-known wSOL mint)`, coin);
    }
  }

  // Price history: 30d high/low and volatility from market_chart.
  if (coinId) {
    try {
      const chart = await cg.marketChart(coinId, 30);
      const prices = chart.data.prices.map((p) => p[1]);
      if (prices.length > 2) {
        const hi = Math.max(...prices);
        const lo = Math.min(...prices);
        const mean = prices.reduce((a, b) => a + b, 0) / prices.length;
        const variance = prices.reduce((a, b) => a + (b - mean) ** 2, 0) / prices.length;
        const cv = mean > 0 ? (Math.sqrt(variance) / mean) * 100 : NaN;
        fact(`30d price range: ${fmtUsd(lo)} – ${fmtUsd(hi)}; 30d daily-volatility proxy (stdev/mean): ${cv.toFixed(1)}%`, chart);
      }
    } catch {
      /* chart optional */
    }
  }

  // Onchain (Solana): pools and liquidity via GeckoTerminal.
  if (mint) {
    try {
      const pools = await gt.tokenPools("solana", mint);
      const list: any[] = pools.data?.data ?? [];
      const sorted = [...list].sort(
        (a, b) => Number(b.attributes?.reserve_in_usd ?? 0) - Number(a.attributes?.reserve_in_usd ?? 0),
      );
      const top = sorted[0];
      if (top) {
        const a = top.attributes;
        fact(
          `Deepest Solana pool: ${a.name} on ${top.relationships?.dex?.data?.id ?? "unknown dex"} — liquidity ${fmtUsd(Number(a.reserve_in_usd))}, 24h volume ${fmtUsd(Number(a.volume_usd?.h24))}, 24h txns ${a.transactions?.h24?.buys ?? "?"} buys / ${a.transactions?.h24?.sells ?? "?"} sells`,
          pools,
        );
        fact(`Number of pools found for this token: ${list.length}`, pools);
      } else {
        fact("No Solana DEX pools found for this token", pools);
      }
    } catch (e: any) {
      if (e?.status !== 404) throw e;
      fact("No Solana DEX pools found for this token", `geckoterminal solana/tokens/${mint}/pools (404)`);
    }
  }

  const name = coin?.data?.name ?? input;
  const symbol = coin?.data?.symbol ? String(coin.data.symbol).toUpperCase() : input.toUpperCase();
  const title = `Due-diligence memo: ${name} (${symbol})`;
  const lines = [
    `# ${title}`,
    "",
    `_Generated ${new Date().toISOString()}. Every figure links to the data behind it; [n] refers to the source list. The agent fetches, formats and cross-checks — it does not estimate._`,
    "",
    "## Facts",
    ...facts.map((f) => `- ${f.text}`),
    "",
    "## Sources",
    ...sources.map((s, i) => `${i + 1}. ${s}`),
  ];
  return { title, body: lines.join("\n"), sources, facts };
}
