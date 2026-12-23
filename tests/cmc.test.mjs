import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCmcLatest,parseCmcHistory,fetchMarketJson,dailyBlockHeights} from '../lib/collect-market.mjs';

const status={error_code:'0'};
test('daily counts are anchored to the known day-end height with no missing days',()=>{
  const first=Date.UTC(2009,0,3), anchor=Date.UTC(2024,3,20), day=86400000;
  const n=(anchor-first)/day+1, count=840133, each=Math.floor(count/n);
  const data=Array.from({length:n+1},(_,i)=>({asset:'btc',time:new Date(first+i*day).toISOString(),BlkCnt:String(i<n?each+Number(i<count%n):144)}));
  const result=dailyBlockHeights({data});
  assert.equal(result.get(anchor),840128);
  assert.equal(result.get(anchor+day),840272);
  assert.throws(()=>dailyBlockHeights({data:data.slice(1)}),/区块历史/);
  assert.throws(()=>dailyBlockHeights({data,next_page_url:'https://example.com/page'}),/不完整/);
});
test('CMC live values retain the actual publication timestamp, not the daily timestamp',()=>{
  const body={status,data:{value:49,update_time:'2026-10-18T02:23:10.019Z',value_classification:'Neutral'}};
  assert.deepEqual(parseCmcLatest(body),{value:49,timestamp:Date.parse(body.data.update_time)/1000});
  for(const data of [{value:null,update_time:body.data.update_time},{value:101,update_time:body.data.update_time},{value:49,update_time:'bad'}]) assert.throws(()=>parseCmcLatest({status,data}),/CMC/);
  assert.throws(()=>parseCmcLatest({...body,status:{error_code:1008}}),/CMC/);
});
test('CMC historical records accept documented midnight Unix timestamps only',()=>{
  const row={timestamp:String(Date.UTC(2023,5,29)/1000),value:59};
  assert.deepEqual(parseCmcHistory({status,data:[row]}),[{timestamp:Number(row.timestamp),value:59}]);
  assert.deepEqual(parseCmcHistory({status,data:[]}),[]);
  for(const bad of [{...row,value:-1},{...row,value:'59'},{...row,timestamp:'bad'},{...row,timestamp:Number(row.timestamp)+3600}]) assert.throws(()=>parseCmcHistory({status,data:[bad]}),/CMC/);
  assert.throws(()=>parseCmcHistory({status:{error_code:1008},data:[row]}),/CMC/);
});

test('rate limits honor Retry-After and retry without switching data providers',async()=>{
  const calls=[],waits=[];
  const result=await fetchMarketJson('https://pro-api.coinmarketcap.com/public-api/test',{
    fetcher:async url=>{calls.push(url);return calls.length===1?new Response('',{status:429,headers:{'retry-after':'3'}}):Response.json({ok:true});},
    pause:async ms=>{waits.push(ms);}
  });
  assert.deepEqual(result,{ok:true});assert.deepEqual(waits,[3000]);assert.equal(calls.length,2);assert.equal(calls[0],calls[1]);
});
test('rate-limit retries are bounded and long Retry-After is not bypassed',async()=>{
  let calls=0;
  await assert.rejects(()=>fetchMarketJson('https://example.com/',{fetcher:async()=>{calls++;return new Response('',{status:429});},pause:async()=>{}}),/429/);
  assert.equal(calls,4);
  calls=0;
  await assert.rejects(()=>fetchMarketJson('https://example.com/',{fetcher:async()=>{calls++;return new Response('',{status:429,headers:{'retry-after':'60'}});},pause:async()=>assert.fail('must not retry early')}),/longer retry/);
  assert.equal(calls,1);
});

test('a transient connection error gets one retry',async()=>{
  let calls=0;
  const result=await fetchMarketJson('https://example.com/',{
    fetcher:async()=>{if(++calls===1)throw new TypeError('fetch failed');return Response.json({ok:true});},
    pause:async ms=>assert.equal(ms,1000)
  });
  assert.equal(calls,2);assert.deepEqual(result,{ok:true});
});
