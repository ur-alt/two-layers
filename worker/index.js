import {randomId,sidPattern} from './protocol.js';
export {GameHub} from './hub.js';
const COOKIE='tl_session';
const enc=new TextEncoder();
const json=(v,status=200,headers={})=>Response.json(v,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}});
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
function constantTime(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function sign(id,secret){const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(id)));}
async function identity(req,secret){if(!secret||secret.length<32)return null;const v=req.headers.get('Cookie')?.split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';const [id,sig,extra]=v.split('.');if(extra!==undefined||!sidPattern.test(id||'')||!sidPattern.test(sig||''))return null;return constantTime(sig,await sign(id,secret))?id:null}
function sameOrigin(req){return req.headers.get('Origin')===new URL(req.url).origin;}
function hub(env){return env.HUB.get(env.HUB.idFromName('two-layers-hub-v1'));}
async function smallJson(req){const n=Number(req.headers.get('Content-Length')||0);if(n>2048)throw Error('too large');const reader=req.body?.getReader();if(!reader)throw Error('missing body');let total=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>2048){await reader.cancel();throw Error('too large')}parts.push(value)}const all=new Uint8Array(total);let i=0;for(const p of parts){all.set(p,i);i+=p.length}return JSON.parse(new TextDecoder().decode(all));}
export default {async fetch(req,env){
  const u=new URL(req.url),path=u.pathname;
  if(!path.startsWith('/api/'))return env.ASSETS.fetch(req);
  if(path==='/api/session'&&req.method==='POST'){
    if(!sameOrigin(req))return json({error:'許可されていない接続です'},403);
    if(!env.SESSION_SECRET||env.SESSION_SECRET.length<32)return json({error:'オンライン対戦は準備中です'},503);
    let body;try{body=await smallJson(req)}catch{return json({error:'入力を確認してください'},400)}
    if(body?.adult!==true)return json({error:'18歳以上の自己申告が必要です'},400);
    const id=await identity(req,env.SESSION_SECRET)||randomId(),sig=await sign(id,env.SESSION_SECRET);
    return json({ok:true},200,{'Set-Cookie':`${COOKIE}=${id}.${sig}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${u.protocol==='https:'?'; Secure':''}`});
  }
  if(path==='/api/ws'){
    if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'WebSocket required'},426);
    if(!sameOrigin(req))return json({error:'forbidden'},403);
    const sid=await identity(req,env.SESSION_SECRET);if(!sid)return json({error:'session required'},401);
    const h=new Headers(req.headers);h.delete('Cookie');h.delete('Authorization');h.set('x-tl-session',sid);
    return hub(env).fetch(new Request('https://hub.internal/internal/ws',{method:'GET',headers:h}));
  }
  if(path.startsWith('/api/admin/')){
    if(!env.ADMIN_TOKEN||env.ADMIN_TOKEN.length<32||!constantTime(req.headers.get('Authorization')||'',`Bearer ${env.ADMIN_TOKEN}`))return json({error:'unauthorized'},401);
    if(!['GET','POST','DELETE'].includes(req.method))return json({error:'method'},405);
    const suffix=path.slice('/api/admin/'.length);if(!['status','mode','reports','report','ban'].includes(suffix))return json({error:'not found'},404);
    let body;if(req.method==='POST')try{body=JSON.stringify(await smallJson(req))}catch{return json({error:'invalid body'},400)}
    return hub(env).fetch(new Request('https://hub.internal/internal/admin/'+suffix+u.search,{method:req.method,headers:{'Content-Type':'application/json'},...(body?{body}:{})}));
  }
  return json({error:'not found'},404);
}};
