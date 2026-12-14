import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Address, Networks, TransactionBuilder} from '@stellar/stellar-sdk';
import {z} from 'zod';
import {StellarTransport} from '../src/chain.js';
import {manifestSchema} from '../src/domain.js';

const horizonUrl = 'https://horizon-testnet.stellar.org';
const rpcUrl = 'https://soroban-testnet.stellar.org';
const hash = z.string().regex(/^[0-9a-f]{64}$/);
const units = z.string().regex(/^\d+$/);
const ledger = z.number().int().positive();
const expectedReceipt = z.object({
  hash, ledger, chargedFeeStroops: units, estimatedFeeStroops: units,
  amountsBaseUnits: z.record(z.string(), units),
});
const benchmark = z.object({
  network: z.literal('testnet'), pool: z.object({id: z.string()}),
  scenarios: z.array(expectedReceipt.extend({scenario: z.string()})).length(6),
});
const transaction = z.object({
  hash, ledger, fee_charged: units, successful: z.literal(true), envelope_xdr: z.string(),
});
const effects = z.object({
  _embedded: z.object({records: z.array(z.object({
    account: z.string().optional(), type: z.string(), asset_type: z.string().optional(),
    asset_code: z.string().optional(), asset_issuer: z.string().optional(), amount: z.string().optional(),
  })).max(199)}),
});
type SettlementEffect = z.infer<typeof effects>["_embedded"]["records"][number];
const functions = {
  'XLM → VTXTEST exact input': 'swap_exact_tokens_for_tokens',
  'VTXTEST → XLM exact output': 'swap_tokens_for_exact_tokens',
  'XLM → VTXTEST exact output': 'swap_tokens_for_exact_tokens',
  'VTXTEST → XLM exact input': 'swap_exact_tokens_for_tokens',
  'Deposit liquidity': 'deposit',
  'Withdraw liquidity': 'withdraw',
  'Hosted Freighter swap': 'swap_exact_tokens_for_tokens',
} as const;

const liveReceipt = {
  scenario: 'Hosted Freighter swap',
  hash: '58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03',
  ledger: 6247897,
  chargedFeeStroops: '108150',
  estimatedFeeStroops: '127016',
  amountsBaseUnits: {xlmIn: '100000', vtxtestOut: '9179391'},
};

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
}

async function readHorizon(path: string): Promise<unknown> {
  const response = await fetch(new URL(path, horizonUrl), {signal: AbortSignal.timeout(10_000)});
  assert.ok(response.ok, `Horizon returned HTTP ${response.status} for ${path}`);
  return response.json();
}

const report = benchmark.parse(await readJson('../../docs/evidence/testnet-fee-benchmark-2026-12-12.json'));
const manifest = manifestSchema.parse(await readJson('../../config/testnet-live.json'));
const asset = manifest.assets.find(candidate => candidate.code === 'VTXTEST');
assert.ok(manifest.amm && manifest.veltrixae && asset?.issuer);
assert.equal(report.pool.id, manifest.amm.router);
assert.deepEqual(new Set(report.scenarios.map(row => row.scenario)),
  new Set(Object.keys(functions).filter(name => name !== liveReceipt.scenario)));

const contracts = {
  pool: {id: manifest.amm.router, wasmSha256: manifest.amm.routerWasmHash},
  forwarder: {id: manifest.veltrixae.aggregator, wasmSha256: manifest.veltrixae.aggregatorWasmHash},
};
const transport = new StellarTransport(rpcUrl, 10_000);
assert.equal((await transport.network()).passphrase, Networks.TESTNET);
const deployed = Object.values(contracts);
const hashes = await transport.codeHashes(deployed.map(contract => contract.id), deployed.map(contract => contract.wasmSha256));
for (const contract of deployed) {
  assert.equal(hashes.get(contract.id), contract.wasmSha256, `WASM digest for ${contract.id}`);
}

async function verifyReceipt(row: z.infer<typeof expectedReceipt> & {scenario: string}, issuer: string) {
  const method = functions[row.scenario as keyof typeof functions];
  assert.ok(method, `Unsupported scenario ${row.scenario}`);
  const contract = method.startsWith('swap_') ? contracts.forwarder.id : contracts.pool.id;
  const path = `/transactions/${row.hash}`;
  const [record, settlement] = await Promise.all([
    readHorizon(path).then(value => transaction.parse(value)),
    readHorizon(`${path}/effects?limit=200`).then(value => effects.parse(value)),
  ]);
  assert.equal(record.hash, row.hash);
  assert.equal(record.ledger, row.ledger);
  assert.equal(record.fee_charged, row.chargedFeeStroops);

  const envelope = TransactionBuilder.fromXDR(record.envelope_xdr, Networks.TESTNET);
  assert.equal(Buffer.from(envelope.hash()).toString('hex'), row.hash);
  assert.equal(envelope.fee, row.estimatedFeeStroops);
  assert.ok(BigInt(record.fee_charged) <= BigInt(envelope.fee));
  assert.ok(!('innerTransaction' in envelope) && envelope.operations.length === 1 && envelope.signatures.length > 0);
  const op = envelope.operations[0];
  assert.ok(op?.type === 'invokeHostFunction' && op.func.type === 'hostFunctionTypeInvokeContract');
  assert.ok(!op.source || op.source === envelope.source);
  const call = op.func.invokeContract;
  assert.equal(call.functionName.toString(), method);
  assert.equal(Address.fromScAddress(call.contractAddress).toString(), contract);

  const transfers: Record<string, string> = {};
  for (const [name, expected] of Object.entries(row.amountsBaseUnits)) {
    if (!/^(xlm|vtxtest)(In|Out)$/.test(name)) continue;
    const type = name.endsWith('In') ? 'account_debited' : 'account_credited';
    const matches: SettlementEffect[] = settlement._embedded.records.filter(effect =>
      effect.account === envelope.source && effect.type === type && (name.startsWith('xlm')
        ? effect.asset_type === 'native'
        : effect.asset_code === 'VTXTEST' && effect.asset_issuer === issuer));
    const amount = matches[0]?.amount;
    assert.ok(matches.length === 1 && amount && /^\d+\.\d{7}$/.test(amount), `Missing or ambiguous ${name} effect`);
    assert.equal(BigInt(amount.replace('.', '')).toString(), expected, name);
    transfers[name] = expected;
  }
  assert.equal(Object.keys(transfers).length, 2);
  return {scenario: row.scenario, hash: row.hash, ledger: row.ledger, contract, method, feeStroops: record.fee_charged, transfers};
}

const receipts = [];
for (const row of [...report.scenarios, liveReceipt]) {
  receipts.push(await verifyReceipt(row, asset.issuer).catch(error => {
    throw new Error(`Evidence check failed for ${row.scenario} (${row.hash})`, {cause: error});
  }));
}
console.log(JSON.stringify({network: 'testnet', contracts, receipts}, null, 2));
