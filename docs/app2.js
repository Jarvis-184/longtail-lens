/* Longtail Lens — market browser + due-diligence memo generator.
   Every figure links to the exact CoinGecko / GeckoTerminal endpoint it came from.
   No API key, no wallet: free public endpoints only. */
"use strict";

const CG = "https://api.coingecko.com/api/v3";
const GT = "https://api.geckoterminal.com/api/v2";


const CATEGORIES = [
  { id: null, label: "All" },
  { id: "__watchlist", label: "★ Watchlist" },
  { id: "layer-1", label: "Layer 1" },
  { id: "layer-2", label: "Layer 2" },
  { id: "web3", label: "Web3" },
  { id: "non-fungible-tokens-nft", label: "NFT" },
  { id: "decentralized-finance-defi", label: "DeFi" },
  { id: "tokenized-stock", label: "Tokenized" },
];
const RANGES = [
  { id: "24h", label: "1D" },
  { id: "7d", label: "1W" },
  { id: "30d", label: "1M" },
  { id: "1y", label: "1Y" },
];
const SORTS = [
  { id: "mcap_desc", label: "MCap" },
  { id: "volume_desc", label: "Vol" },
  { id: "name_asc", label: "A-Z" },
  { id: "price_desc", label: "Price" },
  { id: "chg_desc", label: "24h" },
];
const PER_PAGE = 50;

const state = {
  currency: localStorage.getItem("ll_ccy") || "usd",
  category: null,
  sort: "mcap_desc",
  range: "24h",
  page: 1,
  coins: [],
  coinsAsOf: null,
  loading: false,
  searchTimer: null,
  watchlist: new Set(JSON.parse(localStorage.getItem("ll_watchlist") || "[]")),
};

/* ---------- API helper: fetch JSON, cache 10 min, surface errors ---------- */
const cache = new Map();
async function api(base, path, ttlMin = 10) {
  const url = `${base}${path}`;
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttlMin * 60000) { hit.data.__asOf = hit.at; return hit.data; }
  const res = await fetch(url);
  if (res.status === 429) {
    const err = new Error("CoinGecko rate limit reached — retry in about a minute.");
    err.rateLimited = true;
    throw err;
  }
  if (!res.ok) throw new Error(`${base.includes("geckoterminal") ? "GeckoTerminal" : "CoinGecko"} returned HTTP ${res.status}`);
  const data = await res.json();
  cache.set(url, { at: Date.now(), data });

  data.__asOf = Date.now();
  return data;
}


const cgMarketsUrl = (p) =>
  `/coins/markets?vs_currency=${state.currency}&order=${state.sort === "volume_desc" ? "volume_desc" : "market_cap_desc"}&per_page=${PER_PAGE}&page=${p}&sparkline=true&price_change_percentage=24h,7d,30d,1y`;

/* ---------- formatting ---------- */
function cur() { return state.currency === "idr" ? "Rp" : "$"; }
function fmtMoney(n) {
  if (n == null || !isFinite(n)) return "n/a";
  const CURRENCY = cur();
  if (n >= 1e12) return `${CURRENCY}${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `${CURRENCY}${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${CURRENCY}${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${CURRENCY}${(n / 1e3).toFixed(1)}K`;
  if (n >= 100) return `${CURRENCY}${n.toLocaleString("id-ID", { maximumFractionDigits: 0 })}`;
  if (n >= 1) return `${CURRENCY}${n.toFixed(2)}`;
  return `${CURRENCY}${n.toPrecision(3)}`;
}
function fmtVol(n) {
  if (n == null || !isFinite(n)) return "n/a";
  if (state.currency === "idr") {
    if (n >= 1e12) return `${(n / 1e12).toLocaleString("id-ID", { maximumFractionDigits: 0 })} T`;
    if (n >= 1e9) return `${(n / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 1 })} M`;
    if (n >= 1e6) return `${(n / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })} jt`;
    if (n >= 1e3) return `${(n / 1e3).toFixed(1)} rb`;
    return `${n.toFixed(0)}`;
  }
  if (n >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}
function fmtPct(n) {
  if (n == null || !isFinite(n)) return "n/a";
  return `${n > 0 ? "+" : ""}

function marketRisk(c) {
  let score = 100;
  const reasons = [];
  const mc = c.market_cap || 0, vol = c.total_volume || 0;
  if (mc > 0) {
    const liq = vol / mc;
    if (liq < 0.01) { score -= 30; reasons.push("very thin volume vs market cap"); }
    else if (liq < 0.05) { score -= 15; reasons.push("low volume vs market cap"); }
    if (mc < 25000000) { score -= 10; reasons.push("micro market cap"); }
  } else { score -= 20; reasons.push("no market cap data"); }
  const chg = Math.abs(c[pctKey()] ?? 0);
  if (chg > 20) { score -= 15; reasons.push("very volatile 24h move"); }
  else if (chg > 10) { score -= 5; reasons.push("volatile 24h move"); }
  score = Math.max(0, Math.min(100, score));
  const label = score >= 70 ? "lower" : score >= 40 ? "elevated" : "high";
  return { score, label, reasons };
}${n.toFixed(2)}%`;
}
function fmtUsd(n) {
  if (n == null || !isFinite(n)) return "n/a";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toPrecision(3)}`;
}
function pctKey() { return `price_change_percentage_${state.range}_in_currency`; }
function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function isMint(s) { return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s); }

/* ---------- market list ---------- */
function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
function renderChips() {
  const cat = document.getElementById("cat-chips");
  cat.innerHTML = "";
  for (const c of CATEGORIES) {
    const b = el("button", "chip" + (state.category === c.id ? " active" : ""), esc(c.label));
    b.onclick = () => { state.category = c.id; state.page = 1; renderChips(); loadMarket(); };
    cat.appendChild(b);
  }
  const sort = document.getElementById("sort-chips");
  sort.className = "chips chips-small";
  sort.innerHTML = "";
  const wrap = el("div", "chips chips-small");
  for (const s of SORTS) {
    const b = el("button", "chip" + (state.sort === s.id ? " active" : ""), esc(s.label));
    b.onclick = () => {
      const serverSort = s.id === "mcap_desc" || s.id === "volume_desc";
      if (serverSort && s.id !== state.sort) { state.sort = s.id; state.page = 1; renderChips(); loadMarket(); }
      else { state.sort = s.id; renderChips(); renderList(); }
    };
    wrap.appendChild(b);
  }
  wrap.appendChild(el("span", null, "&nbsp;·&nbsp;"));
  for (const r of RANGES) {
    const b = el("button", "chip" + (state.range === r.id ? " active" : ""), esc(r.label));
    b.onclick = () => { state.range = r.id; renderChips(); renderList(); };
    wrap.appendChild(b);
  }
  wrap.appendChild(el("span", null, "&nbsp;·&nbsp;"));
  for (const ccy of ["usd", "idr"]) {
    const b = el("button", "chip" + (state.currency === ccy ? " active" : ""), ccy.toUpperCase());
    b.onclick = () => {
      state.currency = ccy;
      localStorage.setItem("ll_ccy", ccy);
      state.page = 1;
      renderChips(); loadMarket();
      const d = location.hash.match(/#\/coin\/(.+)/);
      if (d) openDetail(d[1]);
    };
    wrap.appendChild(b);
  }
  sort.replaceWith(wrap); wrap.id = "sort-chips";
}

async function loadMarket() {
  state.loading = true;
  renderList();
  try {
    if (state.category === "__watchlist") {
      const ids = [...state.watchlist];
      if (ids.length === 0) { state.coins = []; state.coinsAsOf = Date.now(); }
      else {
        const d = await api(CG, `/coins/markets?vs_currency=${state.currency}&ids=${ids.join(",")}&sparkline=true&price_change_percentage=24h,7d,30d,1y`);
        state.coins = d; state.coinsAsOf = d.__asOf;
      }
    } else {
      const cat = state.category ? `&category=${state.category}` : "";
      const d = await api(CG, cgMarketsUrl(state.page) + cat);
      state.coins = state.page === 1 ? d : state.coins.concat(d);
      state.coinsAsOf = d.__asOf;
    }
  } catch (e) {
    state.loading = false;
    renderList();
    showError(e.message);
    return;
  }
  state.loading = false;
  renderList();
}

function sortedCoins() {
  const arr = [...state.coins];
  if (state.sort === "mcap_desc") arr.sort((a, b) => (b.market_cap || 0) - (a.market_cap || 0));
  else if (state.sort === "name_asc") arr.sort((a, b) => a.name.localeCompare(b.name));
  else if (state.sort === "price_desc") arr.sort((a, b) => (b.current_price || 0) - (a.current_price || 0));
  else if (state.sort === "chg_desc") arr.sort((a, b) => (b[pctKey()] ?? -1e9) - (a[pctKey()] ?? -1e9));
  return arr;
}

function renderMovers(view, controls) {
  document.querySelectorAll(".movers").forEach((e) => e.remove());
  if (state.coins.length === 0 || state.category === "__watchlist") return;
  const key = pctKey();
  const withChg = state.coins.filter((c) => c[key] != null && isFinite(c[key]));
  if (withChg.length < 2) return;
  const gainers = [...withChg].sort((a, b) => b[key] - a[key]).slice(0, 5);
  const losers = [...withChg].sort((a, b) => a[key] - b[key]).slice(0, 5);
  const rl = RANGES.find((r) => r.id === state.range);
  const box = el("div", "movers");
  const col = (title, arr, cls) => `
    <div class="mover-col">
      <div class="mover-title ${cls}">${title} · ${rl.label}</div>
      ${arr.map((c) => `
        <div class="mover-row" data-id="${esc(c.id)}">
          <img src="${c.image}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
          <span class="mover-sym">${esc(c.symbol.toUpperCase())}</span>
          <span class="mover-pct ${cls}">${fmtPct(c[key])}</span>
        </div>`).join("")}
    </div>`;
  box.innerHTML = col("Top 5 Gainers", gainers, "up") + col("Top 5 Losers", losers, "down");
  controls.after(box);
  box.querySelectorAll(".mover-row").forEach((r) => { r.onclick = () => openDetail(r.dataset.id); });
}

function renderList() {
  let list = document.querySelector(".coin-list");
  const view = document.getElementById("market-view");
  if (list) list.remove();
  document.querySelectorAll(".list-status,.error-box").forEach((e) => e.remove());
  list = el("ul", "coin-list");
  const controls = document.querySelector(".list-controls");
  const status = el("div", "list-status");
  controls.after(status);

  if (state.loading && state.coins.length === 0) {
    status.innerHTML = `<div class="skeleton">Loading market data from CoinGecko…</div>`;
    view.appendChild(list);
    return;
  }
  renderMovers(view, controls);
  const asOf = state.coinsAsOf ? ago(state.coinsAsOf) : "";
  const stale = state.coinsAsOf && Date.now() - state.coinsAsOf > 15 * 60000;
  status.innerHTML = state.coins.length
    ? `${state.coins.length} coins · updated ${asOf}${stale ? ' · <span class="stale">may be stale</span>' : ""} · <a href="${CG}${cgMarketsUrl(state.page)}" target="_blank" rel="noopener">source</a>`
    : state.loading ? `<div class="skeleton">Loading…</div>` : "No coins here yet.";
  status.className = "list-status";

  for (const c of sortedCoins()) {
    const li = el("li", "coin-row");
    li.tabIndex = 0;
    const chg = c[pctKey()];
    const chgCls = chg == null ? "" : chg >= 0 ? "up" : "down";
    const starred = state.watchlist.has(c.id);
    li.innerHTML = `
      <img src="${c.image}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
      <div class="coin-id">
        <div class="coin-name">${esc(c.name)} <span class="coin-sym">${esc(c.symbol)}</span></div>
        <div class="coin-vol">Vol ${fmtVol(c.total_volume)}</div>
        ${(() => { const r = marketRisk(c); return `<div class="risk-pill ${r.label}" title="Market risk ${r.score}/100 (${r.reasons.join("; ") || "no deductions"}) — heuristic from CoinGecko price/volume/mcap only; not financial advice">Risk: ${r.label}</div>`; })()}
      </div>
      <div class="coin-right">
        <div class="coin-price">${fmtMoney(c.current_price)}</div>
        <div class="coin-chg ${chgCls}">${chg == null ? "n/a" : (chg >= 0 ? "↗ " : "↘ ") + fmtPct(chg)}</div>
      </div>`;
    const star = el("button", "star" + (starred ? " on" : ""), starred ? "★" : "☆");
    star.title = "Watchlist";
    star.onclick = (ev) => {
      ev.stopPropagation();
      if (state.watchlist.has(c.id)) state.watchlist.delete(c.id); else state.watchlist.add(c.id);
      localStorage.setItem("ll_watchlist", JSON.stringify([...state.watchlist]));
      star.classList.toggle("on"); star.textContent = star.classList.contains("on") ? "★" : "☆";
      if (state.category === "__watchlist") loadMarket();
    };
    li.querySelector(".coin-name").appendChild(star);
    const open = () => openDetail(c.id);
    li.onclick = open;
    li.onkeydown = (ev) => { if (ev.key === "Enter") open(); };
    list.appendChild(li);
  }
  view.appendChild(list);
  const end = document.getElementById("list-end");
  end.innerHTML = "";
  if (state.category !== "__watchlist" && state.coins.length >= PER_PAGE * state.page && !state.loading) {
    const more = el("button", "chip load-more", "Load more");
    more.onclick = () => { state.page += 1; loadMarket(); };
    end.appendChild(more);
  }
}

function showError(msg) {
  document.querySelectorAll(".error-box").forEach((e) => e.remove());
  const box = el("div", "error-box", esc(msg));
  document.querySelector(".list-controls").after(box);
}

/* ---------- search ---------- */
function wireSearch() {
  const input = document.getElementById("search");
  input.oninput = () => {
    clearTimeout(state.searchTimer);
    const q = input.value.trim();
    state.searchTimer = setTimeout(() => (q ? doSearch(q) : loadMarket()), 350);
  };
}
async function doSearch(q) {
  state.loading = true; renderList();
  try {
    if (isMint(q)) {
      const info = await api(GT, `/networks/solana/tokens/${q}`);
      const cgId = info?.data?.relationships?.coingecko_coin?.data?.id;
      if (cgId) { state.loading = false; return openDetail(cgId); }
      showError("No CoinGecko coin found for that Solana mint.");
    } else {
      const s = await api(CG, `/search?query=${encodeURIComponent(q)}`);
      const ids = (s.coins || []).slice(0, PER_PAGE).map((c) => c.id);
      if (ids.length === 0) { state.coins = []; }
      else {
        const d = await api(CG, `/coins/markets?vs_currency=${state.currency}&ids=${ids.join(",")}&sparkline=true&price_change_percentage=24h,7d,30d,1y`);
        state.coins = d; state.coinsAsOf = d.__asOf;
      }
    }
  } catch (e) { state.loading = false; renderList(); showError(e.message); return; }
  state.loading = false; renderList();
}

/* ---------- detail + memo ---------- */
async function openDetail(id) {
  location.hash = `#/coin/${id}`;
  document.getElementById("market-view").classList.add("hidden");
  document.getElementById("detail-view").classList.remove("hidden");
  const root = document.getElementById("detail-content");
  root.innerHTML = `<div class="skeleton">Loading ${esc(id)} from CoinGecko…</div>`;
  window.scrollTo(0, 0);
  try {
    const coin = await api(CG, `/coins/${id}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=true`, 5);
    renderDetail(root, coin);
  } catch (e) {
    root.innerHTML = `<div class="error-box">${esc(e.message)}</div>`;
  }
}
function renderDetail(root, coin) {
  const md = coin.market_data || {};
  const mint = coin.platforms?.solana || null;
  const chg = md.price_change_percentage_24h_in_currency?.[state.currency];
  const spark = md.sparkline_7d?.price || [];
  const asOf = coin.__asOf;
  root.innerHTML = "";

  const head = el("div", "detail-card");
  head.innerHTML = `
    <div class="detail-head">
      <img src="${coin.image?.large || coin.image?.small || ""}" alt="" onerror="this.style.visibility='hidden'">
      <div>
        <h1>${esc(coin.name)} <span class="coin-sym">${esc(coin.symbol)}</span></h1>
        <div class="note">Rank ${md.market_cap_rank ?? "unranked"} · ${(coin.categories || []).filter(Boolean).slice(0, 3).map(esc).join(" · ") || "uncategorized"}</div>
      </div>
    </div>
    <div class="detail-price">${fmtMoney(md.current_price?.[state.currency])}</div>
    <div class="detail-chg ${chg == null ? "" : chg >= 0 ? "up" : "down"}">${chg == null ? "24h n/a" : (chg >= 0 ? "↗ " : "↘ ") + fmtPct(chg) + " (24h)"}</div>
    <div class="note">as of ${ago(asOf)} · <a href="${CG}/coins/${coin.id}?localization=false&tickers=false&community_data=false&developer_data=false" target="_blank" rel="noopener">source</a></div>`;
  if (spark.length > 1) {
    const min = Math.min(...spark), max = Math.max(...spark), span = max - min || 1;
    const pts = spark.map((p, i) => `${((i / (spark.length - 1)) * 100).toFixed(2)},${(60 - ((p - min) / span) * 56).toFixed(2)}`).join(" ");
    head.innerHTML += `<svg class="spark" viewBox="0 0 100 64" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#3861FB" stroke-width="1.2"/></svg><div class="note">7-day price path (CoinGecko sparkline)</div>`;
  }
  const stats = el("div", "stat-grid");
  const add = (k, v) => { stats.innerHTML += `<div class="stat"><div class="k">${k}</div><div class="v">${v}</div></div>`; };
  add("Market cap", fmtMoney(md.market_cap?.[state.currency]));
  add("Volume 24h", fmtMoney(md.total_volume?.[state.currency]));
  add("7d", fmtPct(md.price_change_percentage_7d_in_currency?.[state.currency]));
  add("30d", fmtPct(md.price_change_percentage_30d_in_currency?.[state.currency]));
  add("Circulating", md.circulating_supply ? md.circulating_supply.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "n/a");
  add("ATH", fmtMoney(md.ath?.[state.currency]));
  head.appendChild(stats);
  if (mint) head.innerHTML += `<div class="mint-line">Solana mint: ${esc(mint)}</div>`;
  root.appendChild(head);

  const memoCard = el("div", "detail-card");
  memoCard.innerHTML = `<div class="section-title">Due-diligence memo</div>
    <div class="note">One tap: the agent fetches CoinGecko market data, the 30-day price series and GeckoTerminal Solana pools, then writes a memo where every figure links to its source. Nothing is estimated.</div>`;
  const btn = el("button", "memo-btn", "Generate memo");
  btn.onclick = () => { btn.disabled = true; btn.textContent = "Working…"; buildMemo(coin, mint, memoCard).finally(() => { btn.disabled = false; btn.textContent = "Generate memo"; }); };
  memoCard.appendChild(btn);
  root.appendChild(memoCard);
}

async function buildMemo(coin, mint, card) {
  const facts = [], sources = [];
  const addSource = (u) => { if (!sources.includes(u)) sources.push(u); return sources.indexOf(u) + 1; };
  const fact = (text, url) => facts.push({ text, n: url ? addSource(url) : null });
  const md = coin.market_data || {};
  let vol30 = null, topLiq = null, poolCount = null, buys = null, sells = null, top10pct = null, gtInfo = null;
  const cgUrl = `${CG}/coins/${coin.id}?localization=false&tickers=false&community_data=false&developer_data=false`;

  fact(`Price ${fmtMoney(md.current_price?.[state.currency])} (24h ${fmtPct(md.price_change_percentage_24h_in_currency?.[state.currency])}, 7d ${fmtPct(md.price_change_percentage_7d_in_currency?.[state.currency])}, 30d ${fmtPct(md.price_change_percentage_30d_in_currency?.[state.currency])})`, cgUrl);
  fact(`Market cap ${fmtMoney(md.market_cap?.[state.currency])} · rank ${md.market_cap_rank ?? "unranked"} · 24h volume ${fmtMoney(md.total_volume?.[state.currency])}`, cgUrl);
  fact(`Circulating supply ${md.circulating_supply ? md.circulating_supply.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "not reported by CoinGecko"}${md.ath?.[state.currency] ? ` · ATH ${fmtMoney(md.ath[state.currency])}` : ""}`, cgUrl);
  if (mint) fact(`Solana mint ${mint}`, cgUrl); else fact(`No Solana contract listed by CoinGecko`, cgUrl);

  try {
    const chart = await api(CG, `/coins/${coin.id}/market_chart?vs_currency=${state.currency}&days=30&interval=daily`, 15);
    const prices = (chart.prices || []).map((p) => p[1]);
    if (prices.length > 2) {
      const hi = Math.max(...prices), lo = Math.min(...prices);
      const rets = prices.slice(1).map((p, i) => Math.log(p / prices[i]));
      const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
      const sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / rets.length) * Math.sqrt(365) * 100;
      vol30 = sd;
      fact(`30-day range ${fmtMoney(lo)} – ${fmtMoney(hi)} · annualized volatility ${sd.toFixed(0)}% (computed from CoinGecko daily closes)`, `${CG}/coins/${coin.id}/market_chart?vs_currency=${state.currency}&days=30&interval=daily`);
    } else fact(`30-day price series: not enough data points`, `${CG}/coins/${coin.id}/market_chart?vs_currency=${state.currency}&days=30&interval=daily`);
  } catch (e) { fact(`30-day price series unavailable right now (${e.message})`, `${CG}/coins/${coin.id}/market_chart?vs_currency=${state.currency}&days=30&interval=daily`); }

  if (mint) {
    const poolsUrl = `${GT}/networks/solana/tokens/${mint}/pools`;
    try {
      const pools = await api(GT, `/networks/solana/tokens/${mint}/pools`, 15);
      const list = pools.data || [];
      poolCount = list.length;
      if (list.length === 0) fact(`GeckoTerminal lists no Solana DEX pools for this mint`, poolsUrl);
      else {
        const top = list[0].attributes;
        const dex = list[0].relationships?.dex?.data?.id || "unknown DEX";
        topLiq = top.reserve_in_usd != null ? Number(top.reserve_in_usd) : null;
        buys = top.transactions?.h24?.buys ?? null;
        sells = top.transactions?.h24?.sells ?? null;
        fact(`Deepest Solana pool: ${top.name} on ${dex} — liquidity ${fmtUsd(top.reserve_in_usd)}, 24h volume ${fmtUsd(top.volume_usd?.h24)}, 24h trades ${top.transactions?.h24?.buys ?? "n/a"} buys / ${top.transactions?.h24?.sells ?? "n/a"} sells`, poolsUrl);
        fact(`Total Solana pools tracked: ${list.length}`, poolsUrl);
      }
    } catch (e) { fact(`GeckoTerminal pool data unavailable right now (${e.message})`, poolsUrl); }
  }

  if (mint) {
    const infoUrl = `${GT}/networks/solana/tokens/${mint}/info`;
    try {
      const info = await api(GT, `/networks/solana/tokens/${mint}/info`, 15);
      const a = info?.data?.attributes || {};
      gtInfo = a;
      const holders = a.holders?.count;
      const t10 = a.holders?.distribution_percentage?.top_10;
      if (t10 != null) top10pct = Number(t10);
      const parts = [];
      if (holders != null) parts.push(`${holders.toLocaleString("en-US")} holder accounts`);
      if (top10pct != null) parts.push(`top 10 hold ${top10pct.toFixed(1)}% of supply`);
      if (a.mint_authority != null) parts.push(`mint authority ${a.mint_authority === "no" ? "revoked" : "active"}`);
      if (a.freeze_authority != null) parts.push(`freeze authority ${a.freeze_authority === "no" ? "revoked" : "active"}`);
      if (a.is_honeypot != null) parts.push(`honeypot check: ${a.is_honeypot}`);
      if (a.gt_score != null) parts.push(`GeckoTerminal score ${Number(a.gt_score).toFixed(0)}/100`);
      if (parts.length) fact(`On-chain token security (Solana, via GeckoTerminal): ${parts.join(" · ")}`, infoUrl);
      else fact(`GeckoTerminal has no on-chain token info for this mint`, infoUrl);
    } catch (e) { fact(`GeckoTerminal token info unavailable right now (${e.message})`, infoUrl); }
  }

  if (mint) {
    let score = 100;
    const reasons = [];
    const mcapUsd = md.market_cap?.usd, volUsd = md.total_volume?.usd;
    if (poolCount === 0) { score -= 50; reasons.push([-50, `no Solana DEX pools found on GeckoTerminal`]); }
    else if (poolCount != null) {
      if (topLiq != null) {
        if (topLiq < 10000) { score -= 40; reasons.push([-40, `deepest pool liquidity only ${fmtUsd(topLiq)}`]); }
        else if (topLiq < 100000) { score -= 25; reasons.push([-25, `deepest pool liquidity ${fmtUsd(topLiq)} is shallow`]); }
        else if (topLiq < 1000000) { score -= 10; reasons.push([-10, `deepest pool liquidity ${fmtUsd(topLiq)} is modest`]); }
      }
      if (buys != null && sells != null) {
        if (sells > buys * 2) { score -= 15; reasons.push([-15, `sells (${sells}) more than double buys (${buys}) in 24h pool trades`]); }
        else if (sells > buys) { score -= 5; reasons.push([-5, `more sells (${sells}) than buys (${buys}) in 24h pool trades`]); }
      }
    }
    if (mcapUsd && volUsd != null && volUsd / mcapUsd < 0.005) { score -= 10; reasons.push([-10, `24h volume is ${(volUsd / mcapUsd * 100).toFixed(2)}% of market cap`]); }
    if (vol30 != null) {
      if (vol30 > 200) { score -= 15; reasons.push([-15, `30d annualized volatility ${vol30.toFixed(0)}% is extreme`]); }
      else if (vol30 > 100) { score -= 5; reasons.push([-5, `30d annualized volatility ${vol30.toFixed(0)}% is high`]); }
    }
    if (top10pct != null) {
      if (top10pct > 80) { score -= 25; reasons.push([-25, `top 10 holder accounts control ${top10pct.toFixed(1)}% of supply`]); }
      else if (top10pct > 50) { score -= 10; reasons.push([-10, `top 10 holder accounts control ${top10pct.toFixed(1)}% of supply`]); }
    }
    if (gtInfo) {
      if (gtInfo.is_honeypot === "yes") { score -= 50; reasons.push([-50, `flagged as honeypot by GeckoTerminal`]); }
      if (gtInfo.freeze_authority != null && gtInfo.freeze_authority !== "no") { score -= 15; reasons.push([-15, `freeze authority is active`]); }
      if (gtInfo.mint_authority != null && gtInfo.mint_authority !== "no") { score -= 10; reasons.push([-10, `mint authority is active`]); }
      const gts = gtInfo.gt_score != null ? Number(gtInfo.gt_score) : null;
      if (gts != null) {
        if (gts < 40) { score -= 15; reasons.push([-15, `GeckoTerminal score ${gts.toFixed(0)}/100 is low`]); }
        else if (gts < 60) { score -= 5; reasons.push([-5, `GeckoTerminal score ${gts.toFixed(0)}/100 is middling`]); }
      }
    }
    score = Math.max(0, Math.min(100, score));
    const label = score >= 70 ? "lower on-chain risk" : score >= 40 ? "elevated on-chain risk" : "high on-chain risk";
    fact(`On-chain risk snapshot: ${score}/100 (${label}) — heuristic from the sourced figures only, CEX and off-chain data not included; not financial advice`);
    reasons.forEach(([d, t]) => fact(`  − ${t} (${d})`));
    if (reasons.length === 0) fact(`  − no deductions from the sourced figures`);
  }

  window.LensMemo = { coin: { id: coin.id, name: coin.name, symbol: coin.symbol.toUpperCase() }, mint, facts, sources, generated: Date.now() };
  if (window.LensAssistant && window.LensAssistant.onMemo) window.LensAssistant.onMemo(window.LensMemo);

  const box = el("div", "memo");
  box.innerHTML = `<h3>Memo — ${esc(coin.name)} (${esc(coin.symbol.toUpperCase())})</h3><ul>` +
    facts.map((f) => `<li>${esc(f.text)}${f.n ? ` <a href="${esc(sources[f.n - 1])}" target="_blank" rel="noopener">[${f.n}]</a>` : ""}</li>`).join("") +
    `</ul><div class="srcs"><b>Sources (CoinGecko API / GeckoTerminal API):</b><ul>` +
    sources.map((s, i) => `<li>[${i + 1}] <a href="${esc(s)}" target="_blank" rel="noopener">${esc(s)}</a></li>`).join("") +
    `</ul></div><div class="note">Generated ${new Date().toLocaleString("id-ID")} · figures are as-reported by the sources above; stale or missing data is flagged inline.</div>`;
  const copy = el("button", "copy-btn", "Copy memo as Markdown");
  copy.onclick = () => {
    const mdText = [`# Memo — ${coin.name} (${coin.symbol.toUpperCase()})`, "", ...facts.map((f) => `- ${f.text}${f.n ? ` [${f.n}]` : ""}`), "", "**Sources**", ...sources.map((s, i) => `[${i + 1}] ${s}`)].join("\n");
    navigator.clipboard.writeText(mdText).then(() => { copy.textContent = "Copied ✓"; setTimeout(() => (copy.textContent = "Copy memo as Markdown"), 1500); });
  };
  box.appendChild(copy);
  card.querySelector(".note").remove();
  card.querySelector(".memo")?.remove();
  card.appendChild(box);
}

/* ---------- boot ---------- */
document.getElementById("back-btn").onclick = () => {
  location.hash = "";
  document.getElementById("detail-view").classList.add("hidden");
  document.getElementById("market-view").classList.remove("hidden");
};
window.onhashchange = () => {
  const m = location.hash.match(/#\/coin\/(.+)/);
  if (m) openDetail(m[1]);
  else document.getElementById("back-btn").onclick();
};
renderChips();
wireSearch();
loadMarket();
const bootHash = location.hash.match(/#\/coin\/(.+)/);
if (bootHash) openDetail(bootHash[1]);
