import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadConfig} from '../src/config.js';

test('live Testnet network identity, readiness, and transaction boundaries', {skip:process.env.RUN_TESTNET_TESTS!=='1'}, async()=>{
 const {chain}=await loadConfig();
 const status=await chain.status();
 assert.equal(status.network,'testnet');
 assert.ok(status.sequence>0);
 const readiness=await chain.readiness();
 assert.equal(readiness.mainnetEnabled,false);
 assert.equal(readiness.submitsTransactions,false);
 assert.equal(readiness.networkVerified,true);
 if(!status.ammConfigured){
  assert.equal(readiness.deployment.status,'not-configured');
  assert.equal(readiness.quotesAvailable,false);
  assert.equal(readiness.swapPreparationAvailable,false);
  assert.ok(readiness.blockers.includes('AMM_NOT_CONFIGURED'));
 }
});
