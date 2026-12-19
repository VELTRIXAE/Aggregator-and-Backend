import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Account, Asset, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder} from '@stellar/stellar-sdk';
import {checkAmounts, ExpiredQuote, withFreshQuote, type Quote} from '../bench/swap-regression-checks.js';

const source = Keypair.random().publicKey();
const transaction = () => new TransactionBuilder(new Account(source, '0'), {
  fee: BASE_FEE, networkPassphrase: Networks.TESTNET,
}).addOperation(Operation.payment({destination: source, asset: Asset.native(), amount: '0.01'}))
  .setTimebounds(0, 100).build();

test('a quote at its expiry boundary never builds or signs', async () => {
  const quote: Quote = {amount: 3n, guard: 2n, expiresAt: 2000, async build() {
    assert.fail('Expired quote prepared an envelope');
  }};
  await assert.rejects(withFreshQuote(quote, async () => assert.fail('Expired quote reached signing'),
    () => 2000), ExpiredQuote);
});

test('a quote that expires during preparation never signs', async () => {
  let now = 1999;
  const quote = {amount: 3n, guard: 2n, expiresAt: 2000, async build() {
    now = 2000;
    return transaction();
  }};
  await assert.rejects(withFreshQuote(quote, async () => assert.fail('Stale envelope reached signing'), () => now), ExpiredQuote);
});

test('fresh quote reaches signing but an elapsed transaction timebound does not', async () => {
  const quote = {amount: 3n, guard: 2n, expiresAt: 120_000, async build() {return transaction();}};
  assert.equal(await withFreshQuote(quote, async tx => tx.source, () => 99_999), source);
  await assert.rejects(withFreshQuote(quote, async () => assert.fail('Expired envelope reached signing'),
    () => 100_000), /Envelope expired/);
});

test('checks the exact amount and bound in both swap modes', () => {
  const quote = {amount: 5n, guard: 8n};
  checkAmounts('exact-input', quote, 5n, 8n);
  checkAmounts('exact-output', quote, 8n, 5n);
  assert.throws(() => checkAmounts('exact-input', quote, 5n, 7n), /below signed minimum/);
  assert.throws(() => checkAmounts('exact-output', quote, 9n, 5n), /above signed maximum/);
  assert.throws(() => checkAmounts('exact-input', quote, 6n, 8n));
  assert.throws(() => checkAmounts('exact-output', quote, 8n, 6n));
});
