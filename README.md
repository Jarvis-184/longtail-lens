# Longtail Lens

A token due-diligence agent for Solana. Give it a ticker, a name, or a Solana
mint address and it writes a due-diligence memo in which **every figure links
to the exact CoinGecko or GeckoTerminal endpoint it came from**. The agent
fetches, formats and cross-checks — it never estimates a number itself.

Built for the [Long Tail: AI Agents with Coingecko Data](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data/)
hackathon track.

## Why this is useful

Long-tail tokens move on thin, fragmented data. Checking a token by hand means
opening CoinGecko for market data, then a DEX explorer for pool liquidity,
then doing the volatility math yourself. Lens does the whole pass in one
command and hands you a memo where each figure can be audited with one click —
which is exactly what you want before trusting an agent's output.

## What it checks

- Price, market cap and rank, 24h/7d/30d change, volume, supply, ATH
- 30-day price range and a volatility proxy (stdev/mean of the daily series)
- Solana onchain markets: deepest DEX pool (liquidity, 24h volume, buys/sells)
  and total pool count, via GeckoTerminal (CoinGecko's onchain API)
- Solana mint resolution in both directions: ticker → mint, mint → coin

## Run it

```bash
npm install
npm run lens -- JUP                                      # by ticker
npm run lens -- "Jupiter"                                # by name
npm run lens -- JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN   # by Solana mint
```

No API key is required: the free public endpoints are enough (the client paces
itself and retries on 429). If you have a CoinGecko demo or Analyst key, set
`COINGECKO_API_KEY` for higher limits. Responses are cached on disk for 15-60
minutes (`LENS_CACHE` to relocate), so repeated runs are free and fast.

## Test

```bash
npm test
```

The tests assert grounding, not market values: every fact must carry a `[n]`
reference, every reference must resolve to a listed source, and every source
must be a real https URL.

## Example output

See [examples/jupiter.md](examples/jupiter.md) — a live memo for JUP.


## Web app (live demo)

**https://jarvis-184.github.io/longtail-lens/**

A mobile-first market browser plus the memo agent, all client-side against the
free public APIs — no backend, no keys, no wallet:

- Market tab: coin list (name, volume, price, colored 24h change) priced in
  IDR, search by name / ticker / Solana mint, category filters (Layer 1,
  Layer 2, Web3, NFT, DeFi, Tokenized stocks), sort by volume / A-Z / price /
  24h, 1D-1W-1M-1Y change ranges, and a star watchlist (localStorage).
- Coin page: stats, 7-day sparkline, and a **Generate memo** button — the
  agent fetches CoinGecko market data, the 30-day series and GeckoTerminal
  Solana pools, and writes a memo where every figure links to its source
  endpoint. Missing or stale data is flagged inline, never estimated.
- For tokens with a Solana mint the memo adds an **on-chain security line**
  (holder count, top-10 holder share, mint/freeze authority status, honeypot
  flag, GeckoTerminal score) and a **0-100 risk snapshot** with its reasoning
  spelled out, computed only from the figures already fetched.
- Attribution: every data block links to the CoinGecko or GeckoTerminal
  endpoint it came from.

Screenshots:

| Market browser | Coin page | Generated memo |
| --- | --- | --- |
| ![Market browser](docs/screenshots/market.png) | ![Coin page](docs/screenshots/coin.png) | ![Generated memo](docs/screenshots/memo.png) |

## How it works

```
input ─▶ resolve (search / mint detection)
      ─▶ CoinGecko /coins/{id}            market data, categories, platforms
      ─▶ CoinGecko /coins/{id}/market_chart 30d series → range + volatility
      ─▶ GeckoTerminal /networks/solana/tokens/{mint}/pools   onchain pools
      ─▶ memo: each fact carries [n] → source list at the bottom
```

Data sources: CoinGecko API v3 and GeckoTerminal API v2 (both CoinGecko).
No wallet, no signing, no onchain writes — the agent only reads public data.

## How CoinGecko API is used

Plain REST, no SDK and no MCP: `src/client.ts` (CLI) and `docs/app2.js` (web)
both call `https://api.coingecko.com/api/v3` directly with `fetch`:

- `/search` — resolve a ticker or name to a coin id
- `/coins/{id}` — price, market cap, rank, volume, supply, ATH, categories,
  and the token's Solana contract address (`platforms.solana`)
- `/coins/{id}/market_chart?days=30` — daily series for the 30-day range and
  the volatility proxy (stdev/mean of daily closes)
- `/coins/markets` — the market browser list (web app)

A key is optional: without one the free public endpoints are used (the client
paces itself and retries on 429); set `COINGECKO_API_KEY` (demo or Analyst
plan, sent as `x-cg-demo-api-key`) for higher limits. Responses are cached on
disk for 15-60 minutes (`LENS_CACHE` overrides the location).

## How Solana is used

Longtail Lens is Solana-focused, read-only:

- Mint resolution both ways: ticker/name → Solana mint (via CoinGecko
  `platforms.solana`), and a pasted base58 mint → coin (via GeckoTerminal).
- On-chain markets: GeckoTerminal `/networks/solana/tokens/{mint}/pools` gives
  the deepest DEX pool (liquidity, 24h volume, buys/sells) and pool count.
- Token security: GeckoTerminal `/networks/solana/tokens/{mint}/info` gives
  holder count, top-10 holder share, mint/freeze authority status, the
  honeypot flag and the GT score — summarized as a 0-100 risk snapshot with
  the reasoning printed next to it.

No wallet connection, no signing and no on-chain writes anywhere: the agent
only reads public endpoints. (Direct Solana RPC calls are intentionally not
used — public RPC endpoints block browser traffic, and every figure here is
available from CoinGecko APIs with a citable URL.)
