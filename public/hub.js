/* KOA — pengatur meja online ("hub").
   Menyimpan pemain dan meja, menjalankan permainan (core.js), dan mengirim ke tiap pemain
   hanya kartu yang boleh ia lihat. Tidak bergantung pada jenis sambungan:
   dipakai di browser pembuat meja (peer-to-peer) dan bisa juga dipakai server Node.
   conn = {send(obj)}; hub.connect(conn) mengembalikan {message(obj), close()}. */
(function(root){
'use strict';
const BOTN=['Pak Datuk','Bang Jun','Uni Sari','Mak Itam'];
const HEX='0123456789abcdef';
const rnd=n=>{const a=new Uint8Array(n);(root.crypto||require('crypto').webcrypto).getRandomValues(a);return a};
const rid=n=>Array.from(rnd(n),b=>HEX[b>>4]+HEX[b&15]).join('');
const cleanName=v=>String(v??'').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g,'').trim().slice(0,16)||'Pemain';
function newCode(){const A='abcdefghjkmnpqrstuvwxyz23456789';return 'koa-'+Array.from(rnd(4),b=>A[b%A.length]).join('')}

function createHub(opt){
  const KoaCore=opt.KoaCore,maxRooms=opt.maxRooms||Infinity;
  const users=new Map();   // token rahasia -> {id, name, conn, code}
  const rooms=new Map();   // kode meja -> meja
  const send=(c,m)=>{if(c)try{c.send(m)}catch(e){}};
  const byId=id=>{for(const u of users.values())if(u.id===id)return u;return null};

  const saved=()=>{if(opt.onChange)opt.onChange()};
  function makeRoom(host){
    let code=opt.codeGen?opt.codeGen():newCode();
    while(rooms.has(code))code=newCode();
    return addRoom({code,host:host.id,members:new Set([host.id]),seats:[host.id,null,null,null],started:false,game:null,touched:Date.now()});
  }
  function addRoom(room){
    room.game=KoaCore.createGame({later:(f,ms)=>setTimeout(()=>{if(rooms.get(room.code)===room)f()},ms),onChange:()=>pushState(room)});
    rooms.set(room.code,room);
    return room;
  }
  function lobbyMsg(room,u){
    const pub=id=>{const x=byId(id);return x?{id:x.id,name:x.name,online:!!x.conn}:null};
    return {t:'lobby',code:room.code,hostId:room.host,you:u.id,started:room.started,
      seats:room.seats.map(pub),members:[...room.members].map(pub).filter(Boolean)};
  }
  function pushLobby(room){saved();for(const id of room.members){const u=byId(id);if(u)send(u.conn,lobbyMsg(room,u))}}
  function pushState(room){
    if(!room.started)return;
    room.touched=Date.now();saved();
    for(const id of room.members){
      const u=byId(id);if(!u||!u.conn)continue;
      const seat=room.seats.indexOf(id);
      send(u.conn,{t:'state',seat,s:room.game.viewFor(seat)});
    }
  }
  function leaveRoom(u){
    const room=rooms.get(u.code);u.code=null;
    if(!room)return;
    room.members.delete(u.id);
    const seat=room.seats.indexOf(u.id);
    if(!room.started){if(seat>=0)room.seats[seat]=null}
    else if(seat>=0){room.seats[seat]=null;room.game.setCtrl(seat,'b',cleanName(room.game.S.names[seat]).slice(0,10)+' (bot)')}
    if(room.host===u.id){const next=[...room.members].find(id=>byId(id)?.conn);if(next)room.host=next}
    if(!room.members.size){rooms.delete(room.code);return}
    if(!room.started&&seat===0){const hs=room.seats.indexOf(room.host);if(hs>0)room.seats[hs]=null;room.seats[0]=room.host}
    pushLobby(room);
  }
  function joinRoom(u,room){
    if(u.code&&u.code!==room.code)leaveRoom(u);
    u.code=room.code;room.members.add(u.id);room.touched=Date.now();
    if(!room.started&&!room.seats.includes(u.id)){const f=[2,1,3].find(i=>!room.seats[i]);if(f!=null)room.seats[f]=u.id}
    const seat=room.seats.indexOf(u.id);
    if(room.started&&seat>=0)room.game.setAway(seat,false);
    pushLobby(room);
    if(room.started)send(u.conn,{t:'state',seat,s:room.game.viewFor(seat)});
  }

  function onMessage(u,m){
    const room=u.code&&rooms.get(u.code);
    const isHost=room&&room.host===u.id;
    const seat=room?room.seats.indexOf(u.id):-1;
    switch(m.t){
      case 'name':{u.name=cleanName(m.name);if(room&&!room.started)pushLobby(room);return}
      case 'create':{
        if(rooms.size>=maxRooms&&!room)return send(u.conn,{t:'error',where:'menu',msg:'Meja tidak bisa dibuat di sini.'});
        if(u.code)leaveRoom(u);
        const r=makeRoom(u);u.code=r.code;pushLobby(r);return;
      }
      case 'join':{
        let c=String(m.code||'').toLowerCase().trim();if(c&&!c.startsWith('koa-'))c='koa-'+c;
        const r=rooms.get(c);
        if(!r)return send(u.conn,{t:'error',where:'menu',msg:'Meja '+c.slice(0,12)+' tidak ditemukan. Periksa kodenya, atau minta temanmu membuat meja baru.'});
        return joinRoom(u,r);
      }
      case 'leave':{if(room)leaveRoom(u);return send(u.conn,{t:'left'})}
      case 'seat':{
        if(!isHost||room.started)return;
        const i=m.seat|0;if(i<1||i>3)return;
        const id=m.id&&room.members.has(m.id)&&m.id!==room.host?m.id:null;
        room.seats=room.seats.map((s,j)=>j!==i&&s===id?null:s);room.seats[i]=id;
        return pushLobby(room);
      }
      case 'start':{
        if(!isHost||room.started)return;
        room.started=true;
        room.game.newMatch({names:room.seats.map((id,i)=>id?byId(id)?.name||'Pemain':BOTN[i]),ctrl:room.seats.map(id=>id?'h':'b')});
        room.seats.forEach((id,i)=>{if(id&&!byId(id)?.conn)room.game.setAway(i,true)});
        return pushLobby(room);
      }
      case 'act':{
        if(!room||!room.started||seat<0)return;
        const k=Number.isInteger(m.k)?m.k:-1;
        if(!['deck','take','buang'].includes(m.a))return;
        if(!room.game.applyAct(seat,m.a,k))send(u.conn,{t:'state',seat,s:room.game.viewFor(seat)});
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
        const hostOnline=!!byId(room.host)?.conn;
        if(!(isHost||(!hostOnline&&seat>=0)))return;
        const p=m.seat|0;if(p<0||p>3||!room.seats[p]||byId(room.seats[p])?.conn)return;
        room.seats[p]=null;room.game.setCtrl(p,'b',cleanName(room.game.S.names[p]).slice(0,10)+' (bot)');
        return pushLobby(room);
      }
    }
  }

  function connect(conn){
    let u=null,count=0,windowStart=Date.now();
    return {
      message(m){
        // batas sederhana: paling banyak 40 pesan per detik per sambungan
        const now=Date.now();if(now-windowStart>1000){windowStart=now;count=0}
        if(++count>40||!m||typeof m!=='object')return;
        if(!u){
          if(m.t!=='hello')return;
          const tok=typeof m.token==='string'&&/^[0-9a-f]{32}$/.test(m.token)?m.token:null;
          let token=tok;u=tok&&users.get(tok);
          if(u){if(u.conn&&u.conn!==conn)try{u.conn.close&&u.conn.close()}catch(e){}}
          else{token=tok||rid(16);u={id:rid(6),name:'Pemain',conn:null,code:null};users.set(token,u)}
          u.conn=conn;u.name=cleanName(m.name||u.name);
          send(conn,{t:'welcome',token,id:u.id});
          const room=u.code&&rooms.get(u.code);
          if(room)joinRoom(u,room);else u.code=null;
          return;
        }
        try{onMessage(u,m)}catch(e){console.error('pesan gagal',e)}
      },
      close(){
        if(!u||u.conn!==conn)return;
        u.conn=null;
        const room=u.code&&rooms.get(u.code);
        if(!room)return;
        const seat=room.seats.indexOf(u.id);
        if(room.started&&seat>=0)room.game.setAway(seat,true);
        if(room.host===u.id&&!room.started){const next=[...room.members].find(id=>byId(id)?.conn);if(next){room.host=next;const hs=room.seats.indexOf(next);if(hs>0)room.seats[hs]=null;room.seats[0]=next}}
        pushLobby(room);
      }
    };
  }
  // meja kosong dibersihkan
  function sweep(){const now=Date.now();for(const [c,r] of rooms)if(![...r.members].some(id=>byId(id)?.conn)&&now-r.touched>2*3600e3)rooms.delete(c)}
  // simpan / lanjutkan semua meja (dipakai saat halaman pembuat meja dimuat ulang)
  const dump=()=>({users:[...users].map(([t,u])=>[t,{id:u.id,name:u.name,code:u.code}]),
    rooms:[...rooms.values()].map(r=>({code:r.code,host:r.host,members:[...r.members],seats:r.seats,started:r.started,S:r.started?r.game.S:null}))});
  function restore(d){
    for(const [t,u] of d.users)users.set(t,{...u,conn:null});
    for(const r of d.rooms){
      const room=addRoom({code:r.code,host:r.host,members:new Set(r.members),seats:r.seats,started:r.started,game:null,touched:Date.now()});
      if(r.started){r.S.away=r.seats.map(id=>!!id);room.game.resume(r.S)}
    }
  }
  const closeAll=()=>{for(const u of users.values())send(u.conn,{t:'closed'})};
  return {connect,sweep,rooms,dump,restore,closeAll};
}

const KoaHub={createHub,newCode};
if(typeof module!=='undefined'&&module.exports)module.exports=KoaHub;else root.KoaHub=KoaHub;
})(typeof globalThis!=='undefined'?globalThis:this);
