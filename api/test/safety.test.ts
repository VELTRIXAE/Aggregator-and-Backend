import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {StrKey} from '@stellar/stellar-sdk';
import {manifestSchema} from '../src/domain.js';
import {parseEnvironment} from '../src/config.js';
// Repository-level guards for the custody and network boundaries. These fail the build instead of relying on review.
const root=fileURLToPath(new URL('../../',import.meta.url));
const tracked=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
const read=(file:string)=>readFileSync(root+file,'utf8');
const runtime=tracked.filter(f=>/^(api|packages\/frontend-client)\/src\/.*\.ts$/.test(f));
test('runtime source cannot sign or submit and Mainnet access is isolated to diagnostics',()=>{
 assert.ok(runtime.length>5);
 for(const file of runtime){
  const source=read(file);
  for(const [name,pattern] of [['sendTransaction',/\bsendTransaction\b/],['Keypair',/\bKeypair\b/],['signing',/\.sign\(|signTransaction|signAuthEntry|authorizeEntry/],['secret input',/\b(SECRET_KEY|PRIVATE_KEY|SIGNING_KEY|MNEMONIC)\b/]] as const)
   assert.equal(pattern.test(source),false,`${file} must not contain ${name}`);
  if (file === 'api/src/mainnet-profile.ts') {
   assert.doesNotMatch(source,/\b(TransactionBuilder|simulateTransaction|StellarChain)\b/);
  } else {
   assert.doesNotMatch(source,/Networks\.PUBLIC|Public Global Stellar Network/,`${file} must not contain a Mainnet passphrase`);
  }
 }
});
test('no valid Stellar secret seed is tracked',()=>{
 const text=tracked.filter(f=>!/\.(bundle|tar\.gz|wasm|pdf)$/.test(f)&&!f.startsWith('upstream/'));
 for(const file of text){
  let body:string;
  try{body=read(file);}catch{continue;}
  for(const match of body.match(/\bS[A-Z2-7]{55}\b/g)??[]) assert.equal(StrKey.isValidEd25519SecretSeed(match),false,`${file} contains a secret seed`);
 }
});
test('environment files and local secrets stay ignored',()=>{
 assert.equal(tracked.some(f=>/(^|\/)\.env$|(^|\/)\.env\.(?!example$)/.test(f)),false);
 const example=read('.env.example');
 for(const line of example.split('\n').filter(l=>l&&!l.startsWith('#'))) assert.equal(/SECRET|PRIVATE|MNEMONIC|SEED/i.test(line.split('=')[0]!),false,line);
});
test('the active manifest and schema accept only Testnet',()=>{
 const manifest=manifestSchema.parse(JSON.parse(read('config/testnet.json')));
 assert.equal(manifest.network,'testnet');
 for(const network of ['mainnet','public','futurenet'])assert.equal(manifestSchema.safeParse({...manifest,network}).success,false,network);
});
test('configuration ignores secret inputs and legacy network values',()=>{
 const {env}=parseEnvironment({SECRET_KEY:'ignored',NETWORK:'mainnet'});
 assert.equal('SECRET_KEY' in env,false);assert.equal('NETWORK' in env,false);
 for(const url of ['http://soroban-testnet.stellar.org','https://user:pw@rpc.example','https://rpc.example/?apikey=x'])assert.throws(()=>parseEnvironment({RPC_URL:url}));
});
test('the default deployment is fail-closed and old manifest keys are rejected',()=>{
 const manifest=manifestSchema.parse(JSON.parse(read('config/testnet.json')));
 assert.equal(manifest.amm,null);
 assert.equal(manifest.veltrixae,null);
 assert.equal(manifestSchema.safeParse({...manifest,obsoleteDeployment:{}}).success,false);
});
