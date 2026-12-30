// Runs offline with made-up addresses. No keys, wallet or network. Build first: npm run build
import {Account,Address,Networks,Operation,StrKey,TransactionBuilder,nativeToScVal,xdr} from '@stellar/stellar-sdk';
import {PreparedSwapRejected,verifyPreparedSwap} from '../dist/verify.js';

const contract=n=>StrKey.encodeContract(Buffer.alloc(32,n));
const publicKey=StrKey.encodeEd25519PublicKey(Buffer.alloc(32,9));
const aggregator=contract(12),tokenIn=contract(1),tokenOut=contract(2);
const deadline=Math.floor(Date.now()/1000)+60;

// What the person asked for: swap 10000 base units and receive at least 19000.
const expected={publicKey,aggregator,tokenIn,tokenOut,kind:'exactIn',amount:'10000',limit:'19000',latestDeadline:deadline,maxFeeStroops:'100000'};

// Stands in for the unsigned XDR that POST /api/v1/swaps/prepare returns.
function preparedSwap(minimumOutput){
 const route=xdr.ScVal.scvMap([
  ['bytes',xdr.ScVal.scvVoid()],
  ['parts',nativeToScVal(1,{type:'u32'})],
  ['path',nativeToScVal([tokenIn,tokenOut].map(id=>new Address(id).toScVal()))],
  ['protocol_id',nativeToScVal(0,{type:'u32'})],
 ].map(([key,val])=>new xdr.ScMapEntry({key:xdr.ScVal.scvSymbol(key),val})));
 const operation=Operation.invokeContractFunction({contract:aggregator,function:'swap_exact_tokens_for_tokens',args:[
  new Address(tokenIn).toScVal(),
  new Address(tokenOut).toScVal(),
  nativeToScVal(10000n,{type:'i128'}),
  nativeToScVal(minimumOutput,{type:'i128'}),
  xdr.ScVal.scvVec([route]),
  new Address(publicKey).toScVal(),
  nativeToScVal(BigInt(deadline),{type:'u64'}),
 ]});
 return new TransactionBuilder(new Account(publicKey,'1'),{fee:'1000',networkPassphrase:Networks.TESTNET})
  .addOperation(operation).setTimebounds(0,deadline).build().toXDR();
}

verifyPreparedSwap(preparedSwap(19000n),expected);
console.log('Accepted: the transaction matches the request.');

try{
 verifyPreparedSwap(preparedSwap(1n),expected);
 throw new Error('A weakened limit was accepted');
}catch(error){
 if(!(error instanceof PreparedSwapRejected))throw error;
 console.log(`Rejected: ${error.code}. ${error.message}.`);
}
