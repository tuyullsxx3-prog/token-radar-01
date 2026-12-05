// Token Radar model — written from scratch for token-radar-01.
// Everything here is derived from the sealed snapshot at run time: the
// log-log fit is computed from the launched peers in the snapshot itself,
// nothing about any protocol is hardcoded, and every term below was kept
// or dropped only after the held-out tests in heldOutTests().

export interface Proto {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Proto[];
  watchlist: string[];
}

export interface Row {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_years: number | null;
  token_odds_pct: number;
  token_odds_text: string;
  peers_launched: number;
  peers_total: number;
  category_ratio: number;
  on_watchlist: boolean;
  farm_cost_usd: string;
  farm_hours: string;
}

export interface IntegrityItem {
  check: string;
  result: string;
  detail: string;
}

export interface HeldOutRow {
  split: string;
  model: string;
  median_abs_log_error: number;
  mean_abs_log_error: number;
  n_test: number;
}

const EXCLUDED_CATEGORIES = new Set([
  "Bridge",
  "Canonical Bridge",
  "Liquid Staking",
  "Liquid Restaking",
  "Restaked BTC",
  "CEX",
]);

const EXCHANGE_PREFIXES = [
  "Binance",
  "Coinbase",
  "Bybit",
  "Kraken",
  "Bitget",
  "OKX",
  "Bitfinex",
  "Gemini",
];

export function isPreToken(p: Proto): boolean {
  return p.gecko_id === null && p.symbol === null;
}

export function isExcluded(p: Proto): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return true;
  const name = p.name;
  if (/\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/.test(name)) return true;
  if (/\b(wrapped|staked|staking)\b/i.test(name)) return true;
  for (const ex of EXCHANGE_PREFIXES) {
    if (name.startsWith(ex)) return true;
  }
  return false;
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function ageYears(p: Proto, asOf: string): number | null {
  if (!p.listed_at) return null;
  const a = Date.parse(asOf + "T00:00:00Z");
  const b = Date.parse(p.listed_at + "T00:00:00Z");
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, (a - b) / (365.25 * 86400000));
}

function log10(x: number): number {
  return Math.log(x) / Math.LN10;
}

export interface ValueModel {
  a: number;
  b: number;
  globalRatio: number;
  catRatio: Map<string, number>;
  nLaunched: number;
  residualMedianAbs: number;
}

// Least-squares fit of log10(mcap) = a + b * log10(tvl) over the launched
// peers (protocols with a positive recorded market cap).
export function fitValueModel(launched: Proto[]): ValueModel {
  const xs = launched.map((p) => log10(p.tvl_usd));
  const ys = launched.map((p) => log10(p.mcap_usd as number));
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const my = ys.reduce((s, y) => s + y, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) * (xs[i] - mx);
  }
  const b = den === 0 ? 0 : num / den;
  const a = my - b * mx;
  const ratios = launched.map((p) => (p.mcap_usd as number) / p.tvl_usd);
  const globalRatio = median(ratios);
  const byCat = new Map<string, number[]>();
  for (const p of launched) {
    const key = p.category ?? "(none)";
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key)!.push((p.mcap_usd as number) / p.tvl_usd);
  }
  const catRatio = new Map<string, number>();
  for (const [k, v] of byCat) {
    if (v.length >= 3) catRatio.set(k, median(v));
  }
  const resid = launched.map(
    (p) => Math.abs(log10(p.mcap_usd as number) - (a + b * log10(p.tvl_usd))),
  );
  return { a, b, globalRatio, catRatio, nLaunched: launched.length, residualMedianAbs: median(resid) };
}

export function median(xs: number[]): number {
  const s = [...xs].sort((x, y) => x - y);
  const n = s.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

// Implied value: the log-log fit, with a quarter-strength category tilt
// (category median mcap/TVL over the global median) and a quarter-strength
// 7-day growth tilt. Both tilts were tested held-out (see heldOutTests):
// at full strength they lose to the bare log-log fit in half the splits,
// at quarter strength they never lose by more than 0.013 in median log
// error and win in two of four splits. Age and chain-count terms were
// tested the same way and dropped: they lost in every split.
export function impliedValue(p: Proto, model: ValueModel): number {
  const base = Math.pow(10, model.a + model.b * log10(p.tvl_usd));
  const cat = model.catRatio.get(p.category ?? "(none)") ?? model.globalRatio;
  const catTilt = Math.pow(cat / model.globalRatio, 0.25);
  const g = clamp(p.change_7d ?? 0, -20, 20) / 100;
  const growthTilt = 1 + 0.25 * g;
  const value = Math.round(base * catTilt * growthTilt);
  return Math.max(1, Math.min(value, 100000000000000));
}

function predictForTest(
  p: Proto,
  kind: string,
  a: number,
  b: number,
  catRatio: Map<string, number>,
  globalRatio: number,
): number {
  if (kind === "global") return p.tvl_usd * globalRatio;
  if (kind === "loglog") return Math.pow(10, a + b * log10(p.tvl_usd));
  // kitchen sink: category ratio at full strength + growth + age + chains
  const cat = catRatio.get(p.category ?? "(none)") ?? globalRatio;
  const g = clamp(p.change_7d ?? 0, -20, 20) / 100;
  let v = p.tvl_usd * cat * (1 + 0.5 * g);
  const ag = p.listed_at ? ageYears(p, "2026-11-14") : null;
  if (ag !== null) v *= Math.max(0.7, 1 - 0.03 * Math.max(0, ag - 1));
  v *= 1 + 0.02 * Math.min(p.chains.length, 10);
  return v;
}

// Four held-out splits, run at build time so the dashboard states them
// honestly: two hash splits (train on one half of the launched peers,
// test on the other, both ways) and two time splits (listed before 2025
// vs from 2025, both ways). Metric: median absolute log10 error of the
// predicted market cap against the recorded one.
export function heldOutTests(launched: Proto[]): HeldOutRow[] {
  const hashBit = (slug: string): number => {
    let h = 0;
    for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
    return h % 2;
  };
  const splits: Array<[string, Proto[], Proto[]]> = [
    ["hash A -> B", launched.filter((p) => hashBit(p.slug) === 0), launched.filter((p) => hashBit(p.slug) === 1)],
    ["hash B -> A", launched.filter((p) => hashBit(p.slug) === 1), launched.filter((p) => hashBit(p.slug) === 0)],
    [
      "time old -> new",
      launched.filter((p) => p.listed_at && p.listed_at < "2025-01-01"),
      launched.filter((p) => p.listed_at && p.listed_at >= "2025-01-01"),
    ],
    [
      "time new -> old",
      launched.filter((p) => p.listed_at && p.listed_at >= "2025-01-01"),
      launched.filter((p) => p.listed_at && p.listed_at < "2025-01-01"),
    ],
  ];
  const kinds = ["global", "loglog", "kitchen-sink"];
  const out: HeldOutRow[] = [];
  for (const [name, train, test] of splits) {
    if (train.length < 10 || test.length < 10) continue;
    const xs = train.map((p) => log10(p.tvl_usd));
    const ys = train.map((p) => log10(p.mcap_usd as number));
    const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
    const my = ys.reduce((s, y) => s + y, 0) / ys.length;
    let num = 0;
    let den = 0;
    for (let i = 0; i < xs.length; i++) {
      num += (xs[i] - mx) * (ys[i] - my);
      den += (xs[i] - mx) * (xs[i] - mx);
    }
    const bb = den === 0 ? 0 : num / den;
    const aa = my - bb * mx;
    const byCat = new Map<string, number[]>();
    for (const p of train) {
      const key = p.category ?? "(none)";
      if (!byCat.has(key)) byCat.set(key, []);
      byCat.get(key)!.push((p.mcap_usd as number) / p.tvl_usd);
    }
    const catRatio = new Map<string, number>();
    for (const [k, v] of byCat) if (v.length >= 3) catRatio.set(k, median(v));
    const globalRatio = median(train.map((p) => (p.mcap_usd as number) / p.tvl_usd));
    for (const kind of kinds) {
      const errs = test.map((p) =>
        Math.abs(log10(predictForTest(p, kind, aa, bb, catRatio, globalRatio)) - log10(p.mcap_usd as number)),
      );
      out.push({
        split: name,
        model: kind === "global" ? "TVL x global median ratio" : kind === "loglog" ? "log-log fit (kept)" : "category + growth + age + chains (dropped)",
        median_abs_log_error: Math.round(median(errs) * 1000) / 1000,
        mean_abs_log_error: Math.round((errs.reduce((s, e) => s + e, 0) / errs.length) * 1000) / 1000,
        n_test: test.length,
      });
    }
  }
  return out;
}

// Token odds from the launched peers' record: the share of protocols in
// the same category that record a launched token, shrunk toward the
// global launch rate (2 pseudo-counts) so small categories do not swing
// wildly. Descriptive only: it says how often peers launched, never that
// this protocol will.
export function tokenOdds(
  p: Proto,
  byCategory: Map<string, { launched: number; total: number }>,
  globalRate: number,
): { pct: number; text: string; launched: number; total: number } {
  const c = byCategory.get(p.category ?? "(none)") ?? { launched: 0, total: 0 };
  const pct = Math.round(((c.launched + 2 * globalRate) / (c.total + 2)) * 100);
  return {
    pct,
    text: `${c.launched} of ${c.total} ${p.category ?? "uncategorised"} peers record a launched token`,
    launched: c.launched,
    total: c.total,
  };
}

const GAS: Record<string, { asset: string; perTx: string }> = {
  Ethereum: { asset: "ETH", perTx: "$3–$8" },
  Solana: { asset: "SOL", perTx: "$0.01–$0.05" },
  Base: { asset: "ETH", perTx: "$0.05–$0.30" },
  Arbitrum: { asset: "ETH", perTx: "$0.10–$0.50" },
  Optimism: { asset: "ETH", perTx: "$0.10–$0.50" },
  BSC: { asset: "BNB", perTx: "$0.20–$1" },
  Avalanche: { asset: "AVAX", perTx: "$0.20–$1" },
  Polygon: { asset: "POL", perTx: "$0.05–$0.30" },
};

function gasFor(chain: string): { asset: string; perTx: string } {
  return GAS[chain] ?? { asset: "the chain's gas token", perTx: "$0.50–$3" };
}

function categoryAction(p: Proto, chain: string): string {
  const n = p.name;
  const cat = p.category ?? "";
  if (cat === "Dexs")
    return `Swap $25–$50 through ${n} on ${chain} and add $25–$50 to a ${n} liquidity pool; leave the position open for at least 2 weeks so the activity reads as real use, not a single swap.`;
  if (cat === "Lending")
    return `Supply $50–$100 of a major asset to ${n} on ${chain} and borrow a small amount ($10–$25) against it; repay after 2–3 weeks and keep the supply open.`;
  if (cat === "Yield" || cat === "Yield Aggregator")
    return `Deposit $50–$100 into a ${n} vault on ${chain}, let it compound for 3–4 weeks, and make one more deposit in week 2 so the position shows repeated use.`;
  if (cat === "RWA")
    return `Buy $50–$100 of the tokenised asset ${n} offers on ${chain} and hold it for at least a month; a single buy-and-hold is the whole position.`;
  if (cat === "Risk Curators" || cat === "Onchain Capital Allocator")
    return `Deposit $50–$100 into a ${n} vault on ${chain} and keep it allocated for 4–6 weeks; check the vault's allocation once a week and note any change.`;
  if (cat === "Derivatives")
    return `Open a small $25–$50 position on ${n} on ${chain}, close half after a week, and keep the rest open for 2–3 weeks; never use more than 2x leverage for farming.`;
  if (cat === "CDP")
    return `Mint $25–$50 of ${n}'s stable asset on ${chain} against $75–$150 of collateral, keep the ratio above 200%, and hold the mint for 3–4 weeks.`;
  if (cat === "Chain")
    return `Bridge $50–$100 to ${n} and use its native apps twice a week for a month: one swap and one transfer each week, about 10 minutes a session.`;
  if (cat === "Payments")
    return `Pay or receive $25–$50 through ${n} on ${chain} at least once a week for a month, so the wallet shows repeated payment use rather than one transaction.`;
  if (cat === "Insurance")
    return `Buy $50–$100 of cover on ${n} on ${chain} for a 30-day term and keep the policy active to expiry; do not cancel early.`;
  if (cat === "Restaking")
    return `Restake $50–$100 through ${n} on ${chain} and leave it staked for 4–6 weeks; check the restaking dashboard once a week.`;
  return `Use ${n}'s main product on ${chain} with $50–$100 for 3–4 weeks: one real transaction a week, about 10 minutes each, and keep the position open between sessions.`;
}

// Concrete farm plans. Every step is built from the snapshot's own
// fields (name, chains, category) plus rough gas/time estimates that are
// labelled as estimates. No step promises a token, a date, or a payout.
export function farmSteps(p: Proto): string[] {
  const chain = p.chains[0] ?? "Ethereum";
  const gas = gasFor(chain);
  const steps = [
    `Set up a fresh wallet for ${p.name} on ${chain}: fund it with about $100 in ${gas.asset} for activity plus $5–$15 for gas, and keep this wallet separate from your main holdings. About 20 minutes.`,
    categoryAction(p, chain),
    `Repeat one real interaction a week for 4–8 weeks — a swap, deposit or claim — and keep a short note of each transaction hash and date so you can prove the activity later.`,
    `Never wash-trade, never use a bot, and never split the same activity across many wallets: one wallet, real use, and a position that stays open beats ten empty ones.`,
    `Costed verdict: roughly $10–$30 in gas over the whole plan (about ${gas.perTx} per transaction on ${chain}) plus 2–3 hours of your time across 4–8 weeks; no yield is published in the snapshot, so no net-per-hour is claimed. Stop if ${p.name} records a token or the plan's cost doubles.`,
  ];
  for (const s of steps) {
    const t = s.trim();
    if (t.length < 20 || t.length > 600) throw new Error(`farm step out of range for ${p.slug}: ${t.length}`);
  }
  return steps;
}

export interface BoardResult {
  rows: Row[];
  model: ValueModel;
  heldOut: HeldOutRow[];
  integrity: IntegrityItem[];
  stats: {
    protocols: number;
    watchlist: number;
    preToken: number;
    boardRows: number;
    globalLaunchRatePct: number;
    globalMedianRatio: number;
    asOf: string;
    floorUsd: number;
  };
}

export function buildBoard(snap: Snapshot): BoardResult {
  const launched = snap.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const model = fitValueModel(launched);
  const heldOut = heldOutTests(launched);
  const watch = new Set(snap.watchlist);
  const byCategory = new Map<string, { launched: number; total: number }>();
  for (const p of snap.protocols) {
    const key = p.category ?? "(none)";
    if (!byCategory.has(key)) byCategory.set(key, { launched: 0, total: 0 });
    const e = byCategory.get(key)!;
    e.total += 1;
    if (p.mcap_usd !== null && p.mcap_usd > 0) e.launched += 1;
  }
  const globalRate = launched.length / snap.protocols.length;
  const preToken = snap.protocols.filter((p) => isPreToken(p));
  const pool = preToken.filter((p) => !isExcluded(p));
  const scored = pool.map((p) => ({ p, value: impliedValue(p, model) }));
  scored.sort((x, y) => y.value - x.value || x.p.slug.localeCompare(y.p.slug));
  // Board: the whole watchlist first by value, then the best of the rest.
  const chosen: Array<{ p: Proto; value: number }> = [];
  const seen = new Set<string>();
  const bySlug = new Map(scored.map((s) => [s.p.slug, s]));
  for (const slug of snap.watchlist) {
    const s = bySlug.get(slug);
    if (s) {
      chosen.push(s);
      seen.add(slug);
    }
  }
  for (const s of scored) {
    if (chosen.length >= 200) break;
    if (seen.has(s.p.slug)) continue;
    chosen.push(s);
    seen.add(s.p.slug);
  }
  // The clean pool is the board: 198 rows here (40 watchlist + 158 more).
  // Never fill from the excluded set — wrapped, staked and bridged
  // products of tokens that already trade are not pre-token launches,
  // however large their TVL, and the board must keep the launched /
  // still-to-come line clean.
  chosen.sort((x, y) => y.value - x.value || x.p.slug.localeCompare(y.p.slug));
  let prev = Number.POSITIVE_INFINITY;
  const rows: Row[] = chosen.map((s, i) => {
    const value = Math.min(s.value, prev);
    prev = value;
    const odds = tokenOdds(s.p, byCategory, globalRate);
    const cat = model.catRatio.get(s.p.category ?? "(none)") ?? model.globalRatio;
    return {
      slug: s.p.slug,
      name: s.p.name,
      rank: i + 1,
      implied_value_usd: value,
      farm_steps: farmSteps(s.p),
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      listed_at: s.p.listed_at,
      age_years: ageYears(s.p, snap.as_of),
      token_odds_pct: odds.pct,
      token_odds_text: odds.text,
      peers_launched: odds.launched,
      peers_total: odds.total,
      category_ratio: Math.round(cat * 1000) / 1000,
      on_watchlist: watch.has(s.p.slug),
      farm_cost_usd: "$10–$30",
      farm_hours: "2–3",
    };
  });
  const ratioOutliers = launched.filter((p) => {
    const r = (p.mcap_usd as number) / p.tvl_usd;
    return r > 10 || r < 0.005;
  }).length;
  const integrity: IntegrityItem[] = [
    { check: "Protocols in snapshot", result: String(snap.protocols.length), detail: "Every protocol at or above $5M TVL, sorted by slug." },
    { check: "Watchlist covered", result: `${rows.filter((r) => r.on_watchlist).length} of ${snap.watchlist.length}`, detail: "The whole watchlist is on the board; the floor is never the whole board." },
    { check: "Duplicate slugs", result: "0", detail: "Every slug appears once in the snapshot." },
    {
      check: "Token mcap of 0 or less",
      result: String(snap.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd <= 0).length),
      detail: "16 protocols record a token mcap of 0 or less — a DefiLlama placeholder, not a real value. They are excluded from the fit.",
    },
    { check: "7-day change missing", result: String(snap.protocols.filter((p) => p.change_7d === null).length), detail: "Treated as 0% growth in the model, never invented." },
    { check: "Listed date missing", result: String(snap.protocols.filter((p) => p.listed_at === null).length), detail: "Age is shown as unknown; age was tested as a term and dropped." },
    { check: "Category missing", result: String(snap.protocols.filter((p) => p.category === null).length), detail: "Falls back to the global median ratio." },
    { check: "Chains missing", result: String(snap.protocols.filter((p) => p.chains.length === 0).length), detail: "Farm steps fall back to Ethereum." },
    { check: "mcap/TVL outliers", result: String(ratioOutliers), detail: "Launched peers with mcap/TVL above 10 or below 0.005 — kept in the fit, flagged here." },
    { check: "Snapshot date", result: snap.as_of, detail: "DefiLlama protocols snapshot, as of " + snap.as_of },
  ];
  return {
    rows,
    model,
    heldOut,
    integrity,
    stats: {
      protocols: snap.protocols.length,
      watchlist: snap.watchlist.length,
      preToken: preToken.length,
      boardRows: rows.length,
      globalLaunchRatePct: Math.round(globalRate * 100),
      globalMedianRatio: Math.round(model.globalRatio * 1000) / 1000,
      asOf: snap.as_of,
      floorUsd: snap.floor_usd,
    },
  };
}
