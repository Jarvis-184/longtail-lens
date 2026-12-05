/* Lens assistant: answers questions about the app and the current memo from
   the figures already fetched on this page. No external AI calls, no keys. */
(function () {
  const FAQ = {
    app: "Longtail Lens is a read-only due-diligence agent for Solana tokens. It fetches market data from the CoinGecko API and on-chain data from the GeckoTerminal API, then writes a memo where every figure links to the exact endpoint it came from. No wallet, no keys, nothing is estimated.",
    sources: "All figures come from two CoinGecko-owned APIs: CoinGecko API v3 (price, market cap, supply, 30-day chart) and GeckoTerminal API v2 (Solana DEX pools, holder stats, mint/freeze authority, honeypot check, GT score). Each memo fact carries a [n] link to the exact URL it was read from, so you can audit it.",
    memo: "Open any coin and tap \"Generate memo\". The agent pulls the market data, the 30-day price series, the Solana pools and the token security info, then writes the memo with a source link on every figure. Missing or stale data is flagged inline instead of estimated.",
    free: "The app is free and needs no API key: it uses the public endpoints with polite pacing and retries. There is no sign-up, no wallet connection and no payment anywhere.",
    risk_general: "The risk snapshot is a 0-100 heuristic computed only from the figures already fetched for the memo: pool depth, buys vs sells, volume vs market cap, volatility, holder concentration, honeypot flag, mint/freeze authority and the GeckoTerminal score. Higher is better. It excludes CEX and off-chain data and is not financial advice."
  };

  function findFact(re) {
    const m = window.LensMemo;
    if (!m) return null;
    return m.facts.filter((f) => re.test(f.text));
  }
  function withSrc(f) {
    return f.n ? `${f.text} [${f.n}]` : f.text;
  }

  function answer(qRaw) {
    const q = qRaw.toLowerCase();
    const m = window.LensMemo;
    const needMemo = () => "No memo on this page yet. Open a coin and tap \"Generate memo\" first, then ask me about its price, pools, security or risk score.";

    if (/\b(hi|hello|hey|help|what can you)\b/.test(q))
      return "I'm the Lens assistant. I answer from the app and from the memo on this page - every figure I quote is one the app fetched from CoinGecko or GeckoTerminal. Try: \"why is the risk score low?\", \"how liquid is this token?\", \"what data sources do you use?\"";
    if (/risk|score|safe|danger/.test(q)) {
      if (!m) return needMemo();
      const snap = findFact(/risk snapshot/i);
      const reasons = findFact(/^\s*−/);
      if (!snap.length) return FAQ.risk_general;
      return `For ${m.coin.name}: ${withSrc(snap[0])}` + (reasons.length ? `\nReasons: ${reasons.map(withSrc).join(" · ")}` : "") + `\n(${FAQ.risk_general})`;
    }
    if (/holder|security|honeypot|authority|scam/.test(q)) {
      if (!m) return needMemo();
      const f = findFact(/token security/i);
      return f.length ? `For ${m.coin.name}: ${withSrc(f[0])}\nThe figures come straight from GeckoTerminal's token info endpoint - tap the [n] link to verify.` : "The memo on this page has no on-chain security line. Generate the memo for a token with a Solana mint and ask again.";
    }
    if (/pool|liquid|dex|trades|buy|sell/.test(q)) {
      if (!m) return needMemo();
      const f = findFact(/pool/i);
      return f.length ? f.map(withSrc).join("\n") : "No pool data in this memo.";
    }
    if (/volatil|30.?day|range|chart/.test(q)) {
      if (!m) return needMemo();
      const f = findFact(/30-day/i);
      return f.length ? f.map(withSrc).join("\n") : "No 30-day data in this memo.";
    }
    if (/mint|contract|address/.test(q)) {
      if (!m) return needMemo();
      const f = findFact(/mint|contract/i);
      return f.length ? f.map(withSrc).join("\n") : "No mint info in this memo.";
    }
    if (/price|market cap|mcap|volume|supply|ath|worth/.test(q)) {
      if (!m) return needMemo();
      const f = findFact(/^(Price|Market cap|Circulating)/i);
      return f.length ? f.map(withSrc).join("\n") : "No market data in this memo.";
    }
    if (/source|coingecko|geckoterminal|data from|api/.test(q)) return FAQ.sources;
    if (/memo|generate|report|how.*work/.test(q)) return FAQ.memo;
    if (/free|cost|pay|key|wallet|sign/.test(q)) return FAQ.free;
    if (/what|who|this app|lens/.test(q)) return FAQ.app;
    return "I answer from the app and the current memo. Try asking about the price, pools, holder security, the risk score, or how the app works.";
  }

  // ---------- UI ----------
  const css = document.createElement("style");
  css.textContent = `
  .lens-fab{position:fixed;right:16px;bottom:16px;z-index:60;border:none;border-radius:999px;padding:12px 18px;background:#3861fb;color:#fff;font-weight:700;font-size:14px;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer}
  .lens-chat{position:fixed;right:16px;bottom:72px;z-index:60;width:min(340px,calc(100vw - 32px));max-height:60vh;display:flex;flex-direction:column;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.25);overflow:hidden}
  .lens-chat.hidden{display:none}
  .lens-chat header{padding:10px 12px;background:#3861fb;color:#fff;font-weight:700;font-size:14px}
  .lens-msgs{flex:1;overflow-y:auto;padding:10px;display:flex;flex-direction:column;gap:8px}
  .lens-msg{padding:8px 10px;border-radius:10px;font-size:13px;white-space:pre-wrap;line-height:1.4;max-width:92%}
  .lens-msg.user{align-self:flex-end;background:#3861fb;color:#fff}
  .lens-msg.bot{align-self:flex-start;background:#f1f5f9;color:#0f172a}
  .lens-in{display:flex;gap:6px;padding:8px;border-top:1px solid #e2e8f0}
  .lens-in input{flex:1;border:1px solid #cbd5e1;border-radius:8px;padding:8px;font-size:13px}
  .lens-in button{border:none;border-radius:8px;background:#3861fb;color:#fff;padding:8px 12px;font-size:13px;cursor:pointer}
  `;
  document.head.appendChild(css);

  const fab = document.createElement("button");
  fab.className = "lens-fab";
  fab.textContent = "✦ Ask Lens";
  const chat = document.createElement("div");
  chat.className = "lens-chat hidden";
  chat.innerHTML = `<header>Lens assistant</header><div class="lens-msgs"></div>
    <div class="lens-in"><input type="text" placeholder="Ask about this token or the app" aria-label="Ask Lens"><button>Send</button></div>`;
  document.body.appendChild(fab);
  document.body.appendChild(chat);

  const msgs = chat.querySelector(".lens-msgs");
  const input = chat.querySelector("input");
  const say = (text, who) => {
    const d = document.createElement("div");
    d.className = `lens-msg ${who}`;
    d.textContent = text;
    msgs.appendChild(d);
    msgs.scrollTop = msgs.scrollHeight;
  };
  fab.onclick = () => {
    chat.classList.toggle("hidden");
    if (!chat.classList.contains("hidden") && msgs.children.length === 0)
      say(answer("hello"), "bot");
  };
  const send = () => {
    const v = input.value.trim();
    if (!v) return;
    say(v, "user");
    input.value = "";
    setTimeout(() => say(answer(v), "bot"), 150);
  };
  chat.querySelector("button").onclick = send;
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });

  window.LensAssistant = {
    onMemo: (m) => {
      if (!chat.classList.contains("hidden"))
        say(`Memo for ${m.coin.name} is ready. Ask me about the price, pools, security or risk score.`, "bot");
    }
  };
})();
