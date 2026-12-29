// Run after `npx wrangler deploy --dry-run --outdir .wrangler/smoke`.
// Uses real workerd + SQLite DO via Wrangler's bundled Miniflare, no Cloudflare account.
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const A='a'.repeat(40),B='b'.repeat(40),origin='http://localhost';
const script=readFileSync(process.argv[2]||'.wrangler/smoke/index.js','utf8');
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'two-layers',modules:true,script,durableObjects:{HUB:{className:'GameHub',useSQLite:true}},bindings:{SESSION_SECRET:A,ADMIN_TOKEN:B,PUBLIC_MATCHING:'false'},compatibilityDate:'2026-12-29'}]}));
const all=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function client(){
 const r=await mf.dispatchFetch(origin+'/api/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({adult:true})});
 assert.equal(r.status,200);
 const cookie=r.headers.get('set-cookie').split(';')[0];
 const res=await mf.dispatchFetch(origin+'/api/ws',{headers:{Origin:origin,Upgrade:'websocket',Cookie:cookie}});
 assert.equal(res.status,101);
 const ws=res.webSocket;assert(ws);
 const messages=[];ws.addEventListener('message',e=>messages.push(JSON.parse(e.data)));ws.accept();all.push(ws);
 const take=async(type,pred=()=>true)=>{const end=Date.now()+5000;while(Date.now()<end){const i=messages.findIndex(m=>m.type===type&&pred(m));if(i!==-1)return messages.splice(i,1)[0];await sleep(20)}throw Error('timeout '+type+' received '+JSON.stringify(messages))};
 const send=m=>ws.send(JSON.stringify(m));
 await take('hello');return {ws,messages,take,send};
}
async function admin(path,method='GET',body){
 const r=await mf.dispatchFetch(origin+'/api/admin/'+path,{method,headers:{Authorization:'Bearer '+B,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal(r.status,200);return r.json();
}
const stroke=[{t:'p',c:'#a93429',w:12,p:[[.1,.3],[.4,.6]]}];
try{
 const a=await client(),b=await client();
 a.send({type:'create'});const {code}=await a.take('room');b.send({type:'join',code});
 const x=await a.take('round'),y=await b.take('round');
 assert.equal(x.roundId,y.roundId);assert.notEqual(x.role,y.role);assert.equal(x.deadline-x.startAt,25000);
 assert.equal(x.templateId,undefined);assert.equal(x.add,undefined);
 await sleep(Math.max(0,x.startAt-Date.now())+100);
 a.send({type:'submit',roundId:x.roundId,drawing:stroke});await a.take('submitted');assert(!b.messages.some(m=>m.type==='reveal'));
 b.send({type:'submit',roundId:x.roundId,drawing:[]});const ar=await a.take('reveal'),br=await b.take('reveal');assert.deepEqual(ar.base,br.base);assert.deepEqual(ar.add,br.add);
 a.send({type:'reaction',roundId:x.roundId,value:'好き'});assert.equal((await b.take('reaction')).value,'好き');
 a.send({type:'again',roundId:x.roundId});await a.take('again_wait');b.send({type:'again',roundId:x.roundId});
 const ax=await a.take('round'),bx=await b.take('round');assert.notEqual(ax.roundId,x.roundId);assert.notEqual(ax.role,x.role);assert.equal(ax.roundId,bx.roundId);
 a.send({type:'submit',roundId:x.roundId,drawing:stroke});assert.equal((await a.take('error')).code,'stale');
 b.ws.close(1000,'test disconnect');await a.take('ended');
 console.log('PASS: real code room, privacy, exact deadline, submitted, reaction, role swap, stale round, disconnect');
 await admin('mode','POST',{mode:'open'});
 const c=await client(),d=await client();
 c.send({type:'queue'});assert.equal((await c.take('queue')).waiting,1);d.send({type:'queue'});
 const cr=await c.take('round'),dr=await d.take('round');assert.equal(cr.roundId,dr.roundId);
 await sleep(Math.max(0,cr.startAt-Date.now())+100);
 c.send({type:'submit',roundId:cr.roundId,drawing:[]});await c.take('submitted');
 d.send({type:'submit',roundId:cr.roundId,drawing:stroke});await c.take('reveal');await d.take('reveal');
 d.send({type:'next',roundId:cr.roundId});await d.take('queue');assert.equal((await c.take('ended')).keepResult,true);
 c.send({type:'report',roundId:cr.roundId,reason:'inappropriate'});await c.take('reported');
 const rr=await admin('reports');assert.equal(rr.reports.length,1);const report=await admin('report?id='+encodeURIComponent(rr.reports[0].id));assert.deepEqual(report.drawing,stroke);
 c.send({type:'queue'});await c.take('queue');await sleep(100);assert.equal((await admin('status')).waiting,2);
 await admin('mode','POST',{mode:'closed'});await c.take('ended');await d.take('ended');assert.equal((await admin('status')).waiting,0);
 console.log('PASS: real public queue, report after peer leaves, evidence, block, admin stop');
} finally {
 for(const ws of all)try{ws.close(1000,'test done')}catch{}
 await mf.dispose();
}
