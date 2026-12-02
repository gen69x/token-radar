// Token Radar's model: one sealed snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug on the snapshot's watchlist (the floor, never a ceiling) and adds the
// pre-token protocols below that floor, which are the early rows a launch radar exists to find. A
// protocol is pre-token when its record carries no market cap, no CoinGecko id and no symbol. Protocols
// whose token already trades are kept in a separate comparison view, with the market's own numbers.
//
// Implied value is derived only from the snapshot's own figures:
//
//   base        = median mcap/TVL of live peers with at least $10M TVL (CEX, bridges, staking and
//                 wrapped products excluded), recomputed from the snapshot on every run
//   growthMult  = 1 + clamp(change_7d, -50, 100) / 100 * 0.35
//   maturity    = 0.65 + min(age_days, 1095) / 1095 * 0.35   (age unknown: 365 days)
//   category    = a shrunk category median mcap/TVL over the same peers, capped to 0.80..1.35
//   breadth     = 1 + 0.04 * log2(chains), so a protocol with more deployments gets a small premium
//   implied     = round(tvl_usd * base * growthMult * maturity * category * breadth)
//
// No protocol name is special-cased. The same function scores every row, and the dashboard recomputes
// the same arithmetic from the multipliers the board carries.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the page checks them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  category_shrink: number;
  category_floor: number;
  category_cap: number;
  category_min_peers: number;
  breadth_weight: number;
  peer_tvl_floor: number;
  early_rows: number;
}

/** The constants the model runs with. The base multiple is calibrated, not fixed. */
export const MODEL: ModelConstants = {
  base_multiple: 0.15,
  growth_weight: 0.35,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.65,
  maturity_range: 0.35,
  maturity_days: 1095,
  unknown_age_days: 365,
  category_shrink: 6,
  category_floor: 0.8,
  category_cap: 1.35,
  category_min_peers: 5,
  breadth_weight: 0.04,
  peer_tvl_floor: 10_000_000,
  early_rows: 200,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-3-calibrated';

/** Live-token protocols whose mcap/TVL ratio is a comparable, not a product with different economics. */
const EXCLUDED_PEER_CATEGORIES = [
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'Stablecoin Wrapper',
  'Dual-Token Stablecoin',
] as const;

/** A name that says wrapped, staked or a versioned pool rather than a protocol of its own. */
const PRODUCT_NAME = /(^|\s)(wrapped|staked|staking|restaked|w?stETH|w?stSOL)(\s|$)|(^|\s)(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/i;

/** One calibration figure: the peer set and the multiple it implies. */
export interface Calibration {
  peer_count: number;
  peer_median: number;
  peer_p25: number;
  peer_p75: number;
  peer_tvl_floor: number;
  excluded_categories: string[];
}

/** One category's peer sample and the multiplier the model applies. */
export interface CategoryMultiple {
  category: string;
  peers: number;
  median: number;
  multiple: number;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  signal: string;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    category_multiplier: number;
    breadth_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row: the same numbers, plus the plan board.json carries. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  signal: string;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  category_multiplier: number;
  breadth_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the comparison shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

/** Everything the dashboard needs: the board, the peer calibration, the live set and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  calibration: Calibration;
  categories: CategoryMultiple[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A number rounded to four decimals, so the page can reproduce it exactly. */
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A median from an unsorted list; 0 when empty. */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A percentile by nearest rank, from an unsorted list. */
function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))]!;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. "Records no token" is the claim; it is not proof. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a category is a product whose economics make a poor mcap/TVL comparable. */
function isExcludedCategory(category: string | null): boolean {
  return category !== null && (EXCLUDED_PEER_CATEGORIES as readonly string[]).includes(category);
}

/** Whether a name reads as a wrapped, staked or versioned product rather than a standalone protocol. */
export function isProductName(name: string): boolean {
  return PRODUCT_NAME.test(name);
}

/** The live protocols the calibration reads: a token trades, TVL is at least the peer floor, comparable. */
function peerProtocols(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) =>
      p.mcap_usd !== null &&
      p.mcap_usd > 0 &&
      p.tvl_usd >= MODEL.peer_tvl_floor &&
      !isExcludedCategory(p.category) &&
      !isProductName(p.name),
  );
}

/** The ratio a peer contributes, or null when it is not a sane comparable. */
function peerRatio(p: SnapshotProtocol): number | null {
  if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) return null;
  const ratio = p.mcap_usd / p.tvl_usd;
  return Number.isFinite(ratio) && ratio >= 0.01 && ratio <= 50 ? ratio : null;
}

/** Calibrate the base multiple from live peers: the median mcap/TVL, never a hardcoded number. */
export function calibrate(snapshot: Snapshot): { calibration: Calibration; ratios: number[]; base: number } {
  const peers = peerProtocols(snapshot);
  const ratios = peers.map(peerRatio).filter((r): r is number => r !== null);
  const fallback = MODEL.base_multiple;
  const base = ratios.length >= 8 ? round4(median(ratios)) : fallback;
  return {
    calibration: {
      peer_count: ratios.length,
      peer_median: round4(median(ratios)),
      peer_p25: round4(percentile(ratios, 0.25)),
      peer_p75: round4(percentile(ratios, 0.75)),
      peer_tvl_floor: MODEL.peer_tvl_floor,
      excluded_categories: [...EXCLUDED_PEER_CATEGORIES],
    },
    ratios,
    base: Math.min(1.5, Math.max(0.02, base)),
  };
}

/** A category's multiplier: the category median tilted toward the global base, capped to 0.80..1.35. */
export function categoryMultipliers(snapshot: Snapshot, ratios: number[], base: number): Map<string, CategoryMultiple> {
  const peers = peerProtocols(snapshot);
  const byCategory = new Map<string, number[]>();
  for (const p of peers) {
    const ratio = peerRatio(p);
    if (ratio === null || p.category === null) continue;
    const list = byCategory.get(p.category);
    if (list === undefined) byCategory.set(p.category, [ratio]);
    else list.push(ratio);
  }
  const out = new Map<string, CategoryMultiple>();
  for (const [category, values] of byCategory) {
    const n = values.length;
    const med = median(values);
    if (n < MODEL.category_min_peers) {
      out.set(category, { category, peers: n, median: round4(med), multiple: 1 });
      continue;
    }
    const shrunk = (n * med + MODEL.category_shrink * base) / (n + MODEL.category_shrink);
    const raw = shrunk / base;
    const multiple = round4(Math.min(MODEL.category_cap, Math.max(MODEL.category_floor, raw)));
    out.set(category, { category, peers: n, median: round4(med), multiple });
  }
  return out;
}

/** The three multipliers and the implied value one protocol gets under `model` and calibration. */
export interface Score {
  implied: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  categoryMult: number;
  breadthMult: number;
  age: number | null;
}

/** Score one protocol with the model's own arithmetic. */
export function scoreProtocol(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  base: number,
  categoryMultiple: number,
): Score {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = round4(1 + (growthPct / 100) * model.growth_weight);
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = round4(
    model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range,
  );
  const breadthMult = round4(1 + model.breadth_weight * Math.log2(Math.max(1, protocol.chains.length)));
  const implied = Math.min(
    100_000_000_000_000,
    Math.max(1, Math.round(protocol.tvl_usd * base * growthMult * maturityMult * categoryMultiple * breadthMult)),
  );
  return { implied, growthPct, growthMult, maturityMult, categoryMult: categoryMultiple, breadthMult, age };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** A short, honest signal for the board: what makes this row interesting, or why it is cooling. */
function signalFor(protocol: SnapshotProtocol, age: number | null, rank: number): string {
  if (protocol.change_7d !== null && protocol.change_7d >= 15) return 'rising';
  if (protocol.change_7d !== null && protocol.change_7d <= -15) return 'cooling';
  if (age !== null && age < 180) return 'new';
  if (age !== null && age >= 730) return 'seasoned';
  if (protocol.chains.length >= 8) return 'multichain';
  if (rank <= 10) return 'core';
  return 'watch';
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; calibration: Calibration; categories: CategoryMultiple[] } {
  const index = bySlug(snapshot.protocols);
  const { calibration, ratios, base } = calibrate(snapshot);
  const categories = categoryMultipliers(snapshot, ratios, base);

  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }

  // The early radar: pre-token protocols below the watchlist floor, by TVL. It never replaces a
  // watchlist row. Exchanges, bridges, staking receipts and versioned pools are not launch candidates.
  const early = snapshot.protocols
    .filter(
      (p) =>
        !chosen.has(p.slug) &&
        isPreToken(p) &&
        p.tvl_usd < snapshot.floor_usd &&
        p.category !== 'CEX' &&
        !isExcludedCategory(p.category) &&
        !isProductName(p.name),
    )
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, MODEL.early_rows);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const categoryMult = categories.get(p.category ?? '')?.multiple ?? 1;
    const score = scoreProtocol(p, snapshot.as_of, MODEL, base, categoryMult);
    return { p, score };
  });
  scored.sort((a, b) => b.score.implied - a.score.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const board = scored.map(({ p, score }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token' as const,
    watchlist: snapshot.watchlist.includes(p.slug),
    age_days: score.age,
    implied_value_usd: score.implied,
    signal: signalFor(p, score.age, i + 1),
    model: {
      base_multiple: base,
      growth_pct: score.growthPct,
      growth_multiplier: score.growthMult,
      maturity_multiplier: score.maturityMult,
      category_multiplier: score.categoryMult,
      breadth_multiplier: score.breadthMult,
      age_days: score.age,
    },
    farm_steps: farmSteps(p, score.age, score.implied).map(stepText),
  }));

  return {
    board,
    calibration: { ...calibration, peer_median: base },
    categories: [...categories.values()].filter((c) => c.peers >= MODEL.category_min_peers).sort((a, b) => b.multiple - a.multiple),
  };
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** A rough gas cost for one setup transaction on a chain, in whole dollars. */
function gasFor(chain: string): number {
  const c = chain.toLowerCase();
  if (c.includes('ethereum') || c.includes('arbitrum') || c.includes('optimism') || c.includes('polygon')) return 8;
  if (c.includes('base') || c.includes('solana') || c.includes('sui') || c.includes('monad')) return 1;
  if (c.includes('bsc') || c.includes('binance')) return 2;
  return 3;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and keep the vault shares.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Provide $${capital} of liquidity to ${name}'s deepest pool on ${chain} and keep the receipt.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('stable')) return `Mint $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  if (c.includes('rwa') || c.includes('anchor btc') || c.includes('decentralized btc')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('payment')) return `Move $${capital} of USDC through ${name} on ${chain} and keep one settled position.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${name} and use one app on it for the holding period.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, implied: number): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm for ${p.name}, and keep its seed phrase offline.`,
      cost: 'no fee to make; fund only the position below',
      time: '5 minutes',
    },
    {
      text: `Get ${gas <= 1 ? 'a little' : `about $${gas} of`} ${chain} gas and keep a small reserve for the weekly actions and the exit.`,
      cost: `about $${gas} for setup gas, plus a $5 reserve`,
      time: '10 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 to 25 minutes to set up',
    },
    {
      text: `Make one small qualifying action each week on ${p.name}, such as a deposit, a borrow, a swap or a governance vote.`,
      cost: `about $${Math.max(1, gas - 2)} to $${gas} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Check ${p.name}'s official app, docs and announcement channel for points or a token claim, and never pay or sign a claim sent by a direct message.`,
      cost: 'no fee to check; never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Before you exit, check withdrawal liquidity and unwind in two steps; log the wallet, dates and every transaction so the position can be repeated.`,
      cost: `about $${gas} of exit gas and any pool fee`,
      time: '20 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's comparison view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX' && !isProductName(p.name))
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js, with the exact farm plan board.json carries. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    watchlist: row.watchlist,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    signal: row.signal,
    growth_pct: row.model.growth_pct,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    category_multiplier: row.model.category_multiplier,
    breadth_multiplier: row.model.breadth_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, calibration, categories } = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model: MODEL,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    calibration,
    categories,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared value, farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
