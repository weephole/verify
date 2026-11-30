/**
 * Checks Weephole on Robinhood Chain (chain ID 4663) from your own machine: every contract has code where the
 * deployment file says, the contracts point at the owner, treasury, attester and ETH/USD feed it lists, the pass costs
 * $15 in ETH at the feed's price, and the public API answers with cards that follow the published scoring rules.
 * Nothing is signed or sent.
 *
 *   npm install && npm run verify
 *   npm run verify -- --source ../contracts      also rebuilds every contract from that checkout, byte for byte
 *
 * RPC: $ROBINHOOD_RPC_URL or the public endpoint. API: $WEEPHOLE_URL or https://weephole.run.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createPublicClient, defineChain, formatEther, getAddress, http, isAddressEqual, parseAbi, type Address, type Hex } from "viem";
import deployment from "./deployment-4663.json" with { type: "json" };

const RPC = process.env.ROBINHOOD_RPC_URL ?? "https://rpc.mainnet.chain.robinhood.com";
const SITE = (process.env.WEEPHOLE_URL ?? "https://weephole.run").replace(/\/+$/, "");
const EXPLORER = "https://robinhoodchain.blockscout.com";
const sourceArg = process.argv.indexOf("--source");
const SOURCE = sourceArg > 0 ? resolve(process.argv[sourceArg + 1] ?? "") : undefined;

const chain = defineChain({ id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const client = createPublicClient({ chain, transport: http(RPC, { retryCount: 3, timeout: 20_000 }) });
const C = { pass: getAddress(deployment.contracts.WeepholePass), registry: getAddress(deployment.contracts.WeepholeRegistry) };
const R = deployment.roles;
const FEED = getAddress(deployment.external.ChainlinkEthUsd);

let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
}
const same = (a: string, b: string) => isAddressEqual(getAddress(a), getAddress(b));
const read = <T>(address: Address, signature: string, args: unknown[] = []) => {
  const abi = parseAbi([`function ${signature}`] as unknown as readonly [string]);
  const name = signature.slice(0, signature.indexOf("("));
  return client.readContract({ address, abi, functionName: name, args } as never) as Promise<T>;
};
async function api<T>(path: string): Promise<T> {
  const r = await fetch(`${SITE}${path}`, { signal: AbortSignal.timeout(30_000) });
  const body = (await r.json()) as T & { error?: { message?: string } };
  if (!r.ok) throw new Error(`${path}: ${body.error?.message ?? r.status}`);
  return body;
}

console.log(`Weephole on Robinhood Chain, read from ${RPC}\n`);

// 1. chain, code and deployment transactions
check("the RPC is Robinhood Chain (4663)", (await client.getChainId()) === 4663);
for (const [name, address] of [["WeepholePass", C.pass], ["WeepholeRegistry", C.registry], ["Chainlink ETH/USD", FEED]] as const) {
  const code = await client.getCode({ address });
  check(`${name} has code at ${address}`, Boolean(code && code.length > 2), code ? `${(code.length - 2) / 2} bytes` : "none");
}
for (const [name, d] of Object.entries(deployment.deployed)) {
  const r = await client.getTransactionReceipt({ hash: d.tx as Hex });
  const address = (deployment.contracts as Record<string, string>)[name]!;
  check(`${name} was created by its deployment transaction`, r.status === "success" && !!r.contractAddress && same(r.contractAddress, address) && Number(r.blockNumber) === d.block, `block ${r.blockNumber}`);
}

// 2. who the contracts point at
check("pass: owner", same(await read<Address>(C.pass, "owner() view returns (address)"), R.owner));
check("pass: treasury", same(await read<Address>(C.pass, "treasury() view returns (address)"), R.treasury));
check("pass: ETH/USD feed", same(await read<Address>(C.pass, "ethUsdFeed() view returns (address)"), FEED));
check("registry: owner", same(await read<Address>(C.registry, "owner() view returns (address)"), R.owner));
check("registry: attester", same(await read<Address>(C.registry, "attester() view returns (address)"), R.attester));
const records = await read<bigint>(C.registry, "count() view returns (uint256)");
check("registry: answers its record count", typeof records === "bigint", `${records} records`);

// 3. the pass price
const p = deployment.parameters;
const priceUsd8 = await read<bigint>(C.pass, "priceUsd8() view returns (uint256)");
check("pass: price", priceUsd8.toString() === p.passPriceUsd8, `$${Number(priceUsd8) / 1e8}`);
const period = await read<bigint>(C.pass, "PERIOD() view returns (uint256)");
check("pass: one pass is 30 days", Number(period) === p.passPeriodSeconds && Number(period) === 30 * 86_400);
const description = await read<string>(FEED, "description() view returns (string)");
const decimals = await read<number>(FEED, "decimals() view returns (uint8)");
check("feed: ETH / USD with 8 decimals", description === "ETH / USD" && Number(decimals) === 8, description);
const [, answer] = await read<readonly [bigint, bigint, bigint, bigint, bigint]>(FEED, "latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)");
const quote = await read<bigint>(C.pass, "quote(uint8) view returns (uint256)", [1]);
// quote = ceil(price × 1e18 / answer): the smallest wei amount worth the price at the feed's answer.
const target = priceUsd8 * 10n ** 18n;
check("pass: quote is the price in ETH at the feed's price, rounded up", answer > 0n && quote * answer >= target && (quote - 1n) * answer < target, `${formatEther(quote)} ETH at $${(Number(answer) / 1e8).toFixed(2)}`);
const usd = Number((quote * answer) / 10n ** 18n) / 1e8;
check("pass: quote is worth $15", Math.abs(usd - 15) < 0.01, `$${usd.toFixed(4)}`);

// 4. the public API (it reports no chain here: these checks hold on any network)
const health = await api<{ ok: boolean; queueDepth: number }>("/v1/health");
check("API is up", health.ok === true, `${health.queueDepth} scans waiting`);
const feed = await api<{ total: number; items: { slug: string; href: string; score: number; word: string }[] }>("/v1/checks");
check("API lists released checks", feed.items.length > 0, `${feed.total} in all`);
const WEIGHTS: Record<string, number> = { security: 30, reality: 25, holders: 20, siteHealth: 5 };
const CAPS: Record<string, number> = { critical: 20, high: 45, coverage: 60, reality: 40, holders: 60, new_repo: 70 };
const word = (n: number) => (n >= 85 ? "STRONG" : n >= 70 ? "GOOD" : n >= 50 ? "FAIR" : n >= 30 ? "WEAK" : "LOW");
type Overall = { score: number | null; word: string; gate: string | null; parts: { key: string; score: number; weight: number }[] };
const cards = feed.items.filter((i) => i.href === `/card/${i.slug}`).slice(0, 8);
let followed = 0;
for (const row of cards) {
  const view = await api<{ slug: string; card: { overall?: Overall; coverage: { bps: number } } }>(`/v1/cards/${row.slug}`);
  const o = view.card.overall;
  if (!o || o.score === null) continue;
  const keys = new Set(o.parts.map((x) => x.key));
  const github = keys.has("repoHistory") && keys.has("builder") ? 10 : 20;
  const weightsOk = o.parts.every((x) => x.weight === (x.key === "repoHistory" || x.key === "builder" ? github : WEIGHTS[x.key]));
  const W = o.parts.reduce((n, x) => n + x.weight, 0);
  const mean = Math.round(o.parts.reduce((n, x) => n + x.score * x.weight, 0) / W);
  // A part scored 0 is a missing repository counted in the mean only; every shown part reads 1 or more.
  const weakest = Math.min(...o.parts.filter((x) => x.score > 0).map((x) => x.score));
  const expected = o.gate === null ? mean : o.gate === "weakest" ? weakest + 30 : CAPS[o.gate];
  const wordOk = o.word === (view.card.coverage.bps < 5_000 ? "PARTIAL READ" : word(o.score));
  const ok = view.slug === row.slug && o.score === row.score && weightsOk && o.score === Math.max(1, Math.min(100, expected ?? -1)) && wordOk;
  if (ok) followed++;
  check(`card ${row.slug}: score follows the published weights and limits`, ok, `${o.score} ${o.word}${o.gate ? `, limit: ${o.gate}` : ""}`);
}
check("API serves cards to check", followed > 0, `${followed} of ${cards.length}`);
const first = cards[0];
if (first) {
  const r = await fetch(`${SITE}/card/${first.slug}/share.png`, { signal: AbortSignal.timeout(60_000) });
  const png = Buffer.from(await r.arrayBuffer());
  const isPng = png.subarray(1, 4).toString("latin1") === "PNG";
  check("share image is a 1600 x 900 PNG", r.ok && isPng && png.readUInt32BE(16) === 1600 && png.readUInt32BE(20) === 900, `/card/${first.slug}/share.png`);
}

// 5. links
for (const [label, url] of [["site", SITE], ["explorer", `${EXPLORER}/address/${C.pass}`]] as const) {
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(30_000) }).catch(() => undefined);
  check(`${label} answers`, Boolean(r && r.status < 400), `${url} ${r?.status ?? "unreachable"}`);
}

// 6. optional: the byte-for-byte rebuild
if (SOURCE) {
  const script = join(SOURCE, "script/reproduce.mjs");
  if (!existsSync(script)) check("--source has script/reproduce.mjs", false, SOURCE);
  else {
    try {
      const out = execFileSync("node", [script], { encoding: "utf8", env: { ...process.env, ROBINHOOD_RPC_URL: RPC } });
      check("every deployed contract rebuilds from the sources", /Every deployed contract rebuilds/.test(out), `${out.split("\n").filter((l) => /same code/.test(l)).length} addresses`);
    } catch (e) {
      check("every deployed contract rebuilds from the sources", false, String((e as { stdout?: string }).stdout ?? e).split("\n").slice(-2).join(" "));
    }
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
