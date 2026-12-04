#!/usr/bin/env node
import { buildMemo } from "./memo.js";

const input = process.argv.slice(2).join(" ").trim();
if (!input) {
  console.error("usage: npm run lens -- <ticker | name | solana-mint>");
  process.exit(1);
}
const memo = await buildMemo(input);
console.log(memo.body);
