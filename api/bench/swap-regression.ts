import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {AquariusClient, Asset as AquaAsset, XLM} from '@aquariusdefi/sdk';
import {Address, Asset, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder, rpc,
  scValToNative, type Transaction} from '@stellar/stellar-sdk';
import {z} from 'zod';
import {checkAmounts, ExpiredQuote, withFreshQuote, type Mode, type Quote} from './swap-regression-checks.js';
import {buildApp} from '../src/app.js';
import {StellarChain, StellarTransport} from '../src/chain.js';
import {manifestSchema} from '../src/domain.js';
import {verifyPreparedSwap} from '../../packages/frontend-client/src/verify.js';
import type {PreparedSwap, Readiness} from '../../packages/frontend-client/src/index.js';

const rpcUrl = 'https://soroban-testnet.stellar.org';
const horizonUrl = 'https://horizon-testnet.stellar.org';
const feeCap = 10_000_000n;
const inputCap = 10_000_000n;
const quoteTtlMs = 45_000;
const modes = ['exact-input', 'exact-output'] as const;
type Venue = {
  name: string;
  asset: Asset;
  contract?: string;
  methods: Record<Mode, string>;
  quote(mode: Mode): Promise<Quote>;
};
const venueNames = ['VELTRIXAE', 'Stellar DEX', 'Aquarius'] as const;
const rpcServer = new rpc.Server(rpcUrl, {timeout: 10_000});
const native = Asset.native();
const nativeContract = native.contractId(Networks.TESTNET);
const usdc = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');

function units(value: string) {
  assert.match(value, /^\d+(?:\.\d{1,7})?$/);
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(7, '0'));
}
function decimal(value: bigint) {
  return `${value / 10_000_000n}.${(value % 10_000_000n).toString().padStart(7, '0')}`;
}
function unsigned(xdr: string) {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  assert.ok(!('innerTransaction' in tx), 'Expected a regular Testnet transaction');
  return tx;
}
async function json(path: string, waitForIndex = false): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(new URL(path, horizonUrl), {signal: AbortSignal.timeout(10_000)});
    if (response.status === 404 && waitForIndex && attempt < 15) {
      await delay(1000);
      continue;
    }
    assert.ok(response.ok, `Testnet Horizon HTTP ${response.status} for ${path}`);
    return response.json();
  }
}
async function submit(tx: Transaction, wallet: Keypair) {
  assert.equal(tx.source, wallet.publicKey());
  assert.equal(tx.signatures.length, 0);
  assert.ok(BigInt(tx.fee) > 0n && BigInt(tx.fee) <= feeCap, 'Fee exceeds Testnet cap');
  tx.sign(wallet);
  const hash = Buffer.from(tx.hash()).toString('hex');
  const start = performance.now();
  try {
    const sent = await rpcServer.sendTransaction(tx);
    assert.equal(sent.hash, hash);
    assert.ok(sent.status === 'PENDING' || sent.status === 'DUPLICATE', `RPC submission status: ${sent.status}`);
    for (let attempt = 0; attempt < 30; attempt++) {
      const result = await rpcServer.getTransaction(hash);
      assert.notEqual(result.status, 'FAILED', 'Transaction failed on-chain');
      if (result.status === 'SUCCESS') {
        assert.equal(result.envelopeXdr.toXDR('base64'), tx.toXDR());
        return {hash, result, confirmationMs: Math.round(performance.now() - start)};
      }
      await delay(2000);
    }
    throw new Error('Confirmation polling timed out');
  } catch (error) {
    throw new Error(`Check Testnet transaction ${hash} before retrying: ${String(error)}`);
  }
}
async function fund(wallet: Keypair, asset: Asset) {
  const publicKey = wallet.publicKey();
  const funding = await fetch(`https://friendbot.stellar.org/?addr=${publicKey}`, {
    signal: AbortSignal.timeout(30_000),
  });
  assert.ok(funding.ok, `Friendbot returned HTTP ${funding.status}`);
  await funding.arrayBuffer();
  const tx = new TransactionBuilder(await rpcServer.getAccount(publicKey), {
    fee: BASE_FEE, networkPassphrase: Networks.TESTNET,
  }).addOperation(Operation.changeTrust({asset})).setTimeout(90).build();
  return (await submit(tx, wallet)).hash;
}

const effectSchema = z.object({
  account: z.string().optional(), type: z.string(), asset_type: z.string().optional(),
  asset_code: z.string().optional(), asset_issuer: z.string().optional(), amount: z.string().optional(),
});
const records = <T extends z.ZodType>(record: T) =>
  z.object({_embedded: z.object({records: z.array(record)})});
const receipt = z.object({hash: z.string(), ledger: z.number(), fee_charged: z.string(),
  successful: z.literal(true), envelope_xdr: z.string(), created_at: z.iso.datetime()});

function checkEnvelope(venue: Venue, mode: Mode, quote: Quote, tx: Transaction) {
  assert.equal(tx.operations.length, 1);
  const op = tx.operations[0];
  assert.ok(op && (!op.source || op.source === tx.source));
  const method = venue.methods[mode];
  if (op.type === 'invokeHostFunction' && op.func.type === 'hostFunctionTypeInvokeContract') {
    const call = op.func.invokeContract;
    assert.ok(venue.contract);
    assert.equal(Address.fromScAddress(call.contractAddress).toString(), venue.contract);
    assert.equal(call.functionName.toString(), method);
    if (venue.name === 'Aquarius') {
      const [user, , tokenIn, amount, guard] = call.args.map(value => scValToNative(value));
      assert.equal(user, tx.source);
      assert.equal(tokenIn, nativeContract);
      assert.equal(amount, quote.amount);
      assert.equal(guard, quote.guard);
    }
    return;
  }
  assert.ok(!venue.contract && (op.type === 'pathPaymentStrictSend' || op.type === 'pathPaymentStrictReceive'));
  assert.equal(op.type, method);
  assert.ok(op.sendAsset.equals(native) && op.destAsset.equals(venue.asset));
  assert.equal(op.destination, tx.source);
  const [amount, guard] = op.type === 'pathPaymentStrictSend'
    ? [op.sendAmount, op.destMin] : [op.destAmount, op.sendMax];
  assert.equal(units(amount), quote.amount);
  assert.equal(units(guard), quote.guard);
}

async function verifiedSettlement(hash: string, tx: Transaction, venue: Venue, mode: Mode, quote: Quote) {
  const path = `/transactions/${hash}`;
  const record = receipt.parse(await json(path, true));
  assert.equal(record.hash, hash);
  assert.equal(record.envelope_xdr, tx.toXDR());
  const { _embedded: {records: effects} } = records(effectSchema).parse(await json(`${path}/effects?limit=200`, true));
  assert.ok(effects.length < 200, 'Settlement effects may be truncated');
  function net(asset: Asset) {
    return effects.reduce((total, effect) => {
      const matches = asset.isNative() ? effect.asset_type === 'native'
        : effect.asset_code === asset.getCode() && effect.asset_issuer === asset.getIssuer();
      if (effect.account !== tx.source || !matches || !effect.amount) return total;
      if (effect.type === 'account_credited') return total + units(effect.amount);
      if (effect.type === 'account_debited') return total - units(effect.amount);
      return total;
    }, 0n);
  }
  const input = -net(native);
  const output = net(venue.asset);
  checkAmounts(mode, quote, input, output);
  return {record, input, output};
}

function classic(wallet: Keypair): Venue {
  const assetKey = `${usdc.getCode()}:${usdc.getIssuer()}`;
  const pathAsset = z.object({asset_type: z.string(), asset_code: z.string().optional(), asset_issuer: z.string().optional()});
  const pathSchema = z.object({source_asset_type: z.literal('native'), destination_asset_code: z.literal(usdc.getCode()),
    destination_asset_issuer: z.literal(usdc.getIssuer()), source_amount: z.string(), destination_amount: z.string(),
    path: z.array(pathAsset).max(5)});
  return {
    name: 'Stellar DEX', asset: usdc, methods: {'exact-input': 'pathPaymentStrictSend', 'exact-output': 'pathPaymentStrictReceive'},
    async quote(mode) {
      const exactIn = mode === 'exact-input';
      const amount = exactIn ? 1_000_000n : 100_000n;
      const params = new URLSearchParams(exactIn
        ? {source_asset_type: 'native', source_amount: decimal(amount), destination_assets: assetKey}
        : {source_assets: 'native', destination_asset_type: 'credit_alphanum4', destination_asset_code: usdc.getCode(),
          destination_asset_issuer: usdc.getIssuer()!, destination_amount: decimal(amount)});
      const expiresAt = Math.floor((Date.now() + quoteTtlMs) / 1000) * 1000;
      const response = records(pathSchema).parse(await json(`/paths/${exactIn ? 'strict-send' : 'strict-receive'}?${params}`));
      const route = response._embedded.records[0];
      assert.ok(route, 'No Stellar DEX path for XLM/USDC');
      const input = units(route.source_amount);
      const output = units(route.destination_amount);
      assert.equal(exactIn ? input : output, amount);
      const guard = exactIn ? output * 99n / 100n : (input * 101n + 99n) / 100n;
      const path = route.path.map(asset => asset.asset_type === 'native' ? native : new Asset(asset.asset_code!, asset.asset_issuer));
      const fields = {sendAsset: native, destAsset: usdc, destination: wallet.publicKey(), path};
      return {amount, guard, expiresAt, async build() {
        const tx = new TransactionBuilder(await rpcServer.getAccount(wallet.publicKey()), {
          fee: BASE_FEE, networkPassphrase: Networks.TESTNET,
        });
        return tx.addOperation(exactIn
          ? Operation.pathPaymentStrictSend({...fields, sendAmount: decimal(amount), destMin: decimal(guard)})
          : Operation.pathPaymentStrictReceive({...fields, sendMax: decimal(guard), destAmount: decimal(amount)}))
          .setTimebounds(0, expiresAt / 1000).build();
      }};
    },
  };
}

function aquarius(wallet: Keypair): Venue {
  const client = new AquariusClient({network: 'testnet', signer: wallet, timeoutSeconds: 45, rpcUrl, horizonUrl});
  assert.equal(client.network.passphrase, Networks.TESTNET);
  const reward = client.network.rewardToken;
  assert.ok(reward, 'Missing Testnet AQUA asset');
  const to = AquaAsset.classic(reward.code, reward.issuer);
  return {
    name: 'Aquarius', asset: new Asset(reward.code, reward.issuer), contract: client.network.router,
    methods: {'exact-input': 'swap_chained', 'exact-output': 'swap_chained_strict_receive'},
    async quote(mode) {
      const exactIn = mode === 'exact-input';
      const amount = 1_000_000n;
      const expiresAt = Date.now() + quoteTtlMs;
      const result = await client.quote({from: XLM, to, slippage: 0.01,
        ...(exactIn ? {amountIn: amount} : {amountOut: amount})});
      assert.equal(result.isExactInput, exactIn);
      assert.equal(exactIn ? result.amountIn : result.amountOut, amount);
      return {amount, guard: result.guard, expiresAt, build: async () => unsigned(await result.buildTransaction())};
    },
  };
}

async function veltrixae(wallet: Keypair) {
  const manifest = manifestSchema.parse(JSON.parse(await readFile(new URL('../../config/testnet-live.json', import.meta.url), 'utf8')));
  const {amm, veltrixae: forwarder} = manifest;
  const vtx = manifest.assets.find(asset => asset.code === 'VTXTEST');
  assert.ok(amm && forwarder && vtx?.code && vtx.issuer);
  const asset = new Asset(vtx.code, vtx.issuer);
  assert.equal(asset.contractId(Networks.TESTNET), vtx.contract);
  const chain = new StellarChain(manifest, new StellarTransport(rpcUrl, 10_000), {maxPools: 1000, pageSize: 5, timeoutMs: 15_000});
  const app = await buildApp(chain);
  const venue: Venue = {
    name: 'VELTRIXAE', asset, contract: forwarder.aggregator,
    methods: {'exact-input': 'swap_exact_tokens_for_tokens', 'exact-output': 'swap_tokens_for_exact_tokens'},
    async quote(mode) {
      const kind: 'exactIn' | 'exactOut' = mode === 'exact-input' ? 'exactIn' : 'exactOut';
      const amount = kind === 'exactIn' ? 500_000n : 10_000_000n;
      const request = {kind, amount: String(amount), tokenIn: nativeContract, tokenOut: vtx.contract, slippageBps: 50, maxHops: 1};
      const response = await app.inject({method: 'POST', url: '/api/v1/swaps/prepare', payload: {quote: request, publicKey: wallet.publicKey()}});
      assert.equal(response.statusCode, 200, response.body);
      const prepared = response.json<PreparedSwap>();
      const guard = kind === 'exactIn' ? prepared.quote.minimumReceived : prepared.quote.maximumInput;
      assert.ok(prepared.transactionExpiresAt && prepared.network === 'testnet');
      verifyPreparedSwap(prepared.transactionXdr, {
        ...request, publicKey: wallet.publicKey(), aggregator: forwarder.aggregator, limit: guard,
        latestDeadline: Math.floor(prepared.transactionExpiresAt / 1000), maxFeeStroops: String(feeCap),
      });
      return {amount, guard: BigInt(guard), expiresAt: prepared.quote.expiresAt,
        build: async () => unsigned(prepared.transactionXdr)};
    },
  };
  return {
    venue, close: () => app.close(), async ready() {
      const response = await app.inject('/api/v1/readiness');
      assert.equal(response.statusCode, 200, response.body);
      const status = response.json<Readiness>();
      assert.equal(status.network, 'testnet');
      assert.equal(status.swapPreparationAvailable, true, status.blockers.join(', '));
      assert.deepEqual(status.verifiedContracts?.router, {id: amm.router, wasmSha256: amm.routerWasmHash});
      assert.deepEqual(status.verifiedContracts?.aggregator, {id: forwarder.aggregator, wasmSha256: forwarder.aggregatorWasmHash});
    },
  };
}

async function runVenue(name: typeof venueNames[number]) {
  const wallet = Keypair.random();
  const local = name === 'VELTRIXAE' ? await veltrixae(wallet) : undefined;
  const venue = local?.venue ?? (name === 'Stellar DEX' ? classic(wallet) : aquarius(wallet));
  const cases: Array<{scenario: Mode | 'expired-quote'; status: 'confirmed' | 'blocked' | 'failed'} & Record<string, unknown>> = [];
  let trustline: string | undefined;
  try {
    await local?.ready();
    trustline = await fund(wallet, venue.asset);
    for (const mode of modes) {
      let confirmedHash: string | undefined;
      try {
        const quote = await venue.quote(mode);
        const maxInput = mode === 'exact-input' ? quote.amount : quote.guard;
        assert.ok(quote.amount > 0n && quote.guard > 0n && maxInput <= inputCap, 'Quote exceeds the Testnet input cap');
        if (mode === 'exact-input') {
          let prepareCalls = 0;
          let signAndSubmitCalls = 0;
          await assert.rejects(withFreshQuote({...quote, async build() {
            prepareCalls++;
            return quote.build();
          }}, async () => {signAndSubmitCalls++;}, () => quote.expiresAt), ExpiredQuote);
          assert.equal(prepareCalls, 0);
          assert.equal(signAndSubmitCalls, 0);
          cases.push({scenario: 'expired-quote', status: 'blocked', quoteExpiresAt: new Date(quote.expiresAt).toISOString(),
            check: 'clock at exact expiry boundary', prepareCalls, signAndSubmitCalls});
        }
        const tx = await withFreshQuote(quote, async transaction => {
          checkEnvelope(venue, mode, quote, transaction);
          const confirmation = await submit(transaction, wallet);
          return {transaction, ...confirmation};
        });
        confirmedHash = tx.hash;
        const {record, input, output} = await verifiedSettlement(tx.hash, tx.transaction, venue, mode, quote);
        assert.equal(record.ledger, tx.result.ledger);
        assert.equal(record.fee_charged, String(tx.result.resultXdr.feeCharged));
        assert.ok(BigInt(record.fee_charged) <= BigInt(tx.transaction.fee));
        cases.push({scenario: mode, status: 'confirmed', method: venue.methods[mode], hash: tx.hash,
          ledger: record.ledger, confirmedAt: record.created_at, confirmationMs: tx.confirmationMs,
          chargedFeeStroops: record.fee_charged, envelopeFeeStroops: tx.transaction.fee,
          inputBaseUnits: String(input), outputBaseUnits: String(output), requestedBaseUnits: String(quote.amount),
          [mode === 'exact-input' ? 'minimumOutBaseUnits' : 'maximumInBaseUnits']: String(quote.guard),
          explorer: `https://stellar.expert/explorer/testnet/tx/${tx.hash}`});
      } catch (error) {
        cases.push({scenario: mode, status: 'failed', confirmedHash, error: String(error)});
      }
    }
    return {venue: name, account: wallet.publicKey(), trustline, outputAsset: venue.asset.toString(), contract: venue.contract, cases};
  } catch (error) {
    return {venue: name, account: wallet.publicKey(), trustline, cases, error: String(error)};
  } finally {
    await local?.close();
  }
}

const args = process.argv.slice(2);
if (args.length === 0) {
  console.log(JSON.stringify({network: 'testnet', mode: 'plan', venues: venueNames, cases: [...modes, 'expired-quote']}, null, 2));
} else if (args.length === 1 && args[0] === '--execute-testnet') {
  assert.equal((await rpcServer.getNetwork()).passphrase, Networks.TESTNET);
  assert.equal(z.object({network_passphrase: z.string()}).parse(await json('/')).network_passphrase, Networks.TESTNET);
  const startedAt = new Date().toISOString();
  const venues = await Promise.all(venueNames.map(runVenue));
  console.log(JSON.stringify({network: 'testnet', startedAt, maxFeeStroops: String(feeCap), venues}, null, 2));
  if (venues.some(({cases}) => cases.filter(row => row.status !== 'failed').length !== 3)) {
    process.exitCode = 1;
  }
} else {
  throw new Error('Usage: npm run regression:swaps [-- --execute-testnet]');
}
