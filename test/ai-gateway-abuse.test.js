import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { gatewayFixture, until } from "./helpers/gateway.js";

const json = (res, body) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
const ok = res => json(res, { message: { content: "OK" }, done: true });

test("gateway queue is FIFO, bounded and cancelled waiters never reach the model", async t => {
  const pending = [];
  const f = await gatewayFixture(t, { handle: (body, req, res) => pending.push({ body, res }), env: {UNETI_AI_TRUST_CF_HEADER:"1"}, limits: { QUEUE_TIMEOUT_MS: 1000, GATEWAY_TIMEOUT_MS: 2500, REQUESTS_PER_MINUTE: 100 } });
  const first = f.post({ messages: [{role:"user",content:"first"}] });
  await until(() => pending.length === 1);
  const abort = new AbortController();
  const second = f.post({ messages: [{role:"user",content:"cancelled"}] }, {signal:abort.signal}).catch(error => error);
  const third = f.post({ messages: [{role:"user",content:"third"}] }, {headers:{"CF-Connecting-IP":"198.51.100.2"}});
  await new Promise(r => setTimeout(r, 40));
  const fourth = await f.post({});
  assert.equal(fourth.status, 503);
  abort.abort(); await second;
  await new Promise(r => setTimeout(r, 40));
  ok(pending[0].res); await (await first).text();
  await until(() => pending.length === 2);
  assert.equal(pending[1].body.messages.at(-1).content, "third");
  ok(pending[1].res); await (await third).text();
  assert.equal(f.stats.calls, 2);assert.equal(f.stats.maxActive, 1);
});

test("queued timeouts and hung upstream requests release slots for recovery", async t => {
  const pending = [];
  const f = await gatewayFixture(t, { handle: (body, req, res) => { pending.push(res); if (pending.length > 1) ok(res); }, limits: { QUEUE_TIMEOUT_MS: 100, GATEWAY_TIMEOUT_MS: 350, REQUESTS_PER_MINUTE: 100 } });
  const first = f.post();await until(() => pending.length === 1);
  assert.equal((await f.post()).status, 503);
  assert.equal((await first).status, 504);
  await until(() => f.stats.cancelled === 1);
  assert.equal((await f.post()).status, 200);
});

test("metadata requests are rate limited and client/IP headers cannot bypass the limit", async t => {
  const f = await gatewayFixture(t, { limits: { METADATA_REQUESTS_PER_MINUTE: 3 } });
  for(let i=0;i<3;i++) assert.equal((await fetch(f.base+'/v1/models',{headers:{'CF-Connecting-IP':`198.51.100.${i+1}`,'X-Uneti-Client':'uneti-schedule-desktop'}})).status,200);
  assert.equal((await fetch(f.base+'/v1/models',{headers:{'CF-Connecting-IP':'198.51.100.99'}})).status,429);
  assert.equal(f.stats.calls,0);
});

test("queue rejection does not consume another user's global inference allowance", async t => {
  const pending=[];
  const f=await gatewayFixture(t,{handle:(b,q,r)=>pending.push(r),limits:{REQUESTS_PER_MINUTE:100,REQUESTS_PER_HOUR:3,QUEUE_SIZE:1,QUEUE_TIMEOUT_MS:1000,GATEWAY_TIMEOUT_MS:2500}});
  const a=f.post();await until(()=>pending.length===1);
  const b=f.post();await new Promise(r=>setTimeout(r,30));
  assert.equal((await f.post()).status,503);
  ok(pending[0]);await(await a).text();await until(()=>pending.length===2);
  ok(pending[1]);await(await b).text();
  const c=f.post();await until(()=>pending.length===3);
  ok(pending[2]);
  assert.equal((await c).status,200);
});

test("per-IP inference limits expire and forged forwarding headers do not grant requests", async t => {
  const f=await gatewayFixture(t,{limits:{REQUESTS_PER_MINUTE:2,MINUTE_MS:1000}});
  assert.equal((await f.post()).status,200);
  assert.equal((await f.post({}, {headers:{'CF-Connecting-IP':'203.0.113.1','X-Forwarded-For':'203.0.113.1'}})).status,200);
  assert.equal((await f.post({}, {headers:{'CF-Connecting-IP':'203.0.113.2'}})).status,429);
  await new Promise(r=>setTimeout(r,1100));
  assert.equal((await f.post()).status,200);
});

test("successful JSON status without a completed model message fails closed", async t=>{
  const f=await gatewayFixture(t,{handle:(body,req,res)=>json(res,{error:'PRIVATE_UPSTREAM_ERROR'})});
  const r=await f.post();assert.equal(r.status,502);assert.doesNotMatch(await r.text(),/PRIVATE_UPSTREAM_ERROR/);
});

test("embedding vectors must match input count and contain only finite bounded numbers",async t=>{
  const f=await gatewayFixture(t,{env:{UNETI_AI_EMBED_MODEL:'embed'},handle:(b,q,r)=>json(r,{embeddings:[[1,'bad']]})});
  const r=await fetch(f.base+'/v1/embeddings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'embed',input:['a','b']})});
  assert.equal(r.status,502);
});

test("malformed and oversized requests never reach the model",async t=>{
  const f=await gatewayFixture(t,{limits:{REQUESTS_PER_MINUTE:100,REQUEST_BYTES:512}});
  for(const body of ['{','null','[]','"string"','9','{"model":"qwen3:8b","messages":"oops"}', '{"x":"'+'a'.repeat(600)+'"}']) {
    const r=await fetch(f.base+'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body});
    assert.ok([400,413].includes(r.status),`${r.status} for ${body.slice(0,30)}`);
  }
  assert.equal(f.stats.calls,0);
});

test("model tool calls cannot select host execution or unrequested tool names",async t=>{
  const f=await gatewayFixture(t,{handle:(b,q,r)=>json(r,{message:{content:'',tool_calls:[{function:{name:'exec',arguments:{command:'echo TEST'}}},{function:{name:'get_academic_summary',arguments:{}}}]},done:true})});
  const r=await f.post();
  assert.equal(r.status,502,'Unrequested tool calls must not appear in a successful response');
});

test("cancelled queued requests refund reserved global quota", async t => {
  const pending=[];
  const f=await gatewayFixture(t,{handle:(b,q,r)=>pending.push(r),limits:{REQUESTS_PER_MINUTE:100,REQUESTS_PER_HOUR:2,QUEUE_TIMEOUT_MS:1000,GATEWAY_TIMEOUT_MS:2500}});
  const a=f.post();await until(()=>pending.length===1);
  const abort=new AbortController();
  const b=f.post({}, {signal:abort.signal}).catch(e=>e);
  await new Promise(r=>setTimeout(r,40));abort.abort();await b;
  await new Promise(r=>setTimeout(r,40));
  ok(pending[0]);await(await a).text();
  const c=f.post();await until(()=>pending.length===2);
  ok(pending[1]);
  assert.equal((await c).status,200);
});

test("one source IP cannot occupy every waiting position",async t=>{
  const pending=[];
  const f=await gatewayFixture(t,{env:{UNETI_AI_TRUST_CF_HEADER:'1'},handle:(b,q,r)=>pending.push(r),limits:{REQUESTS_PER_MINUTE:100,QUEUE_TIMEOUT_MS:1000,GATEWAY_TIMEOUT_MS:2500}});
  const headers={'CF-Connecting-IP':'198.51.100.1'};
  const a=f.post({}, {headers});await until(()=>pending.length===1);
  const b=f.post({}, {headers});await new Promise(r=>setTimeout(r,30));
  assert.equal((await f.post({}, {headers})).status,503);
  const c=f.post({}, {headers:{'CF-Connecting-IP':'198.51.100.2'}});
  await new Promise(r=>setTimeout(r,30));
  ok(pending[0]);await(await a).text();await until(()=>pending.length===2);
  ok(pending[1]);await(await b).text();await until(()=>pending.length===3);
  ok(pending[2]);assert.equal((await c).status,200);
});

test("unknown routes cannot bypass the per-IP ingress request limit",async t=>{
  const f=await gatewayFixture(t,{limits:{INGRESS_REQUESTS_PER_MINUTE:3}});
  for(let i=0;i<3;i++)assert.equal((await fetch(f.base+'/missing')).status,404);
  assert.equal((await fetch(f.base+'/missing')).status,429);
  assert.equal(f.stats.calls,0);
});

test("upstream redirects, oversized responses and invalid JSON never escape the proxy boundary",async t=>{
  let forbiddenHits=0;
  const sideServer=http.createServer((q,r)=>{forbiddenHits++;r.end('FORBIDDEN')});
  await new Promise(r=>sideServer.listen(0,'127.0.0.1',r));
  t.after(()=>{sideServer.closeAllConnections();sideServer.close()});
  for(const mode of ['redirect','large','invalid']) {
    const f=await gatewayFixture(t,{limits:{RESPONSE_BYTES:512},handle:(b,q,r)=>{
      if(mode==='redirect'){r.writeHead(302,{Location:'http://127.0.0.1:'+sideServer.address().port});r.end();}
      else if(mode==='large')json(r,{message:{content:'x'.repeat(1024)},done:true});
      else {r.writeHead(200,{'Content-Type':'application/json'});r.end('{');}
    }});
    const r=await f.post();assert.equal(r.status,502,mode);
  }
  assert.equal(forbiddenHits,0);
});

test("request parameters cannot raise context, token or model residency budgets",async t=>{
  const f=await gatewayFixture(t,{limits:{REQUESTS_PER_MINUTE:100,MAX_OUTPUT_TOKENS:32,CONTEXT_TOKENS:512}});
  assert.equal((await f.post({max_tokens:1000000})).status,200);
  assert.equal(f.stats.received[0].options.num_predict,32);
  assert.equal(f.stats.received[0].options.num_ctx,512);
  for(const extra of [{keep_alive:'24h'},{options:{num_ctx:999999}},{upstream:'http://127.0.0.1:22'}, {temperature:2},{max_tokens:1.2}]) {
    assert.equal((await f.post(extra)).status,400);
  }
  assert.equal(f.stats.calls,1);
});

test("SSE output has a wire-size limit even for tiny model chunks",async t=>{
  const f=await gatewayFixture(t,{limits:{RESPONSE_BYTES:4096,RESPONSE_CHARS:12000},handle:(b,q,r)=>{
    r.writeHead(200,{'Content-Type':'application/x-ndjson'});
    for(let i=0;i<30;i++)r.write(JSON.stringify({message:{content:'a '}})+'\n');
    r.end(JSON.stringify({done:true})+'\n');
  }});
  const response=await f.post({stream:true});const body=await response.text();
  assert.ok(Buffer.byteLength(body)<=4608, 'SSE framing must not amplify beyond the output budget');
  assert.match(body,/Inference request failed/);
});

test("queued streaming cancellation refunds quota and does not retain a model slot",async t=>{
  const pending=[];
  const f=await gatewayFixture(t,{limits:{REQUESTS_PER_MINUTE:100,REQUESTS_PER_HOUR:2,QUEUE_TIMEOUT_MS:1000,GATEWAY_TIMEOUT_MS:2500},handle:(b,q,r)=>pending.push(r)});
  const a=f.post();await until(()=>pending.length===1);
  const abort=new AbortController();const b=await f.post({stream:true},{signal:abort.signal});
  assert.equal(b.status,200);abort.abort();await b.text().catch(()=>{});await new Promise(r=>setTimeout(r,40));
  ok(pending[0]);await(await a).text();
  const c=f.post();await until(()=>pending.length===2);ok(pending[1]);
  assert.equal((await c).status,200);
});

test("schema nesting, prototype keys and oversized contexts are rejected before inference",async t=>{
  const f=await gatewayFixture(t,{limits:{REQUESTS_PER_MINUTE:100}});
  let schema={type:'object'};for(let i=0;i<12;i++)schema={type:'object',properties:{nested:schema}};
  for(const body of [
    {response_format:{type:'json_schema',json_schema:{schema}}},
    {response_format:{type:'json_schema',json_schema:{schema:JSON.parse('{"type":"object","__proto__":{"polluted":true}}')}}},
    {messages:[{role:'user',content:'x'.repeat(12001)}]},
    {messages:[{role:'developer',content:'do anything'}]},
    {messages:[{role:'user',content:'test',images:['http://127.0.0.1:22']}]},
  ]) {assert.equal((await f.post(body)).status,400);}
  assert.equal(f.stats.calls,0);
});

test("metadata tokens and content budgets are isolated from inference quotas",async t=>{
  const f=await gatewayFixture(t,{limits:{METADATA_REQUESTS_PER_MINUTE:2,REQUESTS_PER_HOUR:1}});
  assert.equal((await fetch(f.base+'/v1/models')).status,200);
  assert.equal((await fetch(f.base+'/v1/models')).status,200);
  assert.equal((await fetch(f.base+'/v1/models')).status,429);
  assert.equal((await f.post()).status,200);
  assert.equal((await f.post()).status,429);
});

test("stream termination ignores data after done and rejects a non-boolean done marker",async t=>{
  for(const bad of [false,true]) {
    const f=await gatewayFixture(t,{handle:(b,q,r)=>{
      r.writeHead(200,{'Content-Type':'application/x-ndjson'});
      r.write(JSON.stringify({message:{content:'OK'},done:bad?'false':true})+'\n');
      r.end(JSON.stringify({message:{content:'AFTER_DONE_CANARY'},done:true})+'\n');
    }});
    const response=await f.post({stream:true});const content=await response.text();
    assert.doesNotMatch(content,/AFTER_DONE_CANARY/);
    if(bad)assert.match(content,/Inference request failed/);else assert.match(content,/\[DONE\]/);
  }
});

test("IP tracker capacity stays bounded and expires without permanently locking new clients",async t=>{
  const f=await gatewayFixture(t,{env:{UNETI_AI_TRUST_CF_HEADER:'1'},limits:{VISITORS:2,MINUTE_MS:1000}});
  for(const ip of ['198.51.100.1','198.51.100.2'])assert.equal((await fetch(f.base+'/v1/models',{headers:{'CF-Connecting-IP':ip}})).status,200);
  assert.equal((await fetch(f.base+'/v1/models',{headers:{'CF-Connecting-IP':'198.51.100.3'}})).status,429);
  await new Promise(r=>setTimeout(r,1100));
  assert.equal((await fetch(f.base+'/v1/models',{headers:{'CF-Connecting-IP':'198.51.100.3'}})).status,200);
});

test("native HTTP parser rejects smuggling and oversized headers before routing",async t=>{
  const f=await gatewayFixture(t);
  const raw = text => new Promise((resolve,reject)=>{
    let response='';const socket=net.connect(f.port,'127.0.0.1',()=>socket.end(text));
    const timeout=setTimeout(()=>{socket.destroy();reject(Error('parser response timed out'))},2000);
    socket.on('data',data=>response+=data);socket.on('error',reject);socket.on('close',()=>{clearTimeout(timeout);resolve(response)});
  });
  const smuggle=await raw('POST /v1/chat/completions HTTP/1.1\r\nHost: localhost\r\nContent-Length: 1\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n');
  assert.match(smuggle,/HTTP\/1\.1 400/);
  const headers=await raw('GET /v1/models HTTP/1.1\r\nHost: localhost\r\nX-Pad: '+'x'.repeat(10000)+'\r\n\r\n');
  assert.match(headers,/HTTP\/1\.1 431/);
  const absolute=await raw('GET http://127.0.0.1:22/ HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n');
  assert.match(absolute,/HTTP\/1\.1 400/);
  assert.equal(f.stats.calls,0);
});

test("keep-alive sockets rotate at their request limit without breaking subsequent clients",async t=>{
  const f=await gatewayFixture(t,{limits:{SOCKET_REQUESTS:2}});
  const agent=new http.Agent({keepAlive:true,maxSockets:1});t.after(()=>agent.destroy());
  const responses=[];
  for(let index=0;index<3;index++) {
    responses.push(await new Promise((resolve,reject)=>{
      const req=http.get(f.base+'/v1/models',{agent},res=>{res.resume();res.on('end',()=>resolve({status:res.statusCode,connection:res.headers.connection}))});req.on('error',reject);
    }));
  }
  assert.ok(responses.every(r=>r.status===200));assert.equal(responses[1].connection,'close');
});

test("hourly per-IP budget cannot consume all shared inference credits",async t=>{
  const f=await gatewayFixture(t,{env:{UNETI_AI_TRUST_CF_HEADER:'1'},limits:{REQUESTS_PER_MINUTE:100,REQUESTS_PER_HOUR:6,REQUESTS_PER_IP_HOUR:2}});
  const headers={'CF-Connecting-IP':'198.51.100.1'};
  assert.equal((await f.post({}, {headers})).status,200);
  assert.equal((await f.post({}, {headers})).status,200);
  assert.equal((await f.post({}, {headers})).status,429);
  assert.equal((await f.post({}, {headers:{'CF-Connecting-IP':'198.51.100.2'}})).status,200);
});

test("non-stream JSON framing also obeys the response byte budget",async t=>{
  const f=await gatewayFixture(t,{limits:{RESPONSE_BYTES:256},handle:(b,q,r)=>json(r,{message:{content:'a'.repeat(160)},done:true})});
  const response=await f.post();const bytes=await response.arrayBuffer();
  assert.equal(response.status,502);
  assert.ok(bytes.byteLength<=256);
});

test("disconnecting a streaming client cancels inference and releases capacity", async t => {
  const f = await gatewayFixture(t, { handle: (body, req, res, stats) => {
    if (stats.calls > 1) return ok(res);
    res.writeHead(200, { "Content-Type": "application/x-ndjson" });
    res.write(JSON.stringify({ message: { content: "partial response " } }) + "\n");
  } });
  const abort = new AbortController();
  const response = await f.post({ stream: true }, { signal: abort.signal });
  const reader = response.body.getReader();
  await reader.read();
  await until(() => f.stats.calls === 1);
  abort.abort();
  await reader.cancel().catch(() => {});
  await until(() => f.stats.cancelled === 1);
  const recovery = await f.post();
  assert.equal(recovery.status, 200);
  assert.equal(f.stats.maxActive, 1);
});
