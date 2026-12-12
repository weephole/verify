/**
 * Checks Weephole on Robinhood Chain (chain ID 4663) and Elysium (chain ID 99901) from your own machine: every contract
 * has code where the deployment files say, the contracts point at the owner, treasury, attester, keeper and feeds they
 * list, the pass costs $15 at the feed's price, the Review packages cost $49, $149 and $399 on both chains, the router
 * charges 0.5% (0.3% for Pro) with no owner, the HYPE/USD feed is fresh, and the public API answers with cards that
 * follow the published scoring rules. Nothing is signed or sent.
 *
 *   npm install && npm run verify
 *   npm run verify -- --source ../contracts      also rebuilds every contract from that checkout, byte for byte
 *
 * RPC: $ROBINHOOD_RPC_URL and $ELYSIUM_RPC_URL, or the public endpoints. API: $WEEPHOLE_URL or https://weephole.run.
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createPublicClient, defineChain, formatEther, getAddress, http, isAddressEqual, parseAbi, type Address, type Hex } from "viem";
import deployment from "./deployment-4663.json" with { type: "json" };
import elysiumDeployment from "./deployment-99901.json" with { type: "json" };

const RPC = process.env.ROBINHOOD_RPC_URL ?? "https://rpc.mainnet.chain.robinhood.com";
const ELYSIUM_RPC = process.env.ELYSIUM_RPC_URL ?? "https://rpc.elysium.kinetiq.xyz";
const SITE = (process.env.WEEPHOLE_URL ?? "https://weephole.run").replace(/\/+$/, "");
const EXPLORER = "https://robinhoodchain.blockscout.com";
const sourceArg = process.argv.indexOf("--source");
const SOURCE = sourceArg > 0 ? resolve(process.argv[sourceArg + 1] ?? "") : undefined;

const chain = defineChain({ id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const client = createPublicClient({ chain, transport: http(RPC, { retryCount: 3, timeout: 20_000 }) });
const C = {
  pass: getAddress(deployment.contracts.WeepholePass),
  registry: getAddress(deployment.contracts.WeepholeRegistry),
  review: getAddress(deployment.contracts.WeepholeReview),
  router: getAddress(deployment.contracts.WeepholeRouter),
};
const R = deployment.roles;
const FEED = getAddress(deployment.external.ChainlinkEthUsd);

const elysium = defineChain({ id: 99901, name: "Elysium", nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 }, rpcUrls: { default: { http: [ELYSIUM_RPC] } } });
const elysiumClient = createPublicClient({ chain: elysium, transport: http(ELYSIUM_RPC, { retryCount: 3, timeout: 20_000 }) });
const E = {
  pass: getAddress(elysiumDeployment.contracts.WeepholePass),
  review: getAddress(elysiumDeployment.contracts.WeepholeReview),
  feed: getAddress(elysiumDeployment.contracts.WeepholeFeed),
  registry: getAddress(elysiumDeployment.contracts.WeepholeRegistry),
};
const ER = elysiumDeployment.roles;

let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "ok  " : "FAIL"}  ${label}${detail ? `  (${detail})` : ""}`);
}
const same = (a: string, b: string) => isAddressEqual(getAddress(a), getAddress(b));
const readOn = <T>(on: typeof client | typeof elysiumClient, address: Address, signature: string, args: unknown[] = []) => {
  const abi = parseAbi([`function ${signature}`] as unknown as readonly [string]);
  const name = signature.slice(0, signature.indexOf("("));
  return on.readContract({ address, abi, functionName: name, args } as never) as Promise<T>;
};
const read = <T>(address: Address, signature: string, args: unknown[] = []) => readOn<T>(client, address, signature, args);
const readE = <T>(address: Address, signature: string, args: unknown[] = []) => readOn<T>(elysiumClient, address, signature, args);
// quote = ceil(price × 1e18 / answer): the smallest wei amount worth the price at the feed's answer.
const ceilOk = (quote: bigint, priceUsd8: bigint, answer: bigint) =>
  answer > 0n && quote * answer >= priceUsd8 * 10n ** 18n && (quote - 1n) * answer < priceUsd8 * 10n ** 18n;
async function api<T>(path: string): Promise<T> {
  const r = await fetch(`${SITE}${path}`, { signal: AbortSignal.timeout(30_000) });
  const body = (await r.json()) as T & { error?: { message?: string } };
  if (!r.ok) throw new Error(`${path}: ${body.error?.message ?? r.status}`);
  return body;
}

console.log(`Weephole on Robinhood Chain, read from ${RPC}\n`);

// 1. chain, code and deployment transactions
check("the RPC is Robinhood Chain (4663)", (await client.getChainId()) === 4663);
for (const [name, address] of [["WeepholeRegistry", C.registry], ["WeepholePass", C.pass], ["WeepholeReview", C.review], ["WeepholeRouter", C.router], ["Chainlink ETH/USD", FEED]] as const) {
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
check("review: owner", same(await read<Address>(C.review, "owner() view returns (address)"), R.owner));
check("review: treasury", same(await read<Address>(C.review, "treasury() view returns (address)"), R.treasury));
check("review: ETH/USD feed", same(await read<Address>(C.review, "usdFeed() view returns (address)"), FEED));
check("router: treasury", same(await read<Address>(C.router, "treasury() view returns (address)"), R.treasury));
check("router: pass", same(await read<Address>(C.router, "pass() view returns (address)"), C.pass));
const ownerless = await read<Address>(C.router, "owner() view returns (address)").then(() => false, () => true);
check("router: has no owner", ownerless);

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

// 3b. the Review packages in ETH, and the router's fee rates
const LIST: Record<string, number> = { "Token Review": 49, "Project Review": 149, "Protocol Review": 399 };
check("review: three packages", Number(await read<number>(C.review, "PACKAGES() view returns (uint8)")) === 3);
for (const [id, pkg] of Object.entries(p.reviewPackages)) {
  const price = await read<bigint>(C.review, "priceUsd8(uint8) view returns (uint256)", [Number(id)]);
  const list = LIST[pkg.name] ?? 0;
  check(`review: ${pkg.name} is $${list}`, price.toString() === pkg.priceUsd8 && price === BigInt(list) * 10n ** 8n, `$${Number(price) / 1e8}`);
  const q = await read<bigint>(C.review, "quote(uint8) view returns (uint256)", [Number(id)]);
  check(`review: ${pkg.name} quote is its price in ETH at the feed's price, rounded up`, ceilOk(q, price, answer), `${formatEther(q)} ETH`);
}
const feeBps = await read<bigint>(C.router, "feeBps() view returns (uint256)");
const proFeeBps = await read<bigint>(C.router, "proFeeBps() view returns (uint256)");
check("router: fee 0.5%, Pro fee 0.3%", Number(feeBps) === p.routerFeeBps && Number(proFeeBps) === p.routerProFeeBps, `${feeBps} and ${proFeeBps} bps`);
const [anyoneBps, anyonePro] = await read<readonly [bigint, boolean]>(C.router, "feeBpsOf(address) view returns (uint256, bool)", ["0x000000000000000000000000000000000000dEaD"]);
check("router: an account without a pass pays the standard rate", Number(anyoneBps) === p.routerFeeBps && anyonePro === false, `${anyoneBps} bps`);
const routerEth = await client.getBalance({ address: C.router });
check("router: holds no ETH between trades", routerEth === 0n, `${formatEther(routerEth)} ETH`);

// 4. Elysium: the registry of released scans, the pass paid in HYPE, the Review packages, and the HYPE/USD feed both read
console.log(`\nWeephole on Elysium, read from ${ELYSIUM_RPC}\n`);
check("the RPC is Elysium (99901)", (await elysiumClient.getChainId()) === 99901);
for (const [name, address] of [["WeepholeRegistry", E.registry], ["WeepholePass", E.pass], ["WeepholeReview", E.review], ["WeepholeFeed", E.feed]] as const) {
  const code = await elysiumClient.getCode({ address });
  check(`${name} has code at ${address}`, Boolean(code && code.length > 2), code ? `${(code.length - 2) / 2} bytes` : "none");
}
for (const [name, d] of Object.entries(elysiumDeployment.deployed)) {
  const r = await elysiumClient.getTransactionReceipt({ hash: d.tx as Hex });
  const address = (elysiumDeployment.contracts as Record<string, string>)[name]!;
  check(`${name} was created by its deployment transaction`, r.status === "success" && !!r.contractAddress && same(r.contractAddress, address) && Number(r.blockNumber) === d.block, `block ${r.blockNumber}`);
}
check("pass: owner", same(await readE<Address>(E.pass, "owner() view returns (address)"), ER.owner));
check("pass: treasury", same(await readE<Address>(E.pass, "treasury() view returns (address)"), ER.treasury));
check("pass: HYPE/USD feed", same(await readE<Address>(E.pass, "ethUsdFeed() view returns (address)"), E.feed));
check("review: owner", same(await readE<Address>(E.review, "owner() view returns (address)"), ER.owner));
check("review: treasury", same(await readE<Address>(E.review, "treasury() view returns (address)"), ER.treasury));
check("review: HYPE/USD feed", same(await readE<Address>(E.review, "usdFeed() view returns (address)"), E.feed));
check("feed: owner", same(await readE<Address>(E.feed, "owner() view returns (address)"), ER.owner));
check("feed: keeper", same(await readE<Address>(E.feed, "keeper() view returns (address)"), ER.keeper));
check("registry on Elysium: owner", same(await readE<Address>(E.registry, "owner() view returns (address)"), ER.owner));
check("registry on Elysium: attester", same(await readE<Address>(E.registry, "attester() view returns (address)"), ER.attester));

const hypeDescription = await readE<string>(E.feed, "description() view returns (string)");
const hypeDecimals = await readE<number>(E.feed, "decimals() view returns (uint8)");
check("feed: HYPE / USD with 8 decimals", hypeDescription === "HYPE / USD" && Number(hypeDecimals) === 8, hypeDescription);
const [, hype, , updatedAt] = await readE<readonly [bigint, bigint, bigint, bigint, bigint]>(E.feed, "latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)");
const head = await elysiumClient.getBlock();
const maxAge = await readE<bigint>(E.pass, "MAX_STALENESS() view returns (uint256)");
const age = Number(head.timestamp - updatedAt);
check(
  "feed: fresh, inside the pass's staleness limit",
  hype > 0n && updatedAt > 0n && updatedAt <= head.timestamp && BigInt(age) <= maxAge,
  `$${(Number(hype) / 1e8).toFixed(4)}, ${Math.floor(age / 3600)} h ${Math.floor((age % 3600) / 60)} min old, limit ${Number(maxAge) / 3600} h`,
);

const ep = elysiumDeployment.parameters;
const hypePassPrice = await readE<bigint>(E.pass, "priceUsd8() view returns (uint256)");
check("pass: price", hypePassPrice.toString() === ep.passPriceUsd8, `$${Number(hypePassPrice) / 1e8}`);
const hypePeriod = await readE<bigint>(E.pass, "PERIOD() view returns (uint256)");
check("pass: one pass is 30 days", Number(hypePeriod) === ep.passPeriodSeconds && Number(hypePeriod) === 30 * 86_400);
const hypeQuote = await readE<bigint>(E.pass, "quote(uint8) view returns (uint256)", [1]);
check("pass: quote is the price in HYPE at the feed's price, rounded up", ceilOk(hypeQuote, hypePassPrice, hype), `${formatEther(hypeQuote)} HYPE`);
const hypeUsd = Number((hypeQuote * hype) / 10n ** 18n) / 1e8;
check("pass: quote is worth $15", Math.abs(hypeUsd - 15) < 0.01, `$${hypeUsd.toFixed(4)}`);

const packages = await readE<number>(E.review, "PACKAGES() view returns (uint8)");
check("review: three packages", Number(packages) === 3);
for (const [id, pkg] of Object.entries(ep.reviewPackages)) {
  const price = await readE<bigint>(E.review, "priceUsd8(uint8) view returns (uint256)", [Number(id)]);
  const list = LIST[pkg.name] ?? 0;
  check(`review: ${pkg.name} is $${list}`, price.toString() === pkg.priceUsd8 && price === BigInt(list) * 10n ** 8n, `$${Number(price) / 1e8}`);
  const q = await readE<bigint>(E.review, "quote(uint8) view returns (uint256)", [Number(id)]);
  check(`review: ${pkg.name} quote is its price in HYPE at the feed's price, rounded up`, ceilOk(q, price, hype), `${formatEther(q)} HYPE`);
}

// 5. the public API (it reports no chain here: these checks hold on any network)
console.log(`\nThe public API at ${SITE}\n`);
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

// 6. links
for (const [label, url] of [["site", SITE], ["explorer", `${EXPLORER}/address/${C.pass}`]] as const) {
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(30_000) }).catch(() => undefined);
  check(`${label} answers`, Boolean(r && r.status < 400), `${url} ${r?.status ?? "unreachable"}`);
}

// 7. optional: the byte-for-byte rebuild
if (SOURCE) {
  const script = join(SOURCE, "script/reproduce.mjs");
  if (!existsSync(script)) check("--source has script/reproduce.mjs", false, SOURCE);
  else {
    try {
      const out = execFileSync("node", [script], { encoding: "utf8", env: { ...process.env, ROBINHOOD_RPC_URL: RPC, ELYSIUM_RPC_URL: ELYSIUM_RPC } });
      check("every deployed contract rebuilds from the sources", /Every deployed contract rebuilds/.test(out), `${out.split("\n").filter((l) => /same code/.test(l)).length} addresses`);
    } catch (e) {
      check("every deployed contract rebuilds from the sources", false, String((e as { stdout?: string }).stdout ?? e).split("\n").slice(-2).join(" "));
    }
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
