import { TEMPLATES } from './templates.js';
import { ROUND_MS, GRACE_MS, REACTIONS, REASONS, MODES, parseMessage, validateDrawing, pairKey, randomCode, codePattern, sidPattern } from './protocol.js';

const MAX_ROOMS=40, MAX_QUEUE=100, MAX_CONNECTIONS=160, MAX_FINISHED=40, MAX_RECENT=200;
const ROOM_WAIT_MS=10*60*1000, QUEUE_MS=10*60*1000, RESULT_MS=60*1000;
const BLOCK_MS=30*86400000, REPORT_MS=7*86400000, RECENT_MS=60*1000;
const templateMap=new Map(TEMPLATES.map(t=>[t.id,t]));
const drawKey=(room,sid)=>`draw:${room.id}:${room.roundId}:${sid}`;
const json=(v,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const now=()=>Date.now();

// One hub intentionally serializes every match and state transition. Metadata is
// persisted before notifications; drawings are separate keys, never in a lobby message.
export class GameHub {
  constructor(ctx,env) {
    this.ctx=ctx; this.env=env; this.store=ctx.storage; this.serial=Promise.resolve();
    this.state={mode:env.PUBLIC_MATCHING==='true'?'open':'invite-only',queue:[],rooms:{},recent:{},finished:{},retentionAt:null};
    this.blocks=new Map(); this.bans=new Map();
    ctx.blockConcurrencyWhile(async()=>{
      const saved=await this.store.get('state:v1');
      if(saved) this.state={...this.state,...saved};
      this.blocks=await this.store.list({prefix:'block:'});
      this.bans=await this.store.list({prefix:'ban:'});
    });
  }
  run(fn){const p=this.serial.then(fn);this.serial=p.catch(e=>console.error('hub action failed',String(e)));return p;}
  sockets(sid){return (sid?this.ctx.getWebSockets(sid):this.ctx.getWebSockets()).filter(w=>w.readyState===1)}
  socket(sid){return this.sockets(sid)[0]}
  send(sid,data){const w=this.socket(sid);if(w)try{w.send(JSON.stringify({...data,serverNow:now()}))}catch{}}
  sendError(sid,code,message){this.send(sid,{type:'error',code,message})}
  roomOf(sid){return Object.values(this.state.rooms).find(r=>r.players.includes(sid));}
  active(sid){return !!this.socket(sid)}
  blocked(a,b){return (this.blocks.get('block:'+pairKey(a,b))||0)>now()}
  banned(sid){return (this.bans.get('ban:'+sid)||0)>now()}
  canPair(a,b){return a!==b&&!this.blocked(a,b)&&!this.banned(a)&&!this.banned(b)&&(this.state.recent[pairKey(a,b)]||0)<=now()}
  unqueue(sid){this.state.queue=this.state.queue.filter(q=>q.sid!==sid)}
  async commit(){await this.store.put('state:v1',this.state);await this.schedule();}
  async schedule(){let next=Infinity;for(const q of this.state.queue)next=Math.min(next,q.until);for(const r of [...Object.values(this.state.rooms),...Object.values(this.state.finished)])next=Math.min(next,r.until);for(const t of Object.values(this.state.recent))next=Math.min(next,t);if(this.state.retentionAt)next=Math.min(next,this.state.retentionAt);const current=await this.store.getAlarm();if(next<Infinity){const when=Math.max(now()+100,next);if(current===null||Math.abs(current-when)>50)await this.store.setAlarm(when)}else if(current!==null){await this.store.deleteAlarm()}}
  queueStatus(){const count=this.state.queue.length;for(const q of this.state.queue)this.send(q.sid,{type:'queue',waiting:count});}
  async fetch(req){return this.run(async()=>{
    const u=new URL(req.url);
    if(u.pathname==='/internal/ws'){
      const sid=req.headers.get('x-tl-session');if(!sid||!sidPattern.test(sid)||req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'unauthorized'},401);
      if(this.banned(sid))return json({error:'利用が制限されています'},403);
      if(this.sockets().length>=MAX_CONNECTIONS&&!this.active(sid))return json({error:'現在混み合っています'},503);
      // A second tab replaces the first connection; never creates a second player.
      for(const w of this.sockets(sid)){try{w.close(4001,'replaced')}catch{}}
      await this.cleanupSid(sid,'接続が切り替わりました');
      const pair=new WebSocketPair(),client=pair[0],server=pair[1];
      this.ctx.acceptWebSocket(server,[sid]);server.serializeAttachment({sid,at:now(),count:0});
      this.send(sid,{type:'hello',mode:this.state.mode});
      return new Response(null,{status:101,webSocket:client});
    }
    if(u.pathname==='/internal/admin/status')return json({mode:this.state.mode,waiting:this.state.queue.length,rooms:Object.keys(this.state.rooms).length,connections:this.sockets().length});
    if(u.pathname==='/internal/admin/mode'&&req.method==='POST'){
      const body=await req.json();if(!MODES.includes(body.mode))return json({error:'invalid mode'},400);
      this.state.mode=body.mode;
      if(body.mode!=='open'){for(const q of this.state.queue)this.send(q.sid,{type:'ended',reason:'現在、公開マッチングを停止しています',public:true});this.state.queue=[];}
      if(body.mode==='closed'){for(const r of Object.values(this.state.rooms))await this.endRoom(r,'現在、オンライン対戦を停止しています');for(const r of Object.values(this.state.finished))await this.expireFinished(r,'現在、オンライン対戦を停止しています');}
      await this.commit();return json({mode:this.state.mode});
    }
    if(u.pathname==='/internal/admin/reports'){
      const items=await this.store.list({prefix:'report:',reverse:true,limit:50});const reports=[];for(const [key,r] of items){if(r.expiresAt<=now()){await this.store.delete(key);continue;}const {drawing,...meta}=r;reports.push({...meta,hasDrawing:!!drawing});}return json({reports});
    }
    if(u.pathname==='/internal/admin/report'){
      const id=u.searchParams.get('id')||'';if(!/^\d{13}:[0-9a-f-]{36}$/.test(id))return json({error:'invalid id'},400);const key='report:'+id;const r=await this.store.get(key);if(!r||r.expiresAt<=now())return json({error:'not found'},404);if(req.method==='DELETE'){await this.store.delete(key);return json({ok:true})}return json(r);
    }
    if(u.pathname==='/internal/admin/ban'&&req.method==='POST'){
      const b=await req.json();if(!sidPattern.test(b.sid||'')||!Number.isInteger(b.hours)||b.hours<0||b.hours>720)return json({error:'invalid ban'},400);const key='ban:'+b.sid;if(b.hours===0){this.bans.delete(key);await this.store.delete(key)}else{const until=now()+b.hours*3600000;this.bans.set(key,until);await this.store.put(key,until);this.markRetention();await this.cleanupSid(b.sid,'利用が制限されています');for(const w of this.sockets(b.sid))try{w.close(4003,'restricted')}catch{}}await this.commit();return json({ok:true});
    }
    return json({error:'not found'},404);
  })}
  async webSocketMessage(ws,raw){return this.run(async()=>{
    const a=ws.deserializeAttachment();if(!a||!sidPattern.test(a.sid)||this.banned(a.sid)||this.socket(a.sid)!==ws)return;
    const sid=a.sid;const t=now();if(t-a.at>10000){a.at=t;a.count=0}a.count++;ws.serializeAttachment(a);if(a.count>30){this.sendError(sid,'rate','操作が多すぎます。少し待ってください');if(a.count>60)try{ws.close(4008,'rate')}catch{}return;}
    let m;try{m=parseMessage(raw)}catch(e){this.sendError(sid,'invalid','送信データを確認してください');return}
    try{await this.handle(sid,m)}catch(e){this.sendError(sid,'invalid',e instanceof Error?e.message:'操作できませんでした')}
  })}
  async webSocketClose(ws){return this.run(async()=>{const a=ws.deserializeAttachment();if(!a)return;try{ws.close()}catch{};if(!this.active(a.sid))await this.cleanupSid(a.sid,'相手との接続が切れました')})}
  async webSocketError(ws){return this.webSocketClose(ws)}
  async cleanupSid(sid,reason){const q=this.state.queue.some(x=>x.sid===sid);this.unqueue(sid);const r=this.roomOf(sid);if(r)await this.endRoom(r,reason,sid,true);if(q||r){await this.commit();this.queueStatus();}}
  async handle(sid,m){
    if(m.type==='ping'){this.send(sid,{type:'pong',nonce:typeof m.nonce==='number'?m.nonce:0});return;}
    if(m.type==='leave'){await this.cleanupSid(sid,'相手が退出しました');this.send(sid,{type:'left'});return;}
    if(['create','join','queue'].includes(m.type)){
      if(this.state.mode==='closed')return this.sendError(sid,'closed','現在、オンライン対戦を停止しています');
      if(this.roomOf(sid)||this.state.queue.some(q=>q.sid===sid))return this.sendError(sid,'busy','すでに待機中です');
      if(m.type==='create'){
        if(Object.keys(this.state.rooms).length>=MAX_ROOMS)return this.sendError(sid,'full','現在混み合っています');
        let code;do{code=randomCode()}while(Object.values(this.state.rooms).some(r=>r.code===code));
        const r={id:crypto.randomUUID(),kind:'code',code,players:[sid],phase:'waiting',until:now()+ROOM_WAIT_MS};this.state.rooms[r.id]=r;await this.commit();this.send(sid,{type:'room',code,players:1});return;
      }
      if(m.type==='join'){
        const code=(typeof m.code==='string'?m.code:'').toUpperCase();if(!codePattern.test(code))return this.sendError(sid,'room','部屋コードを確認してください');
        const r=Object.values(this.state.rooms).find(x=>x.code===code&&x.phase==='waiting'&&x.until>now());if(!r||!this.active(r.players[0]))return this.sendError(sid,'room','参加できる部屋が見つかりません');
        if(r.players[0]===sid||this.blocked(r.players[0],sid)||this.banned(r.players[0]))return this.sendError(sid,'room','この部屋には参加できません');r.players.push(sid);await this.startRound(r);return;
      }
      if(this.state.mode!=='open')return this.sendError(sid,'paused','現在、公開マッチングを停止しています');
      if(this.state.queue.length>=MAX_QUEUE)return this.sendError(sid,'full','現在混み合っています');
      this.state.queue.push({sid,until:now()+QUEUE_MS});await this.commit();this.send(sid,{type:'queue',waiting:this.state.queue.length});await this.match();return;
    }
    const current=this.roomOf(sid);
    const old=typeof m.roundId==='string'&&Object.hasOwn(this.state.finished,m.roundId)?this.state.finished[m.roundId]:null;
    const detached=m.type==='report'&&old&&old.players.includes(sid)&&old.until>now();
    const r=detached?old:current;if(!r||typeof m.roundId!=='string'||r.roundId!==m.roundId)return this.sendError(sid,'stale','このラウンドは終了しています');
    if(m.type==='submit'){
      if(r.phase!=='drawing'||r.until<now()||now()<r.startAt-100)return this.sendError(sid,'late','提出時間が終了しました');
      if(r.submitted.includes(sid)){this.send(sid,{type:'submitted',roundId:r.roundId});return;}
      const drawing=validateDrawing(m.drawing);await this.store.put(drawKey(r,sid),JSON.stringify(drawing));r.submitted.push(sid);
      if(r.submitted.length===2){await this.reveal(r)}else{await this.commit();this.send(sid,{type:'submitted',roundId:r.roundId})}return;
    }
    if(m.type==='report'){
      if(!REASONS.includes(m.reason))return this.sendError(sid,'reason','通報理由を選んでください');
      const other=r.players.find(x=>x!==sid);if(!other)return this.sendError(sid,'report','通報相手がいません');
      const id=`${now()}:${crypto.randomUUID()}`,key='block:'+pairKey(sid,other),until=now()+BLOCK_MS;
      const evidence=r.phase==='result'?await this.store.get(drawKey(r,other)):null;
      const report={id,at:now(),expiresAt:now()+REPORT_MS,reason:m.reason,reporter:sid,reported:other,roundId:r.roundId,templateId:r.templateId,role:r.base===other?'base':'add',drawing:evidence?JSON.parse(evidence):null};
      await this.store.put('report:'+id,report);await this.store.put(key,until);this.blocks.set(key,until);
      this.markRetention();
      if(detached){await this.expireFinished(r,'対戦を終了しました',sid);}
      else await this.endRoom(r,'相手が退出しました',sid);
      await this.commit();this.send(sid,{type:'reported'});return;
    }
    if(r.phase!=='result')return this.sendError(sid,'phase','合体が終わってから操作してください');
    if(m.type==='reaction'){
      if(!REACTIONS.includes(m.value))return this.sendError(sid,'reaction','感想を確認してください');
      if(r.reactions[sid])return; r.reactions[sid]=m.value;await this.commit();const other=r.players.find(x=>x!==sid);this.send(other,{type:'reaction',roundId:r.roundId,value:m.value});return;
    }
    if(m.type==='again'){
      if(r.kind==='public'&&this.state.mode!=='open')return this.sendError(sid,'paused','現在、公開マッチングを停止しています');
      if(!r.again.includes(sid))r.again.push(sid);
      if(r.again.length===2&&r.players.every(x=>this.active(x))){const old=r.roundId;await this.deleteDraws(r,old);r.base=r.players.find(x=>x!==r.base);await this.startRound(r,true)}else{await this.commit();this.send(sid,{type:'again_wait',roundId:r.roundId});this.send(r.players.find(x=>x!==sid),{type:'again_offer',roundId:r.roundId})}return;
    }
    if(m.type==='next'){
      const isPublic=r.kind==='public';await this.endRoom(r,'相手が次の相手を探しています',sid,true);
      if(isPublic&&this.state.mode==='open'&&this.state.queue.length<MAX_QUEUE){this.state.queue.push({sid,until:now()+QUEUE_MS});await this.commit();this.send(sid,{type:'queue',waiting:this.state.queue.length});await this.match()}else{await this.commit();this.send(sid,{type:'ended',reason:'対戦を終了しました',public:isPublic});}return;
    }
    this.sendError(sid,'unknown','操作を確認してください');
  }
  async match(){
    this.state.queue=this.state.queue.filter(q=>q.until>now()&&this.active(q.sid)&&!this.banned(q.sid));
    if(this.state.mode==='open')while(Object.keys(this.state.rooms).length<MAX_ROOMS){let pair=null;const a=this.state.queue;for(let i=0;i<a.length&&!pair;i++)for(let j=i+1;j<a.length;j++)if(this.canPair(a[i].sid,a[j].sid)){pair=[a[i].sid,a[j].sid];break}if(!pair)break;for(const p of pair)this.unqueue(p);const r={id:crypto.randomUUID(),kind:'public',players:pair};this.state.rooms[r.id]=r;await this.startRound(r)}
    await this.commit();this.queueStatus();
  }
  async startRound(r,keepRole=false){
    const choices=TEMPLATES.filter(t=>t.id!==r.templateId);const pick=choices[crypto.getRandomValues(new Uint32Array(1))[0]%choices.length];
    if(!keepRole)r.base=r.players[crypto.getRandomValues(new Uint8Array(1))[0]%2];
    r.templateId=pick.id;r.roundId=crypto.randomUUID();r.phase='drawing';r.startAt=now()+1000;r.deadline=r.startAt+ROUND_MS;r.until=r.deadline+GRACE_MS;r.submitted=[];r.again=[];r.reactions={};await this.commit();
    for(const sid of r.players){const role=sid===r.base?'base':'add';this.send(sid,{type:'round',roundId:r.roundId,role,spec:pick[role],startAt:r.startAt,deadline:r.deadline,public:r.kind==='public'});}
  }
  async reveal(r){
    const a=await this.store.get(drawKey(r,r.base)),other=r.players.find(x=>x!==r.base),b=await this.store.get(drawKey(r,other));
    if(a===undefined||b===undefined){await this.endRoom(r,'提出された絵を読み込めませんでした');await this.commit();return;}
    r.phase='result';r.until=now()+RESULT_MS;await this.commit();
    for(const sid of r.players)this.send(sid,{type:'reveal',roundId:r.roundId,templateId:r.templateId,base:JSON.parse(a),add:JSON.parse(b),public:r.kind==='public'});
  }
  async deleteDraws(r,id=r.roundId){if(id)await this.store.delete(r.players.map(p=>`draw:${r.id}:${id}:${p}`));}
  async expireFinished(r,reason='結果の表示時間が終了しました',except){
    delete this.state.finished[r.roundId];await this.deleteDraws(r);
    for(const sid of r.players)if(sid!==except)this.send(sid,{type:'result_expired',roundId:r.roundId,reason});
  }
  async endRoom(r,reason,except,retain=false){
    if(r.kind==='public'&&r.players.length===2){this.state.recent[pairKey(...r.players)]=now()+RECENT_MS;const entries=Object.entries(this.state.recent);if(entries.length>MAX_RECENT)delete this.state.recent[entries.sort((a,b)=>a[1]-b[1])[0][0]];}
    delete this.state.rooms[r.id];
    const keepResult=retain&&r.phase==='result'&&r.until>now();
    if(keepResult){this.state.finished[r.roundId]=r;const all=Object.values(this.state.finished);if(all.length>MAX_FINISHED)await this.expireFinished(all.sort((a,b)=>a.until-b.until)[0]);}
    else await this.deleteDraws(r);
    await this.commit();
    for(const sid of r.players)if(sid!==except)this.send(sid,{type:'ended',reason,public:r.kind==='public',keepResult});
  }
  markRetention(){const n=now()+86400000;if(!this.state.retentionAt||this.state.retentionAt>n)this.state.retentionAt=n;}
  async alarm(){return this.run(async()=>{
    const t=now();for(const q of [...this.state.queue])if(q.until<=t||!this.active(q.sid)){this.unqueue(q.sid);this.send(q.sid,{type:'ended',reason:'待機時間が終了しました',public:true})}
    for(const r of Object.values(this.state.rooms))if(r.until<=t||r.players.some(s=>!this.active(s)))await this.endRoom(r,r.phase==='drawing'?'相手の提出が確認できませんでした':r.phase==='waiting'?'部屋の待機時間が終了しました':'対戦を終了しました',undefined,true);
    for(const r of Object.values(this.state.finished))if(r.until<=t)await this.expireFinished(r);
    for(const [k,v] of Object.entries(this.state.recent))if(v<=t)delete this.state.recent[k];
    if(this.state.retentionAt&&this.state.retentionAt<=t){
      this.state.retentionAt=null;
      for(const map of [this.blocks,this.bans])for(const [k,v] of map)if(v<=t){map.delete(k);await this.store.delete(k)}
      const reports=await this.store.list({prefix:'report:',limit:100});let retained=false;for(const [k,v] of reports){if(v.expiresAt<=t)await this.store.delete(k);else retained=true;}
      if(reports.size===100&&!retained)this.state.retentionAt=t+60000;
      else if(retained||reports.size===100||this.blocks.size||this.bans.size)this.markRetention();
    }
    await this.match();
  })}
}
