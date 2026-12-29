import { test } from "node:test";
import assert from "node:assert/strict";
import { gatewayFixture } from "./helpers/gateway.js";

async function batch(count, concurrency, run) {
  let next = 0;
  const records = [];
  await Promise.all(Array.from({length:concurrency},async()=>{
    while(next<count) {const index=next++;const start=performance.now();const status=await run(index);records.push({status,ms:performance.now()-start});}
  }));
  const sorted=records.map(r=>r.ms).sort((a,b)=>a-b);
  return { count:records.length, statuses:records.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{}),
    p50Ms:Number(sorted[Math.floor(sorted.length*.5)].toFixed(2)),p95Ms:Number(sorted[Math.floor(sorted.length*.95)].toFixed(2)),maxMs:Number(sorted.at(-1).toFixed(2)) };
}

test("metadata burst remains bounded and the gateway recovers after overload",async t=>{
  const f=await gatewayFixture(t);
  const report=await batch(1000,16,async()=>{const r=await fetch(f.base+'/v1/models');await r.text();return r.status;});
  assert.equal(report.statuses[200],60);
  assert.equal(report.statuses[429],940);
  assert.equal(f.stats.calls,0);
  assert.equal(f.child.exitCode,null);
  assert.equal(f.stderr(),'');
  console.log('METADATA_BURST',JSON.stringify({...report,gatewayPeakRssBytes:f.peakRssBytes()}));
});

test("inference burst respects concurrency and queue while serving other client addresses",async t=>{
  const f=await gatewayFixture(t,{env:{UNETI_AI_TRUST_CF_HEADER:'1'},handle:(body,req,res)=>{
    setTimeout(()=>{if(res.destroyed)return;res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({message:{content:'OK'},done:true}));},30);
  }});
  const report=await batch(120,16,async index=>{const r=await f.post({}, {headers:{'CF-Connecting-IP':`198.51.100.${index+1}`}});await r.text();return r.status;});
  assert.ok(report.statuses[200]>=1);
  assert.ok(report.statuses[503]>=1);
  assert.ok(!Object.keys(report.statuses).some(status=>!['200','503'].includes(status)));
  assert.equal(f.stats.maxActive,1);
  assert.equal(f.stats.calls,report.statuses[200]);
  const recovery=await f.post({}, {headers:{'CF-Connecting-IP':'203.0.113.1'}});assert.equal(recovery.status,200);
  console.log('INFERENCE_BURST',JSON.stringify({...report,maxUpstreamActive:f.stats.maxActive,gatewayPeakRssBytes:f.peakRssBytes()}));
});

test("distributed metadata floods cannot grow IP maps without bound", {timeout:60000}, async t=>{
  const f=await gatewayFixture(t,{env:{UNETI_AI_TRUST_CF_HEADER:'1'},limits:{MINUTE_MS:120000}});
  const report=await batch(5000,16,async index=>{
    const ip=`198.18.${Math.floor(index/254)}.${index%254+1}`;
    const r=await fetch(f.base+'/v1/models',{headers:{'CF-Connecting-IP':ip}});await r.text();return r.status;
  });
  assert.equal(report.statuses[200],4096);
  assert.equal(report.statuses[429],904);
  const existing=await fetch(f.base+'/v1/models',{headers:{'CF-Connecting-IP':'198.18.0.1'}});
  assert.equal(existing.status,200,'Existing clients should remain serviceable at tracker capacity');
  assert.equal(f.stats.calls,0);
  if(process.platform==='linux')assert.ok(f.peakRssBytes()<192*1024*1024, 'Gateway RSS must stay below its deployment budget');
  console.log('DISTRIBUTED_METADATA_FLOOD',JSON.stringify({...report,gatewayPeakRssBytes:f.peakRssBytes()}));
});
