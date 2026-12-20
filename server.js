// KOA online — server permainan.
// Menyajikan halaman dari folder public/ dan menjalankan meja lewat WebSocket di /ws.
// Semua aturan dijalankan di sini; tiap pemain hanya menerima kartu yang boleh ia lihat.
'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {WebSocketServer}=require('ws');
const KoaCore=require('./public/core.js');

const PORT=process.env.PORT||3000;
const PUB=path.join(__dirname,'public');
const BOTN=['Pak Datuk','Bang Jun','Uni Sari','Mak Itam'];
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.webp':'image/webp','.png':'image/png','.ico':'image/x-icon','.json':'application/json'};

/* ---------- halaman ---------- */
const server=http.createServer((req,res)=>{
  let p=decodeURIComponent((req.url||'/').split('?')[0]);
  if(p==='/healthz'){res.writeHead(200,{'content-type':'text/plain'});return res.end('ok')}
  if(p==='/')p='/index.html';
  const file=path.normalize(path.join(PUB,p));
  if(!file.startsWith(PUB+path.sep)){res.writeHead(403);return res.end()}
  fs.readFile(file,(err,data)=>{
    if(err){res.writeHead(404,{'content-type':'text/plain'});return res.end('Tidak ditemukan')}
    res.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream','cache-control':p.startsWith('/cards/')?'public, max-age=604800':'no-cache'});
    res.end(data);
  });
});

/* ---------- pemain dan meja ---------- */
const users=new Map();   // token rahasia -> {id, name, ws, code}
const rooms=new Map();   // kode meja -> meja
const rid=n=>crypto.randomBytes(n).toString('hex');
const cleanName=v=>String(v??'').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g,'').trim().slice(0,16)||'Pemain';
const send=(ws,m)=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify(m))};
const byId=id=>{for(const u of users.values())if(u.id===id)return u;return null};

function newCode(){
  const A='abcdefghjkmnpqrstuvwxyz23456789';
  for(;;){const c='koa-'+Array.from({length:4},()=>A[crypto.randomInt(A.length)]).join('');if(!rooms.has(c))return c}
}
function makeRoom(host){
  const room={code:newCode(),host:host.id,members:new Set([host.id]),seats:[host.id,null,null,null],started:false,game:null,touched:Date.now()};
  room.game=KoaCore.createGame({later:(f,ms)=>setTimeout(()=>{if(rooms.get(room.code)===room)f()},ms),onChange:()=>pushState(room)});
  rooms.set(room.code,room);
  return room;
}
function lobbyMsg(room,u){
  const pub=id=>{const x=byId(id);return x?{id:x.id,name:x.name,online:!!x.ws}:null};
  return {t:'lobby',code:room.code,hostId:room.host,you:u.id,started:room.started,
    seats:room.seats.map(pub),members:[...room.members].map(pub).filter(Boolean)};
}
function pushLobby(room){for(const id of room.members){const u=byId(id);if(u)send(u.ws,lobbyMsg(room,u))}}
function pushState(room){
  if(!room.started)return;
  room.touched=Date.now();
  for(const id of room.members){
    const u=byId(id);if(!u||!u.ws)continue;
    const seat=room.game.S.ctrl?room.seats.indexOf(id):-1;
    send(u.ws,{t:'state',seat,s:room.game.viewFor(seat)});
  }
}
function leaveRoom(u){
  const room=rooms.get(u.code);u.code=null;
  if(!room)return;
  room.members.delete(u.id);
  const seat=room.seats.indexOf(u.id);
  if(!room.started){if(seat>=0)room.seats[seat]=null}
  else if(seat>=0){room.seats[seat]=null;room.game.setCtrl(seat,'b',cleanName(room.game.S.names[seat]).slice(0,10)+' (bot)')}
  if(room.host===u.id){const next=[...room.members].find(id=>byId(id)?.ws);if(next)room.host=next}
  if(!room.members.size){rooms.delete(room.code);return}
  if(!room.started&&seat===0){
    // tuan rumah pindah: kursi 1 selalu milik tuan rumah sebelum mulai
    const hs=room.seats.indexOf(room.host);if(hs>0)room.seats[hs]=null;room.seats[0]=room.host;
  }
  pushLobby(room);
}
function joinRoom(u,room){
  if(u.code&&u.code!==room.code)leaveRoom(u);
  u.code=room.code;room.members.add(u.id);room.touched=Date.now();
  if(!room.started&&!room.seats.includes(u.id)){const f=[2,1,3].find(i=>!room.seats[i]);if(f!=null)room.seats[f]=u.id}
  const seat=room.seats.indexOf(u.id);
  if(room.started&&seat>=0)room.game.setAway(seat,false);
  pushLobby(room);
  if(room.started){const s=room.seats.indexOf(u.id);send(u.ws,{t:'state',seat:s,s:room.game.viewFor(s)})}
}

/* ---------- pesan dari pemain ---------- */
function onMessage(u,m){
  const room=u.code&&rooms.get(u.code);
  const isHost=room&&room.host===u.id;
  const seat=room?room.seats.indexOf(u.id):-1;
  switch(m.t){
    case 'name':{
      u.name=cleanName(m.name);
      if(room){if(!room.started)pushLobby(room)}
      return;
    }
    case 'create':{
      if(u.code)leaveRoom(u);
      const r=makeRoom(u);u.code=r.code;pushLobby(r);return;
    }
    case 'join':{
      let c=String(m.code||'').toLowerCase().trim();if(c&&!c.startsWith('koa-'))c='koa-'+c;
      const r=rooms.get(c);
      if(!r)return send(u.ws,{t:'error',where:'menu',msg:'Meja '+c.slice(0,12)+' tidak ditemukan. Periksa kodenya, atau minta temanmu membuat meja baru.'});
      return joinRoom(u,r);
    }
    case 'leave':{if(room)leaveRoom(u);return send(u.ws,{t:'left'})}
    case 'seat':{
      if(!isHost||room.started)return;
      const i=m.seat|0;if(i<1||i>3)return;
      const id=m.id&&room.members.has(m.id)?m.id:null;
      room.seats=room.seats.map((s,j)=>j!==i&&s===id?null:s);room.seats[i]=id;
      if(id===room.host){room.seats[i]=null}
      return pushLobby(room);
    }
    case 'start':{
      if(!isHost||room.started)return;
      room.started=true;
      room.game.newMatch({names:room.seats.map((id,i)=>id?byId(id)?.name||'Pemain':BOTN[i]),ctrl:room.seats.map(id=>id?'h':'b')});
      room.seats.forEach((id,i)=>{if(id&&!byId(id)?.ws)room.game.setAway(i,true)});
      return pushLobby(room);
    }
    case 'act':{
      if(!room||!room.started||seat<0)return;
      const k=Number.isInteger(m.k)?m.k:-1;
      if(!['deck','take','buang'].includes(m.a))return;
      if(!room.game.applyAct(seat,m.a,k))send(u.ws,{t:'state',seat,s:room.game.viewFor(seat)});
      return;
    }
    case 'next':case 'newmatch':{
      if(!room||!room.started||seat<0)return;
      const S=room.game.S;if(S.phase!=='end')return;
      if(m.t==='next'&&!S.result?.match)room.game.newRound();
      if(m.t==='newmatch'&&S.result?.match)room.game.newMatch({names:S.names,ctrl:S.ctrl});
      return;
    }
    case 'tobot':{
      if(!room||!room.started)return;
      const hostOnline=!!byId(room.host)?.ws;
      if(!(isHost||(!hostOnline&&seat>=0)))return;
      const p=m.seat|0;if(p<0||p>3||!room.seats[p]||byId(room.seats[p])?.ws)return;
      room.seats[p]=null;room.game.setCtrl(p,'b',cleanName(room.game.S.names[p]).slice(0,10)+' (bot)');
      return pushLobby(room);
    }
  }
}

/* ---------- WebSocket ---------- */
const wss=new WebSocketServer({server,path:'/ws',maxPayload:2048});
wss.on('connection',ws=>{
  let u=null,count=0,windowStart=Date.now();
  ws.on('message',raw=>{
    // batas sederhana: paling banyak 40 pesan per detik per koneksi
    const now=Date.now();if(now-windowStart>1000){windowStart=now;count=0}
    if(++count>40)return;
    let m;try{m=JSON.parse(raw)}catch(e){return}
    if(!m||typeof m!=='object')return;
    if(!u){
      if(m.t!=='hello')return;
      const tok=typeof m.token==='string'&&/^[0-9a-f]{32}$/.test(m.token)?m.token:null;
      u=tok&&users.get(tok);
      if(u){if(u.ws&&u.ws!==ws)try{u.ws.close()}catch(e){}}
      else{const t=tok||rid(16);u={id:rid(6),name:'Pemain',ws:null,code:null};users.set(t,u);m.token=t}
      u.ws=ws;u.name=cleanName(m.name||u.name);
      send(ws,{t:'welcome',token:m.token,id:u.id});
      const room=u.code&&rooms.get(u.code);
      if(room)joinRoom(u,room);else u.code=null;
      return;
    }
    try{onMessage(u,m)}catch(e){console.error('pesan gagal',e)}
  });
  ws.on('close',()=>{
    if(!u||u.ws!==ws)return;
    u.ws=null;
    const room=u.code&&rooms.get(u.code);
    if(!room)return;
    const seat=room.seats.indexOf(u.id);
    if(room.started&&seat>=0)room.game.setAway(seat,true);
    if(room.host===u.id){const next=[...room.members].find(id=>byId(id)?.ws);if(next&&!room.started){room.host=next;const hs=room.seats.indexOf(next);if(hs>0)room.seats[hs]=null;room.seats[0]=next}}
    pushLobby(room);
  });
});
// sambungan yang diam diputus, meja kosong dibersihkan
setInterval(()=>{
  for(const ws of wss.clients){if(ws.alive===false){ws.terminate();continue}ws.alive=false;ws.ping()}
  const now=Date.now();
  for(const [c,r] of rooms){if(![...r.members].some(id=>byId(id)?.ws)&&now-r.touched>2*3600e3)rooms.delete(c)}
},30000);
wss.on('connection',ws=>{ws.alive=true;ws.on('pong',()=>ws.alive=true)});

server.listen(PORT,()=>console.log('KOA online jalan di http://localhost:'+PORT));
