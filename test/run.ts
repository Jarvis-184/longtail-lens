/**
 * Smoke tests. Run with: npm test
 * These hit the live free API unless LENS_CACHE is pre-populated; they assert
 * shape and grounding, never exact market values.
 */
import { buildMemo } from "../src/memo.js";
import { looksLikeMint } from "../src/resolve.js";

let failures = 0;
function check(name: string, cond: boolean) {
  console.log(`${cond ? "ok  " : "FAIL"} ${name}`);
  if (!cond) failures++;
}

check("mint regex accepts JUP mint", looksLikeMint("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"));
check("mint regex rejects plain ticker", !looksLikeMint("JUP"));
check("mint regex rejects short string", !looksLikeMint("abc"));

const memo = await buildMemo("SOL");
check("memo has a title mentioning Solana", memo.title.includes("Solana"));
check("memo has facts", memo.facts.length >= 8);
check("every fact carries a [n] source ref", memo.facts.every((f) => /\[\d+\]$/.test(f.text)));
check("source list is non-empty and https", memo.sources.length > 0 && memo.sources.every((s) => s.startsWith("https://")));
check(
  "every fact ref resolves to a listed source",
  memo.facts.every((f) => {
    const m = f.text.match(/\[(\d+)\]$/);
    return m && Number(m[1]) >= 1 && Number(m[1]) <= memo.sources.length;
  }),
);
check("memo mentions a Solana pool or pool absence", /pool/i.test(memo.body));

const mintMemo = await buildMemo("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN");
check("mint input resolves to Jupiter", mintMemo.title.includes("Jupiter"));

if (failures > 0) {
  console.error(`${failures} test(s) failed`);
  process.exit(1);
}
console.log("all tests passed");
