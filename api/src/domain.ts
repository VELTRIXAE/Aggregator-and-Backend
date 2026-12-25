import { StrKey } from '@stellar/stellar-sdk';
import { z } from 'zod';
import type { AnalyticsReport, AnalyticsWindow } from './analytics.js';
export const MAX_I128 = (1n << 127n) - 1n;
export class ServiceError extends Error {
  constructor(public code: string, message: string, public status = 503) { super(message); }
}
export const contractId = z.string().refine(StrKey.isValidContract, 'Expected a checksummed Soroban contract ID');
export const amount = z.string().regex(/^[1-9][0-9]{0,38}$/).refine(v => BigInt(v) >= 10n && BigInt(v) <= MAX_I128, 'Amount must be between 10 and i128::MAX base units');
export const quoteRequest = z.object({
  tokenIn: contractId, tokenOut: contractId, amount,
  kind: z.enum(['exactIn', 'exactOut']).default('exactIn'),
  slippageBps: z.number().int().min(0).max(5000).default(50),
  maxHops: z.number().int().min(1).max(3).default(3),
}).strict().refine(v => v.tokenIn !== v.tokenOut, 'Tokens must differ');
export const prepareRequest = z.object({quote: quoteRequest, publicKey: z.string().refine(StrKey.isValidEd25519PublicKey, 'Expected a public account')}).strict();
export interface SimulatedSwap { transactionXdr: string; resourceFee: string; totalFee: string; ledger: number; }
export interface PreparedSwap extends SimulatedSwap { network: 'testnet'; aggregator: string; quote: Quote; transactionExpiresAt?: number; requiresWalletSignature: true; submitted: false; }
export type QuoteRequest = z.infer<typeof quoteRequest>;
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const deployment = z.object({factory: contractId, router: contractId, factoryWasmHash: hash, routerWasmHash: hash, pairWasmHash: hash}).strict();
export const manifestSchema = z.object({
  network: z.literal('testnet'), amm: deployment.nullable(),
  veltrixae: z.object({aggregator: contractId, aggregatorWasmHash: hash}).strict().nullable(),
  assets: z.array(z.object({contract: contractId, code: z.string().regex(/^[a-zA-Z0-9]{1,12}$/).optional(), issuer: z.string().refine(StrKey.isValidEd25519PublicKey).optional(), native: z.boolean().optional()}).strict().refine(a => a.native === true ? a.code === undefined && a.issuer === undefined : !!a.code && !!a.issuer, 'Provide either native=true or both code and issuer')).max(500).refine(assets => new Set(assets.map(a => a.contract)).size === assets.length, 'Duplicate asset contracts'),
  /** Issued assets whose classic Stellar DEX market against XLM is reported by analytics. */
  dexMarkets: z.array(z.object({code: z.string().regex(/^[a-zA-Z0-9]{1,12}$/), issuer: z.string().refine(StrKey.isValidEd25519PublicKey)}).strict()).max(5).optional(),
}).strict();
export type Manifest = z.infer<typeof manifestSchema>;
export interface Token { contract: string; symbol: string; name: string; decimals: number; asset?: {code: string; issuer?: string}; verification: 'onchain-metadata-only'; }
export interface Pool { id: string; protocol: 'constant-product'; token0: string; token1: string; reserve0: string; reserve1: string; feeBps: 30; ledger: number; observedAt: number; }
/** archivedContracts lists verified contracts whose ledger entries are archived. Reads still work; swaps wait for restoration. */
export interface Snapshot { pools: Pool[]; ledger: number; observedAt: number; archivedContracts?: string[]; }
export interface Position { pool: string; token0: string; token1: string; shares: string; amount0: string | null; amount1: string | null; }
export interface Route { path: string[]; pools: string[]; protocol: 'constant-product'; amountIn: string; amountOut: string; fees: {token: string; amount: string; feeBps: number}[]; priceImpactBps: number; }
export interface Quote { network: 'testnet'; kind: QuoteRequest['kind']; tokenIn: string; tokenOut: string; amountIn: string; amountOut: string; minimumReceived: string; maximumInput: string; slippageBps: number; routes: Route[]; selectedRoute: Route; ledger: number; observedAt: number; expiresAt: number; executable: false; networkFee: null; }
export type ReadinessBlocker = 'NETWORK_UNVERIFIED' | 'AMM_NOT_CONFIGURED' | 'AMM_UNVERIFIED' | 'NO_POOLS' | 'NO_FUNDED_POOLS' | 'AGGREGATOR_NOT_DEPLOYED';
/** Observed gates only. The API never signs or submits; swap preparation returns unsigned XDR for a wallet to approve. */
export interface VerifiedContract { id: string; wasmSha256: string; }
export interface VerifiedContracts { factory: VerifiedContract; router: VerifiedContract; aggregator?: VerifiedContract; }
export interface Readiness {
  network: 'testnet'; mainnetEnabled: false; custody: 'none'; submitsTransactions: false; checkedAt: number; ledger: number | null;
  networkVerified: boolean; deployment: {status: 'verified' | 'not-configured' | 'failed'; code: string | null};
  liquidity: {status: 'funded' | 'unfunded' | 'empty' | 'unknown'; pools: number | null; fundedPools: number | null; code: string | null};
  aggregator: {status: 'not-deployed' | 'verified' | 'unknown'};
  verifiedContracts?: VerifiedContracts;
  /** Present when verified contracts must be restored before a swap can be prepared. */
  archivedContracts?: string[];
  quotesAvailable: boolean; swapPreparationAvailable: boolean; blockers: ReadinessBlocker[];
}
export interface Chain {
  validateQuote(quote: Quote): Promise<void>; snapshot(): Promise<Snapshot>; tokens(): Promise<Token[]>; status(): Promise<unknown>; readiness(): Promise<Readiness>;
  transaction(hash: string): Promise<unknown>;
  prepareSwap(request: QuoteRequest, publicKey: string): Promise<PreparedSwap>;
  analytics(window: AnalyticsWindow): Promise<AnalyticsReport>;
  positions(publicKey: string): Promise<Position[]>;
}
export function bounded(value: bigint): bigint {
  if (value <= 0n || value > MAX_I128) throw new ServiceError('INSUFFICIENT_LIQUIDITY', 'Amount cannot be represented or rounds to zero', 422);
  return value;
}
