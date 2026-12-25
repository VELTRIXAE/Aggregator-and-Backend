import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Networks} from '@stellar/stellar-sdk';
import {buildAnalytics,EVENT_LEDGER_SPAN,HorizonTrades,type AnalyticsSources,type PoolTransfer} from '../src/analytics.js';
import {ServiceError,type Token} from '../src/domain.js';
import {A,B,address,pool,snapshot} from './fixtures.js';
// Deterministic fixtures of Horizon and RPC responses, never live market data.
const HOUR=3_600_000,DAY=24*HOUR,now=Date.UTC(2026,11,25,10,30);
const usdc={code:'USDC',issuer:'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'};
const token=(contract:string,symbol:string):Token=>({contract,symbol,name:symbol,decimals:7,verification:'onchain-metadata-only'});
const at=(ms:number)=>1_000_000-Math.round((now-ms)/5000);
const leg=(closedAt:number,txHash:string,direction:'in'|'out',amount:bigint):PoolTransfer=>({ledger:at(closedAt),closedAt,txHash,direction,amount});
const swapAt=now-2*HOUR,depositAt=now-5*HOUR;
// Now: 100 XLM and 200 VTX. The swap put in 10 XLM for 20 VTX; the deposit before it added 40 XLM and 80 VTX.
const legs:Record<string,PoolTransfer[]>={
 [A]:[leg(swapAt,'swap','in',100_000_000n),leg(depositAt,'deposit','in',400_000_000n)],
 [B]:[leg(swapAt,'swap','out',200_000_000n),leg(depositAt,'deposit','in',800_000_000n)],
};
const sources=(overrides:Partial<AnalyticsSources>={}):AnalyticsSources=>({
 native:A,dexMarkets:[usdc],latestLedger:async()=>1_000_000,
 snapshot:async()=>snapshot([pool(address(4),A,B,'1000000000','2000000000')]),tokens:async()=>[token(A,'native'),token(B,'VTX')],
 trades:{trades:async(_c,from,_n,resolution)=>[{timestamp:from,trades:2,baseVolume:10,counterVolume:15},{timestamp:from+resolution,trades:1,baseVolume:30,counterVolume:45}]},
 events:{retention:async()=>({latestLedger:1_000_000,oldestLedger:1_000_000-120_960,latestClosedAt:now,oldestClosedAt:now-7*DAY}),
  transfers:async(id,_pool,start,end)=>legs[id]!.filter(t=>t.ledger>=start&&t.ledger<end)},
 ...overrides,
});
const series=(report:Awaited<ReturnType<typeof buildAnalytics>>,id:string,metric:string)=>report.markets.find(m=>m.id.startsWith(id))!.series.find(s=>s.metric===metric)!;
const valueAt=(points:{timestamp:number;value:number|null}[],ms:number,size=HOUR)=>points.find(p=>p.timestamp<=ms&&ms<p.timestamp+size)!.value;

test('rebuilds pool history from transfers and separates swaps from deposits',async()=>{
 const report=await buildAnalytics('24h',sources(),now);
 assert.equal(report.bucketMs,HOUR);assert.equal(report.sourceLedger,1_000_000);assert.deepEqual(report.unavailable,[]);
 const label=report.markets.find(m=>m.id.startsWith('pool:'))!;assert.equal(label.label,'XLM / VTX');
 const [volume,trades,price,liquidity]=['volume','trades','price','liquidity'].map(m=>series(report,'pool:',m));
 assert.equal(trades!.points.length,25);assert.equal(trades!.partial,false);
 assert.equal(trades!.points.reduce((n,p)=>n+p.value!,0),1,'the deposit is not a trade');
 assert.equal(valueAt(volume!.points,swapAt),10);assert.equal(valueAt(volume!.points,depositAt),0);
 assert.equal(liquidity!.points.at(-1)!.value,100);assert.equal(valueAt(liquidity!.points,swapAt-HOUR),90);assert.equal(valueAt(liquidity!.points,depositAt-HOUR),50);
 assert.equal(price!.points.at(-1)!.value,2);assert.equal(valueAt(price!.points,swapAt-HOUR),Number((220/90).toPrecision(12)));
});
test('marks intervals outside event retention as gaps instead of zero',async()=>{
 const report=await buildAnalytics('30d',sources(),now),trades=series(report,'pool:','trades');
 assert.equal(trades.partial,true);assert.equal(trades.points[0]!.value,null);assert.equal(trades.points.at(-1)!.value,1);
 const known=trades.points.filter(p=>p.value!==null);assert.ok(known.length>=6&&known.length<=7);
 assert.deepEqual(trades.gaps,[{from:trades.points[0]!.timestamp,to:known[0]!.timestamp}]);
 assert.equal(series(report,'dex:','trades').partial,false,'Horizon keeps the whole window');
});
test('requests stay inside the ledger span and read the busy token only around pool activity',async()=>{
 const calls:{id:string;span:number}[]=[],base=sources();
 await buildAnalytics('7d',sources({events:{...base.events,transfers:async(id,p,start,end)=>{calls.push({id,span:end-start});return base.events.transfers(id,p,start,end);}}}),now);
 assert.ok(calls.every(c=>c.span<=EVENT_LEDGER_SPAN));
 assert.deepEqual(calls.filter(c=>c.id===A).map(c=>c.span),[1,1]);
 const busy=Array.from({length:61},(_,i)=>({...leg(now-HOUR,'t'+i,'in',1n),ledger:990_000+i*100}));
 const report=await buildAnalytics('24h',sources({events:{...base.events,transfers:async(id,_p,start,end)=>id===B?busy.filter(t=>t.ledger>=start&&t.ledger<end):[]}}),now);
 assert.equal(report.unavailable[0]!.code,'ANALYTICS_LIMIT');
});
test('aggregates DEX trades into chart intervals and never prices an interval without trades',async()=>{
 const report=await buildAnalytics('7d',sources(),now);
 const volume=series(report,'dex:','volume'),price=series(report,'dex:','price'),trades=series(report,'dex:','trades');
 assert.equal(report.bucketMs,6*HOUR);assert.equal(volume.points[0]!.value,40);assert.equal(trades.points[0]!.value,3);assert.equal(price.points[0]!.value,1.5);
 assert.equal(volume.points[1]!.value,0);assert.equal(price.points[1]!.value,null);
});
test('one failing source is reported and the rest still load; all failing is an error',async()=>{
 const down=async():Promise<never>=>{throw new ServiceError('HORIZON_UNAVAILABLE','down');};
 const report=await buildAnalytics('24h',sources({trades:{trades:down}}),now);
 assert.equal(report.markets.length,1);assert.deepEqual(report.unavailable.map(u=>[u.label,u.code]),[['XLM / USDC','HORIZON_UNAVAILABLE']]);
 const noPool=await buildAnalytics('24h',sources({snapshot:down}),now);
 assert.equal(noPool.markets.length,1);assert.equal(noPool.unavailable[0]!.id,'pool');
 await assert.rejects(()=>buildAnalytics('24h',sources({snapshot:down,trades:{trades:down}}),now),(e:unknown)=>e instanceof ServiceError&&e.code==='HORIZON_UNAVAILABLE');
});
test('Horizon reader verifies the network, aligns its request and rejects malformed data',async()=>{
 const seen:string[]=[];
 const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status});
 const client=(passphrase:string,records:unknown)=>new HorizonTrades('https://horizon-testnet.stellar.org',1000,async url=>{const u=new URL(String(url));seen.push(u.pathname+u.search);return u.pathname==='/'?reply({network_passphrase:passphrase}):reply({_embedded:{records}});});
 const row={timestamp:'3600000',trade_count:'4',base_volume:'2.5000000',counter_volume:'5.0000000',avg:'2'};
 const good=client(Networks.TESTNET,[row]);
 assert.deepEqual(await good.trades(usdc,HOUR,24,HOUR),[{timestamp:HOUR,trades:4,baseVolume:2.5,counterVolume:5}]);
 const query=new URLSearchParams(seen[1]!.split('?')[1]);
 assert.equal(query.get('end_time'),String(25*HOUR));assert.equal(query.get('counter_asset_type'),'credit_alphanum4');
 await good.trades(usdc,HOUR,24,HOUR);assert.equal(seen.filter(p=>p==='/').length,1,'the network is checked once');
 const code=(expected:string)=>(e:unknown)=>e instanceof ServiceError&&e.code===expected;
 await assert.rejects(()=>client(Networks.PUBLIC,[row]).trades(usdc,0,1,HOUR),code('WRONG_NETWORK'));
 await assert.rejects(()=>client(Networks.TESTNET,[{...row,base_volume:'NaN'}]).trades(usdc,0,1,HOUR),code('INVALID_CHAIN_DATA'));
 await assert.rejects(()=>new HorizonTrades('https://horizon-testnet.stellar.org',1000,async()=>reply({},503)).trades(usdc,0,1,HOUR),code('HORIZON_UNAVAILABLE'));
});
