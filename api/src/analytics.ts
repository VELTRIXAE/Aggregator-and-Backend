import { Asset, Networks } from '@stellar/stellar-sdk';
import { z } from 'zod';
import { RpcLimiter } from './limits.js';
import { ServiceError, type Pool, type Snapshot, type Token } from './domain.js';

export const analyticsWindow = z.enum(['24h', '7d', '30d']);
export type AnalyticsWindow = z.infer<typeof analyticsWindow>;
export type AnalyticsMetric = 'volume' | 'trades' | 'price' | 'liquidity';
export interface AnalyticsPoint { timestamp: number; value: number | null; }
export interface AnalyticsSeries {
  metric: AnalyticsMetric; unit: string; definition: string;
  /** True when part of the window lies outside what the source still retains. */
  partial: boolean; gaps: {from: number; to: number}[]; points: AnalyticsPoint[];
}
export interface AnalyticsMarket { id: string; label: string; venue: 'Stellar DEX' | 'VELTRIXAE pool'; source: string; series: AnalyticsSeries[]; }
export interface AnalyticsReport {
  network: 'testnet'; window: AnalyticsWindow; from: number; to: number; bucketMs: number; indexedAt: number; sourceLedger: number;
  markets: AnalyticsMarket[]; unavailable: {id: string; label: string; code: string}[];
}

/** A token transfer into or out of one pool, read from Stellar Asset Contract events. */
export interface PoolTransfer { ledger: number; closedAt: number; txHash: string; direction: 'in' | 'out'; amount: bigint; }
export interface Retention { latestLedger: number; oldestLedger: number; latestClosedAt: number; oldestClosedAt: number; }
export interface EventSource {
  retention(): Promise<Retention>;
  /** Every transfer between a token contract and a pool with startLedger <= ledger < endLedger. */
  transfers(token: string, pool: string, startLedger: number, endLedger: number): Promise<PoolTransfer[]>;
}
export interface TradeBucket { timestamp: number; trades: number; baseVolume: number; counterVolume: number; }
export interface TradeSource {
  /** Trade totals for XLM against one issued asset. Buckets without trades are absent. */
  trades(counter: {code: string; issuer: string}, from: number, buckets: number, resolutionMs: number): Promise<TradeBucket[]>;
}

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** bucketMs is what a chart shows; resolutionMs is a size Horizon can aggregate. */
const windows: Record<AnalyticsWindow, {spanMs: number; bucketMs: number; resolutionMs: number}> = {
  '24h': {spanMs: DAY, bucketMs: HOUR, resolutionMs: HOUR},
  '7d': {spanMs: 7 * DAY, bucketMs: 6 * HOUR, resolutionMs: HOUR},
  '30d': {spanMs: 30 * DAY, bucketMs: DAY, resolutionMs: DAY},
};
// Stellar RPC scans at most this many ledgers for one event request.
export const EVENT_LEDGER_SPAN = 10_000;
const MAX_TRANSFER_GROUPS = 60, GROUP_GAP = 50, RETENTION_MARGIN = 120;

const decimal = z.string().regex(/^\d+(\.\d+)?$/).transform(Number);
const aggregationPage = z.object({_embedded: z.object({records: z.array(z.object({
  timestamp: z.string().regex(/^\d+$/).transform(Number), trade_count: z.string().regex(/^\d+$/).transform(Number),
  base_volume: decimal, counter_volume: decimal,
}))})});

/** Reads classic Stellar DEX trade totals from Horizon. Read-only; no account data is requested. */
export class HorizonTrades implements TradeSource {
  private limiter: RpcLimiter;
  private verified?: Promise<void>;
  constructor(private url: string, private timeoutMs: number, private request: typeof fetch = fetch) { this.limiter = new RpcLimiter(3, 32, timeoutMs); }
  private async json(path: string): Promise<unknown> {
    try {
      const response = await this.limiter.run(() => this.request(new URL(path, this.url), {headers: {accept: 'application/json'}, redirect: 'error', signal: AbortSignal.timeout(this.timeoutMs)}));
      if (!response.ok) throw new Error('Horizon rejected the request');
      return await response.json();
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      throw new ServiceError('HORIZON_UNAVAILABLE', 'Unable to read trade history from Horizon');
    }
  }
  private assertTestnet() {
    this.verified ??= this.json('/').then(root => {
      if ((root as {network_passphrase?: unknown} | null)?.network_passphrase !== Networks.TESTNET) throw new ServiceError('WRONG_NETWORK', 'Horizon is not Stellar Testnet');
    }).catch(error => { this.verified = undefined; throw error; });
    return this.verified;
  }
  async trades(counter: {code: string; issuer: string}, from: number, buckets: number, resolutionMs: number) {
    if (buckets < 1 || buckets > 200) throw new Error('Horizon returns at most 200 trade buckets');
    await this.assertTestnet();
    const query = new URLSearchParams({
      base_asset_type: 'native', counter_asset_type: new Asset(counter.code, counter.issuer).getAssetType(),
      counter_asset_code: counter.code, counter_asset_issuer: counter.issuer, resolution: String(resolutionMs),
      start_time: String(from), end_time: String(from + buckets * resolutionMs), order: 'asc', limit: '200',
    });
    const page = aggregationPage.safeParse(await this.json(`/trade_aggregations?${query}`));
    if (!page.success) throw new ServiceError('INVALID_CHAIN_DATA', 'Horizon returned unexpected trade history');
    return page.data._embedded.records.map(r => ({timestamp: r.timestamp, trades: r.trade_count, baseVolume: r.base_volume, counterVolume: r.counter_volume}));
  }
}

const units = (value: bigint, decimals: number) => Number(value) / 10 ** decimals;
const round = (value: number) => Number(value.toPrecision(12));

export function dexSeries(records: TradeBucket[], starts: number[], bucketMs: number, code: string): AnalyticsSeries[] {
  const totals = starts.map(start => records.filter(r => r.timestamp >= start && r.timestamp < start + bucketMs)
    .reduce((sum, r) => ({trades: sum.trades + r.trades, base: sum.base + r.baseVolume, counter: sum.counter + r.counterVolume}), {trades: 0, base: 0, counter: 0}));
  const series = (metric: AnalyticsMetric, unit: string, definition: string, pick: (t: typeof totals[number]) => number | null): AnalyticsSeries =>
    ({metric, unit, definition, partial: false, gaps: [], points: totals.map((t, i) => ({timestamp: starts[i]!, value: pick(t)}))});
  return [
    series('volume', 'XLM', 'XLM traded in each interval.', t => round(t.base)),
    series('trades', 'trades', 'Number of trades in each interval.', t => t.trades),
    series('price', `${code} per XLM`, 'Volume-weighted average price. Intervals without a trade have no price.', t => t.base > 0 ? round(t.counter / t.base) : null),
  ];
}

export interface PoolHistory { base: PoolTransfer[]; quote: PoolTransfer[]; coveredFrom: number; }

/**
 * Rebuilds pool history from transfers. Reserves are walked back from the current
 * verified reserves, so an interval outside event retention is a gap, not a zero.
 */
export function poolSeries(history: PoolHistory, reserves: {base: bigint; quote: bigint}, starts: number[], bucketMs: number, now: number, decimals: {base: number; quote: number}, symbols: {base: string; quote: string}): AnalyticsSeries[] {
  const net = (list: PoolTransfer[], after: number) => list.filter(t => t.closedAt >= after).reduce((sum, t) => sum + (t.direction === 'in' ? t.amount : -t.amount), 0n);
  // A swap moves the two tokens in opposite directions. Deposits and withdrawals move both the same way.
  const swaps = history.base.flatMap(leg => {
    const other = history.quote.find(q => q.txHash === leg.txHash && q.direction !== leg.direction);
    return other ? [{at: leg.closedAt, base: leg.amount}] : [];
  });
  const covered = (start: number) => start >= history.coveredFrom;
  const firstCovered = starts.find(covered) ?? now;
  const gaps = firstCovered > starts[0]! ? [{from: starts[0]!, to: firstCovered}] : [];
  const series = (metric: AnalyticsMetric, unit: string, definition: string, value: (start: number, end: number) => number | null): AnalyticsSeries =>
    ({metric, unit, definition, partial: gaps.length > 0, gaps, points: starts.map(start => ({timestamp: start, value: covered(start) ? value(start, start + bucketMs) : null}))});
  const within = (start: number, end: number) => swaps.filter(s => s.at >= start && s.at < end);
  const closing = (end: number) => ({base: reserves.base - net(history.base, end), quote: reserves.quote - net(history.quote, end)});
  return [
    series('volume', symbols.base, `${symbols.base} swapped through the pool in each interval.`, (start, end) => round(units(within(start, end).reduce((sum, s) => sum + s.base, 0n), decimals.base))),
    series('trades', 'swaps', 'Number of swaps in each interval. Deposits and withdrawals are not counted.', (start, end) => within(start, end).length),
    series('price', `${symbols.quote} per ${symbols.base}`, 'Pool price from its reserves at the end of each interval.', (_start, end) => {
      const r = closing(end);
      return r.base > 0n && r.quote > 0n ? round(units(r.quote, decimals.quote) / units(r.base, decimals.base)) : null;
    }),
    series('liquidity', symbols.base, `${symbols.base} held by the pool at the end of each interval.`, (_start, end) => {
      const base = closing(end).base;
      return base >= 0n ? round(units(base, decimals.base)) : null;
    }),
  ];
}

async function readPool(events: EventSource, quiet: string, busy: string, pool: string, from: number): Promise<{quiet: PoolTransfer[]; busy: PoolTransfer[]; coveredFrom: number}> {
  const r = await events.retention();
  if (r.latestLedger <= r.oldestLedger || r.latestClosedAt <= r.oldestClosedAt) throw new ServiceError('INVALID_CHAIN_DATA', 'Invalid RPC retention window');
  const perLedger = (r.latestClosedAt - r.oldestClosedAt) / (r.latestLedger - r.oldestLedger);
  const oldest = Math.min(r.latestLedger, r.oldestLedger + RETENTION_MARGIN), end = r.latestLedger + 1;
  // Step back a little further than the average ledger time suggests, so a slow spell cannot hide the first interval.
  const first = Math.max(oldest, Math.floor(r.latestLedger - ((r.latestClosedAt - from) / perLedger) * 1.05) - RETENTION_MARGIN);
  const ranges: [number, number][] = [];
  for (let start = first; start < end; start += EVENT_LEDGER_SPAN) ranges.push([start, Math.min(end, start + EVENT_LEDGER_SPAN)]);
  const quietLegs = (await Promise.all(ranges.map(([a, b]) => events.transfers(quiet, pool, a, b)))).flat();
  // The other token can be as busy as native XLM, so it is read only around ledgers the pool was used in.
  const groups: [number, number][] = [];
  for (const ledger of [...new Set(quietLegs.map(t => t.ledger))].sort((a, b) => a - b)) {
    const last = groups.at(-1);
    if (last && ledger - last[1] <= GROUP_GAP) last[1] = ledger + 1; else groups.push([ledger, ledger + 1]);
  }
  if (groups.length > MAX_TRANSFER_GROUPS) throw new ServiceError('ANALYTICS_LIMIT', 'Pool activity exceeds what can be read without an indexer');
  const busyLegs = (await Promise.all(groups.map(([a, b]) => events.transfers(busy, pool, a, b)))).flat();
  return {quiet: quietLegs, busy: busyLegs, coveredFrom: first === oldest ? r.oldestClosedAt + RETENTION_MARGIN * perLedger : from};
}

export interface AnalyticsSources {
  events: EventSource; trades: TradeSource; dexMarkets: {code: string; issuer: string}[]; native: string;
  snapshot(): Promise<Snapshot>; tokens(): Promise<Token[]>; latestLedger(): Promise<number>;
}

export async function buildAnalytics(window: AnalyticsWindow, sources: AnalyticsSources, now = Date.now()): Promise<AnalyticsReport> {
  const {spanMs, bucketMs, resolutionMs} = windows[window];
  const from = Math.floor((now - spanMs) / bucketMs) * bucketMs;
  const starts = Array.from({length: Math.floor((now - from) / bucketMs) + 1}, (_, i) => from + i * bucketMs);
  const markets: AnalyticsMarket[] = [], unavailable: AnalyticsReport['unavailable'] = [];
  const failed = (id: string, label: string, error: unknown) => unavailable.push({id, label, code: error instanceof ServiceError ? error.code : 'RPC_UNAVAILABLE'});

  const poolWork = (async () => {
    let snapshot: Snapshot, tokens: Map<string, Token>;
    try { [snapshot, tokens] = await Promise.all([sources.snapshot(), sources.tokens().then(list => new Map(list.map(t => [t.contract, t])))]); }
    catch (error) { failed('pool', 'VELTRIXAE pools', error); return []; }
    return Promise.all(snapshot.pools.map(async (pool: Pool) => {
      const nativeFirst = pool.token0 === sources.native || pool.token1 !== sources.native;
      const [base, quote] = nativeFirst ? [pool.token0, pool.token1] : [pool.token1, pool.token0];
      const symbols = {base: tokens.get(base)?.symbol ?? 'Token A', quote: tokens.get(quote)?.symbol ?? 'Token B'};
      // The native asset contract names itself "native".
      if (base === sources.native) symbols.base = 'XLM';
      const id = `pool:${pool.id}`, label = `${symbols.base} / ${symbols.quote}`;
      try {
        const read = await readPool(sources.events, quote, base, pool.id, from);
        const reserves = nativeFirst ? {base: BigInt(pool.reserve0), quote: BigInt(pool.reserve1)} : {base: BigInt(pool.reserve1), quote: BigInt(pool.reserve0)};
        const series = poolSeries({base: read.busy, quote: read.quiet, coveredFrom: read.coveredFrom}, reserves, starts, bucketMs, now, {base: tokens.get(base)?.decimals ?? 7, quote: tokens.get(quote)?.decimals ?? 7}, symbols);
        return {id, label, venue: 'VELTRIXAE pool', source: 'Token transfers in Stellar RPC events and current pool reserves', series} satisfies AnalyticsMarket;
      } catch (error) { failed(id, label, error); return undefined; }
    }));
  })();
  const dexWork = Promise.all(sources.dexMarkets.map(async market => {
    const id = `dex:XLM-${market.code}:${market.issuer}`, label = `XLM / ${market.code}`;
    try {
      const records = await sources.trades.trades(market, from, (starts.length * bucketMs) / resolutionMs, resolutionMs);
      return {id, label, venue: 'Stellar DEX', source: 'Horizon trade aggregations', series: dexSeries(records, starts, bucketMs, market.code)} satisfies AnalyticsMarket;
    } catch (error) { failed(id, label, error); return undefined; }
  }));
  const [pools, dex, sourceLedger] = await Promise.all([poolWork, dexWork, sources.latestLedger()]);
  for (const market of [...pools, ...dex]) if (market) markets.push(market);
  if (markets.length === 0 && unavailable.length > 0) throw new ServiceError(unavailable[0]!.code, 'No market history could be read; retry shortly');
  return {network: 'testnet', window, from, to: now, bucketMs, indexedAt: now, sourceLedger, markets, unavailable};
}
