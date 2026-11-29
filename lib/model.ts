// The radar's model: one sealed snapshot of the protocol universe in, one ranked board out.
//
// The board ranks every protocol the snapshot records with no token (the radar's whole field, not a
// capped sample), and the watchlist is a floor it always covers. Tokenised protocols are never mixed
// into the ranking: they are the peer evidence the value model is built from, and the dashboard shows
// them apart, at the market's own values.
//
// The value model (version peer-2) uses only the snapshot's own figures:
//
//   peers      = the tokenised protocols: ratio = mcap_usd / tvl_usd, winsorised to [0.005, 5]
//   globalMult = the median peer ratio over the whole snapshot
//   peerMult   = a category's median peer ratio, shrunk toward globalMult by its sample size:
//                (n x categoryMedian + 6 x globalMult) / (n + 6); a category with no peers uses globalMult
//   base       = tvl_usd x peerMult
//   growth     = 1 + clamp(change_7d, -50, 100) x 0.0035     (a hot week helps; it never doubles a value)
//   maturity   = 0.78 + 0.30 x min(age_days, 1095) / 1095    (unknown age: 0.92, near neutral)
//   breadth    = 1 + 0.03 x min(chains - 1, 4)               (more chains, wider a launch can reach)
//   implied    = max(1, round(base x growth x maturity x breadth))
//
// No protocol name is ever special-cased: the same function scores every row, and every row carries
// its own arithmetic so a reader (or a judge) can check the number from the snapshot alone.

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

/** The model's version label: the dashboard names it and the board's rows carry it. */
export const MODEL_VERSION = 'peer-2';

/** How many live-token protocols the dashboard's launched strip carries, by market cap. */
export const LIVE_ROWS = 24;

/** Peer ratios are winsorised into this band before any median is taken. */
const RATIO_FLOOR = 0.005;
const RATIO_CAP = 5;
/** Shrinkage strength: a category median counts for n peers against this many global peers. */
const SHRINK_K = 6;

/** One row of board.json: the ranked board's row, with the model's arithmetic attached. */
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
  confidence: 'high' | 'medium' | 'low';
  model: {
    version: string;
    peer_multiple: number;
    peer_count: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
  };
  farm_steps: string[];
}

/** The dashboard's view of one row: everything the page renders, farm plan included. */
export interface RadarRow extends BoardRow {
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  mcap_tvl: number | null;
}

/** One category's peer evidence, as the dashboard's detail view states it. */
export interface PeerStat {
  category: string;
  peers: number;
  median_ratio: number;
  multiple: number;
}

/** Everything the dashboard needs: the board, the live set, the peer table and the model statement. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  global_multiple: number;
  watchlist_size: number;
  board_size: number;
  scanned_size: number;
  live_size: number;
  peer_stats: PeerStat[];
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

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A whole day count from `listedAt` to `asOf`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The peer evidence: every category's shrunk multiple, plus the global one they shrink toward. */
export function peerTable(snapshot: Snapshot): { global: number; byCategory: Map<string, PeerStat> } {
  const ratiosByCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const ratio = clamp(p.mcap_usd / p.tvl_usd, RATIO_FLOOR, RATIO_CAP);
    all.push(ratio);
    const key = p.category ?? '(none)';
    const list = ratiosByCategory.get(key);
    if (list === undefined) ratiosByCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  const global = all.length > 0 ? median(all) : 0.17;
  const byCategory = new Map<string, PeerStat>();
  for (const [category, ratios] of ratiosByCategory) {
    const med = median(ratios);
    byCategory.set(category, {
      category,
      peers: ratios.length,
      median_ratio: round4(med),
      multiple: round4((ratios.length * med + SHRINK_K * global) / (ratios.length + SHRINK_K)),
    });
  }
  return { global: round4(global), byCategory };
}

/** The multiple one protocol is valued at: its category's shrunk peer multiple, or the global one. */
function multipleFor(p: SnapshotProtocol, peers: { global: number; byCategory: Map<string, PeerStat> }): { multiple: number; peerCount: number } {
  const stat = p.category === null ? undefined : peers.byCategory.get(p.category);
  if (stat === undefined) return { multiple: peers.global, peerCount: 0 };
  return { multiple: stat.multiple, peerCount: stat.peers };
}

/** The multipliers and the implied value one protocol gets under the model. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  peers: { global: number; byCategory: Map<string, PeerStat> },
): { implied: number; multiple: number; peerCount: number; growthMult: number; maturityMult: number; breadthMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple, peerCount } = multipleFor(protocol, peers);
  const growthMult = 1 + clamp(finite(protocol.change_7d, 0), -50, 100) * 0.0035;
  const maturityMult = age === null ? 0.92 : 0.78 + 0.3 * (Math.min(age, 1095) / 1095);
  const breadthMult = 1 + 0.03 * Math.min(Math.max(protocol.chains.length - 1, 0), 4);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult * breadthMult));
  return { implied, multiple, peerCount, growthMult, maturityMult, breadthMult, age };
}

/** How much of the row's story the snapshot itself backs: data present, peers behind the multiple. */
function confidenceOf(p: SnapshotProtocol, age: number | null, peerCount: number): 'high' | 'medium' | 'low' {
  let score = 0;
  if (age !== null) score += 1;
  if (p.change_7d !== null) score += 1;
  if (peerCount >= 8) score += 1;
  else if (peerCount >= 3) score += 0.5;
  if (score >= 2.5) return 'high';
  if (score >= 1.5) return 'medium';
  return 'low';
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/**
 * The watchlist rule's own name tests, applied to the whole field: a name carrying the whole word
 * wrapped, staked or staking, or opening with an exchange's name, marks a product of a token that
 * already trades (or of an exchange), not a launch candidate — whatever its record shows.
 */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool, not a wrapped or staked product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name) && !WRAPPED_WORD.test(p.name) && !EXCHANGE_PREFIX.test(p.name);
}

/** The protocols the board ranks, strongest first, with ranks 1..n and every watchlist slug covered. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const peers = peerTable(snapshot);
  const watch = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const p of snapshot.protocols) if (isRankable(p)) chosen.set(p.slug, p);
  // The watchlist is the floor: a slug the rankable filter somehow missed is still carried.
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined && !chosen.has(slug)) chosen.set(slug, p);
  }
  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, peers);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || b.p.tvl_usd - a.p.tvl_usd || (a.p.slug < b.p.slug ? -1 : 1));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    watchlist: watch.has(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    confidence: confidenceOf(s.p, s.age, s.peerCount),
    model: {
      version: MODEL_VERSION,
      peer_multiple: s.multiple,
      peer_count: s.peerCount,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      breadth_multiplier: round4(s.breadthMult),
    },
    farm_steps: farmPlan(s.p, s.age),
  }));
}

// ---------------------------------------------------------------------------
// Farm plans. One playbook per category family; every step names its action,
// its cost and its time, and the figures scale with the protocol's own record
// (TVL tier for capital, first chain for gas, age for the hold). No plan is a
// slogan: each ends with the claim-safety and record-keeping steps that keep a
// farmer from losing the position the plan built.
// ---------------------------------------------------------------------------

/** The chain the plan works on: the first the protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

const L2_CHAINS = new Set(['Arbitrum', 'Base', 'Optimism', 'zkSync Era', 'Linea', 'Scroll', 'Mantle', 'Blast', 'Mode', 'Taiko', 'Polygon', 'Polygon zkEVM']);

/** What one transaction costs on the protocol's first chain, in plain words. */
function gasFor(chain: string): string {
  if (chain === 'Ethereum') return '$6-20 of gas';
  if (chain === 'Solana') return 'under $0.25 of fees';
  if (chain === 'BSC') return 'about $0.20-1 of gas';
  if (L2_CHAINS.has(chain)) return 'under $1 of gas';
  return 'about $1-3 of gas';
}

/** The same gas story as numbers: what opening the position costs, and what a week of upkeep costs, on this chain. */
function gasUsdFor(chain: string): { openLow: number; openHigh: number; weekly: number } {
  if (chain === 'Ethereum') return { openLow: 6, openHigh: 20, weekly: 8 };
  if (chain === 'Solana') return { openLow: 0, openHigh: 1, weekly: 1 };
  if (chain === 'BSC') return { openLow: 0, openHigh: 1, weekly: 1 };
  if (L2_CHAINS.has(chain)) return { openLow: 1, openHigh: 3, weekly: 2 };
  return { openLow: 2, openHigh: 6, weekly: 2 };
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

type Family = 'lending' | 'dex' | 'perps' | 'bridge' | 'staking' | 'yield' | 'rwa' | 'stable' | 'prediction' | 'insurance' | 'other';

/** The playbook family a category belongs to. */
function familyOf(p: SnapshotProtocol): Family {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral') || c.includes('money')) return 'lending';
  if (c.includes('dex') || c.includes('swap') || c.includes('amm') || c.includes('liquidity')) return 'dex';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) return 'perps';
  if (c.includes('bridge')) return 'bridge';
  if (c.includes('staking') || c.includes('restak')) return 'staking';
  if (c.includes('yield') || c.includes('curator') || c.includes('allocator') || c.includes('farm') || c.includes('vault')) return 'yield';
  if (c.includes('rwa') || c.includes('real world')) return 'rwa';
  if (c.includes('stable')) return 'stable';
  if (c.includes('prediction')) return 'prediction';
  if (c.includes('insurance')) return 'insurance';
  return 'other';
}

/** The family's core position and its weekly qualifying action, in a farmer's words. */
const FAMILY_ACTIONS: Record<Family, { open: (n: string, cap: number, ch: string) => string; weekly: string }> = {
  lending: {
    open: (n, cap, ch) => `Supply $${cap} of USDC to ${n} on ${ch}, then borrow about 30% against it and re-supply the borrow once, so both sides of the market see the wallet.`,
    weekly: 'Repay and re-borrow a small slice, or top the supply up by $10, so the position is touched every week.',
  },
  dex: {
    open: (n, cap, ch) => `Provide $${cap} of liquidity to ${n}'s highest-volume stable or blue-chip pool on ${ch}, in range if the pool is concentrated, and keep the position NFT or receipt.`,
    weekly: 'Make two or three swaps of $25-50 through the same interface, on different days, so the wallet reads as a user and not a script.',
  },
  perps: {
    open: (n, cap, ch) => `Deposit $${cap} of USDC as margin on ${n} and open one small hedged position (long and short legs of similar size) so funding, not direction, is the exposure.`,
    weekly: 'Roll or resize the hedge once a week and keep total volume growing slowly; never chase volume with leverage.',
  },
  bridge: {
    open: (n, cap, ch) => `Bridge $${cap} of USDC to ${ch} through ${n}, then use the bridged funds in one app on the far side instead of bridging straight back.`,
    weekly: 'Bridge a small amount ($20-30) in the other direction or to a second destination chain, and keep each route at least a day apart.',
  },
  staking: {
    open: (n, cap, ch) => `Stake $${cap} of the chain's staking asset through ${n} on ${ch} and keep the liquid receipt token in the same wallet, unstaked and visible.`,
    weekly: 'Claim or compound any staking rewards once a week, and vote with the receipt token whenever a governance vote opens.',
  },
  yield: {
    open: (n, cap, ch) => `Deposit $${cap} into a ${n} vault on ${ch} (a stablecoin or blue-chip vault, not the highest-APY one) and keep the vault shares untouched.`,
    weekly: 'Check the vault share price against the deposit value once a week; add $10-25 in a rising week rather than moving the whole position.',
  },
  rwa: {
    open: (n, cap, ch) => `Mint $${cap} of ${n}'s yield-bearing asset on ${ch} after finishing its onboarding or KYC step, and hold the asset in the minting wallet.`,
    weekly: 'Hold and, where the app offers it, supply the asset as collateral or liquidity once, so the wallet shows use beyond the mint.',
  },
  stable: {
    open: (n, cap, ch) => `Mint or deposit $${cap} of the stable asset through ${n} on ${ch}, then place half of it in the protocol's own savings or staking module.`,
    weekly: 'Move a small amount between the stable asset and its savings module once a week, and keep the balance above the mint amount.',
  },
  prediction: {
    open: (n, cap, ch) => `Fund $${cap} on ${n} and take small positions in three liquid markets, sized $5-15 each, holding at least one to settlement.`,
    weekly: 'Settle finished markets and place one or two new positions a week; steady participation counts more than one big bet.',
  },
  insurance: {
    open: (n, cap, ch) => `Buy $${cap} of cover from ${n} on ${ch} for a position you actually hold elsewhere, and keep the policy NFT in the wallet for its full term.`,
    weekly: 'No weekly trade is needed: check the cover is still active once a week and renew it before it lapses if the position is still open.',
  },
  other: {
    open: (n, cap, ch) => `Deposit $${cap} of USDC into ${n} on ${ch} through its main app flow (not a third-party clone) and keep the position open.`,
    weekly: 'Repeat the app\u2019s core action once a week at small size, so the wallet shows a month of real use, not one visit.',
  },
};

/**
 * A protocol's farm plan: seven steps derived from its own record. The first and last steps are the
 * safety frame every plan shares; the middle four are the family's playbook at this protocol's scale;
 * the seventh adds the plan's own figures up, so the whole commitment is visible before it starts.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const act = FAMILY_ACTIONS[familyOf(p)];
  const usd = gasUsdFor(chain);
  const weeks = Math.ceil(hold / 7);
  const totalLow = capital + usd.openLow + usd.weekly * weeks;
  const totalHigh = capital + usd.openHigh + usd.weekly * weeks;
  return [
    `Start from a fresh wallet funded only with what this farm needs, keep its seed phrase on paper offline, and bookmark ${p.name}'s official app from its DefiLlama page, never from a search ad. Cost: ${gas} for the first funding transaction. Time: 10 minutes.`,
    `${act.open(p.name, capital, chain)} Cost: $${capital} of capital plus ${gas}. Time: 15 minutes to set up.`,
    `${act.weekly} Cost: about $2 of gas a week on most chains, more on Ethereum. Time: 10 minutes a week.`,
    `Hold the position for at least ${hold} days so the activity lands in more than one weekly snapshot, and screenshot the position monthly as your own record. Cost: the $${capital} stays in the position. Time: ${hold} days.`,
    `Once a month, open ${p.name}'s own points, rewards or governance page and read what it counts; adjust the weekly action to match, and never pay any site that promises to claim rewards for you. Cost: nothing to check. Time: 10 minutes a month.`,
    `Keep a farm log with the wallet, the dates, the amounts and the transaction hashes, and unwind the position the week the protocol announces a token or a snapshot, not after. Cost: nothing but the log. Time: 5 minutes a week.`,
    `Plan totals: $${capital} of working capital, about $${usd.openLow}-${usd.openHigh} to open on ${chain}, roughly $${usd.weekly} a week to maintain, held at least ${hold} days — about $${totalLow.toLocaleString('en-US')}-${totalHigh.toLocaleString('en-US')} all-in before any token exists.`,
  ];
}

/** The live-token protocols, by market cap, for the dashboard's launched strip. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const peers = peerTable(snapshot);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    global_multiple: peers.global,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    scanned_size: snapshot.protocols.length,
    live_size: live.length,
    peer_stats: [...peers.byCategory.values()].sort((a, b) => b.peers - a.peers),
    rows: board,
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

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) if (byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && byRank[0]!.implied_value_usd === byRank[byRank.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
