import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {
  Address, Asset, BASE_FEE, Contract, Keypair, Networks, Operation,
  TransactionBuilder, nativeToScVal, rpc, scValToNative, type Transaction,
} from '@stellar/stellar-sdk';
import {ApiError, VeltrixaeClient, type QuoteRequest} from '../../packages/frontend-client/src/index.js';
import {verifyPreparedSwap} from '../../packages/frontend-client/src/verify.js';
import {StellarTransport} from '../src/chain.js';
import {manifestSchema} from '../src/domain.js';

const apiUrl = 'https://veltrixae-api-production.up.railway.app';
const rpcUrl = 'https://soroban-testnet.stellar.org';
const horizonUrl = 'https://horizon-testnet.stellar.org';
const maxFeeStroops = '10000000';
type Kind = 'exactIn' | 'exactOut';
const swaps: Array<{name: string; kind: Kind; inXlm: boolean; amount: string}> = [
  {name: 'XLM → VTXTEST exact input', kind: 'exactIn', inXlm: true, amount: '500000'},
  {name: 'VTXTEST → XLM exact output', kind: 'exactOut', inXlm: false, amount: '100000'},
  {name: 'XLM → VTXTEST exact output', kind: 'exactOut', inXlm: true, amount: '10000000'},
  {name: 'VTXTEST → XLM exact input', kind: 'exactIn', inXlm: false, amount: '5000000'},
];

const report: {
  network: 'testnet'; apiUrl: string; startedAt: string; account?: string;
  trustline?: string; pool?: {id: string; order: string[]};
  scenarios: Array<{
    scenario: string; hash: string; ledger: number; confirmedAt: string;
    confirmationMs: number; estimatedFeeStroops: string; resourceFeeEstimateStroops: string;
    chargedFeeStroops: string; amountsBaseUnits: Record<string, string>;
  }>; error?: string;
} = {network: 'testnet', apiUrl, startedAt: new Date().toISOString(), scenarios: []};

function amounts(value: unknown, count: number): bigint[] {
  assert.ok(Array.isArray(value) && value.length === count
    && value.every(item => typeof item === 'bigint' && item > 0n), 'Unexpected contract amounts');
  return value as bigint[];
}

async function run() {
  const manifest = manifestSchema.parse(JSON.parse(await readFile(new URL('../../config/testnet-live.json', import.meta.url), 'utf8')));
  const amm = manifest.amm;
  const aggregator = manifest.veltrixae;
  const xlm = manifest.assets.find(asset => asset.native);
  const vtx = manifest.assets.find(asset => asset.code === 'VTXTEST');
  assert.ok(amm && aggregator && xlm && vtx?.code && vtx.issuer, 'The live Testnet manifest must pin the AMM, aggregator, XLM and VTXTEST');
  const aggregatorId = aggregator.aggregator;
  const server = new rpc.Server(rpcUrl, {timeout: 10000});
  const client = new VeltrixaeClient(apiUrl, 25000);
  const transport = new StellarTransport(rpcUrl, 10000);
  const status = await client.readiness();
  assert.equal((await server.getNetwork()).passphrase, Networks.TESTNET);
  assert.equal(status.network, 'testnet');
  assert.equal(status.mainnetEnabled, false);
  assert.equal(status.swapPreparationAvailable, true);
  assert.deepEqual(status.verifiedContracts?.router, {id: amm.router, wasmSha256: amm.routerWasmHash});
  assert.deepEqual(status.verifiedContracts?.aggregator, {id: aggregator.aggregator, wasmSha256: aggregator.aggregatorWasmHash});
  const xlmAsset = Asset.native();
  const vtxAsset = new Asset(vtx.code, vtx.issuer);
  assert.equal(xlmAsset.contractId(Networks.TESTNET), xlm.contract);
  assert.equal(vtxAsset.contractId(Networks.TESTNET), vtx.contract);
  const livePools = (await client.pools()).pools;
  const pool = livePools.find(({id, token0, token1}) => id === amm.router
    && new Set([token0, token1, xlm.contract, vtx.contract]).size === 2 && token0 !== token1);
  assert.ok(pool, 'The expected XLM/VTXTEST AMM is missing');
  const poolId = pool.id;
  const xlmFirst = pool.token0 === xlm.contract;
  report.pool = {id: poolId, order: xlmFirst ? ['XLM', 'VTXTEST'] : ['VTXTEST', 'XLM']};

  // These are disposable, faucet-funded credentials. The private key never leaves the process.
  const wallet = Keypair.random();
  report.account = wallet.publicKey();
  const funding = await fetch(new URL('/?addr=' + report.account, 'https://friendbot.stellar.org'), {signal: AbortSignal.timeout(30000)});
  assert.ok(funding.ok, `Testnet Friendbot failed with HTTP ${funding.status}`);
  await funding.arrayBuffer();

  async function confirm(tx: Transaction) {
    assert.ok(BigInt(tx.fee) > 0n && BigInt(tx.fee) <= BigInt(maxFeeStroops), 'Fee exceeds the benchmark cap');
    tx.sign(wallet);
    const hash = Buffer.from(tx.hash()).toString('hex');
    const start = performance.now();
    const submitted = await server.sendTransaction(tx);
    assert.ok(submitted.hash === hash && ['PENDING', 'DUPLICATE'].includes(submitted.status),
      `Transaction ${hash} was not accepted by Testnet RPC (${submitted.status})`);
    for (let attempt = 0; attempt < 30; attempt++) {
      const result = await server.getTransaction(hash);
      if (result.status === 'FAILED') throw new Error(`Transaction ${hash} failed on Testnet ledger ${result.ledger}`);
      if (result.status === 'SUCCESS') {
        const confirmationMs = Math.round(performance.now() - start);
        assert.equal(result.envelopeXdr.toXDR('base64'), tx.toXDR());
        return {hash, result, confirmationMs};
      }
      await delay(2000);
    }
    throw new Error(`Transaction ${hash} was not confirmed in the polling window. Check it before retrying.`);
  }

  const setup = new TransactionBuilder(await server.getAccount(report.account), {fee: BASE_FEE, networkPassphrase: Networks.TESTNET})
    .addOperation(Operation.changeTrust({asset: vtxAsset, limit: '20'})).setTimeout(90).build();
  report.trustline = (await confirm(setup)).hash;

  async function measure(scenario: string, xdr: string, resourceFee: string, check: (value: unknown) => Record<string, bigint>) {
    const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
    assert.ok(!('innerTransaction' in tx) && tx.source === wallet.publicKey() && tx.signatures.length === 0);
    const {hash, result, confirmationMs} = await confirm(tx);
    const row = {
      scenario, hash, ledger: result.ledger, confirmedAt: new Date(result.createdAt * 1000).toISOString(),
      confirmationMs, estimatedFeeStroops: tx.fee, resourceFeeEstimateStroops: resourceFee,
      chargedFeeStroops: String(result.resultXdr.feeCharged), amountsBaseUnits: {},
    };
    report.scenarios.push(row);
    assert.ok(result.returnValue, `Missing contract result for confirmed transaction ${hash}`);
    row.amountsBaseUnits = Object.fromEntries(Object.entries(check(scValToNative(result.returnValue))).map(([key, value]) => [key, String(value)]));
    // Horizon records the charged fee after refunds. Compare only once its index has caught up.
    for (let attempt = 0; attempt < 12; attempt++) {
      const response = await fetch(new URL(`/transactions/${hash}`, horizonUrl), {signal: AbortSignal.timeout(10000)});
      if (response.status === 404 && attempt < 11) {
        await delay(1000);
        continue;
      }
      assert.ok(response.ok, `Horizon receipt for ${hash} returned HTTP ${response.status}`);
      const receipt = await response.json() as {successful: boolean; ledger: number; fee_charged: string};
      assert.equal(receipt.successful, true);
      assert.equal(receipt.ledger, row.ledger);
      assert.equal(String(receipt.fee_charged), row.chargedFeeStroops);
      return;
    }
  }

  async function prepare(request: QuoteRequest, kind: Kind) {
    // Only retry quote or simulation failures before signing. A submitted transaction is never replayed.
    for (let attempt = 0; ; attempt++) {
      try {
        const quote = await client.quote(request);
        const limit = kind === 'exactIn' ? quote.minimumReceived : quote.maximumInput;
        const prepared = await client.prepareSwap(request, wallet.publicKey());
        verifyPreparedSwap(prepared.transactionXdr, {
          publicKey: wallet.publicKey(), aggregator: aggregatorId, tokenIn: request.tokenIn,
          tokenOut: request.tokenOut, kind, amount: request.amount, limit,
          latestDeadline: Math.ceil(Date.now() / 1000) + 125, maxFeeStroops,
        });
        return {prepared, limit: BigInt(limit)};
      } catch (error) {
        const retryable = error instanceof ApiError && ['INCONSISTENT_STATE', 'QUOTE_EXPIRED', 'STALE_STATE'].includes(error.code);
        if (!retryable || attempt >= 3) throw error;
        await delay(750);
      }
    }
  }

  for (const scenario of swaps) {
    const {name, kind, inXlm, amount} = scenario;
    const [tokenIn, tokenOut] = inXlm ? [xlm.contract, vtx.contract] : [vtx.contract, xlm.contract];
    const {prepared, limit} = await prepare({tokenIn, tokenOut, kind, amount, slippageBps: 50, maxHops: 1}, kind);
    await measure(name, prepared.transactionXdr, prepared.resourceFee, (result): Record<string, bigint> => {
      const [input, output] = amounts(result, 2) as [bigint, bigint];
      if (kind === 'exactIn') {
        assert.equal(input, BigInt(amount));
        assert.ok(output >= limit);
      } else {
        assert.equal(output, BigInt(amount));
        assert.ok(input <= limit);
      }
      return inXlm ? {xlmIn: input, vtxtestOut: output} : {vtxtestIn: input, xlmOut: output};
    });
  }

  const owner = new Address(wallet.publicKey()).toScVal();
  const shares = async () => (await transport.read(poolId, 'share_balance', [owner])).value;
  const ordered = (a: bigint, b: bigint): [bigint, bigint] => xlmFirst ? [a, b] : [b, a];
  async function liquidityCall(method: 'deposit' | 'withdraw', args: bigint[]) {
    const deadline = Math.floor(Date.now() / 1000) + 90;
    const operation = new Contract(poolId).call(method, owner,
      ...args.map(arg => nativeToScVal(arg, {type: 'i128'})),
      nativeToScVal(BigInt(deadline), {type: 'u64'}));
    return transport.simulateSwap(wallet.publicKey(), operation, deadline * 1000);
  }

  assert.equal(await shares(), 0n);
  const caps = ordered(100000n, 10000000n);
  let minted = 0n;
  const deposit = await liquidityCall('deposit', [...caps, 1n]);
  await measure('Deposit liquidity', deposit.transactionXdr, deposit.resourceFee, result => {
    const [a, b, newShares] = amounts(result, 3) as [bigint, bigint, bigint];
    assert.ok(a <= caps[0] && b <= caps[1]);
    minted = newShares;
    const [xlmIn, vtxtestIn] = ordered(a, b);
    return {xlmIn, vtxtestIn, sharesMinted: minted};
  });
  assert.equal(await shares(), minted);

  const withdrawal = await liquidityCall('withdraw', [minted, 1n, 1n]);
  await measure('Withdraw liquidity', withdrawal.transactionXdr, withdrawal.resourceFee, result => {
    const [a, b] = amounts(result, 2) as [bigint, bigint];
    const [xlmOut, vtxtestOut] = ordered(a, b);
    return {xlmOut, vtxtestOut, sharesBurned: minted};
  });
  assert.equal(await shares(), 0n, 'The benchmark must withdraw all of its own shares');
}

const args = process.argv.slice(2);
if (args.length === 0) {
  console.log(JSON.stringify({network: 'testnet', mode: 'plan', scenarios: [...swaps.map(({name}) => name), 'Deposit liquidity', 'Withdraw liquidity']}, null, 2));
} else if (args.length === 1 && args[0] === '--execute-testnet') {
  try {
    await run();
  } catch (error) {
    report.error = error instanceof Error ? error.message : 'Benchmark failed';
    process.exitCode = 1;
  } finally {
    console.log(JSON.stringify(report, null, 2));
  }
} else {
  throw new Error('Usage: npm run benchmark:testnet [-- --execute-testnet]');
}
