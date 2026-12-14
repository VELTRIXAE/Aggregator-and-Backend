import { Networks } from '@stellar/stellar-sdk';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.js';
import { MainnetProfile } from '../src/mainnet-profile.js';

test('Mainnet profile exposes only verified diagnostics and has no trading routes',async(t)=>{
 const app = await buildApp(new MainnetProfile({
  network:async()=>({passphrase:Networks.PUBLIC}),
  latest:async()=>({sequence:123,closeTime:'2026-12-14T16:00:00Z'}),
 }));
 t.after(()=>app.close());
 const ready = await app.inject('/api/v1/readiness');
 assert.equal(ready.statusCode,200);
 assert.deepEqual(ready.json(),{network:'mainnet',sequence:123,closeTime:'2026-12-14T16:00:00Z',readOnly:true,mainnetEnabled:false,submitsTransactions:false,networkVerified:true,quotesAvailable:false,swapPreparationAvailable:false});
 for(const url of ['/api/v1/quotes','/api/v1/swaps/prepare']) {
  assert.equal((await app.inject({method:'POST',url,payload:{}})).statusCode,404);
 }
 assert.equal((await app.inject('/api/v1/pools')).statusCode,404);
});

test('Mainnet rejects a Testnet RPC behind a custom hostname before requesting a ledger',async(t)=>{
 let ledgerCalls = 0;
 const app = await buildApp(new MainnetProfile({
  network:async()=>({passphrase:Networks.TESTNET}),
  latest:async()=>{ledgerCalls++;return {sequence:123,closeTime:'2026-12-14T16:00:00Z'};},
 }));
 t.after(()=>app.close());
 const response=await app.inject('/api/v1/network/status');
 assert.equal(response.statusCode,503);
 assert.equal(response.json().error.code,'WRONG_NETWORK');
 assert.equal(ledgerCalls,0);
});
