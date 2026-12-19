import assert from 'node:assert/strict';
import type {Transaction} from '@stellar/stellar-sdk';

export type Mode = 'exact-input' | 'exact-output';
export type Quote = {amount: bigint; guard: bigint; expiresAt: number; build(): Promise<Transaction>};

export class ExpiredQuote extends Error {}
export async function withFreshQuote<T>(quote: Quote, use: (tx: Transaction) => Promise<T>, now = Date.now) {
  const check = () => {
    if (!Number.isSafeInteger(quote.expiresAt) || now() >= quote.expiresAt) {
      throw new ExpiredQuote('Quote expired before signing');
    }
  };
  check();
  const tx = await quote.build();
  check();
  assert.ok(Number(tx.timeBounds?.maxTime) * 1000 > now(), 'Envelope expired before signing');
  return use(tx);
}

export function checkAmounts(mode: Mode, quote: Pick<Quote, 'amount' | 'guard'>, input: bigint, output: bigint) {
  assert.ok(input > 0n && output > 0n, 'Settlement amounts must be positive');
  if (mode === 'exact-input') {
    assert.equal(input, quote.amount);
    assert.ok(output >= quote.guard, 'Output below signed minimum');
  } else {
    assert.equal(output, quote.amount);
    assert.ok(input <= quote.guard, 'Input above signed maximum');
  }
}
