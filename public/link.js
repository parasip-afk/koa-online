/* KOA — sambungan antar pemain.
   Pembuat meja (host) dan pemain (join) dihubungkan lewat beberapa jalur sekaligus:
   1. langsung antar browser (WebRTC, lewat PeerJS)
   2. perantara MQTT publik (WebSocket biasa), untuk jaringan yang memblokir sambungan langsung.
      Isi pesan dienkripsi (ECDH P-256 + AES-GCM), jadi perantara maupun pemain lain tidak bisa membacanya.
   Pemain memakai jalur yang tersambung lebih dulu, dan otomatis menyambung ulang kalau putus. */
(function(root){
'use strict';
const RELAYS=root.__relays||['wss://broker.emqx.io:8084/mqtt','wss://broker.hivemq.com:8884/mqtt','wss://test.mosquitto.org:8081/mqtt'];
const PEER_OPTS=()=>Object.assign({debug:0},root.__peerOpts||{});
const peerId=code=>'koa-meja-v3-'+code.slice(4);
const base=code=>'koa-ceki-v3/'+code;
const rnd=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,'0')).join('');
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));
const un64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const EC={name:'ECDH',namedCurve:'P-256'};
const newPair=async()=>{const k=await crypto.subtle.generateKey(EC,false,['deriveKey']);return {priv:k.privateKey,pub:b64(await crypto.subtle.exportKey('raw',k.publicKey))}};
const derive=async(priv,pub)=>crypto.subtle.deriveKey({name:'ECDH',public:await crypto.subtle.importKey('raw',un64(pub),EC,false,[])},priv,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
const mqttOpts=()=>({clientId:'koa'+rnd(8),clean:true,keepalive:20,connectTimeout:10000,reconnectPeriod:3000});

// saluran terenkripsi di atas MQTT; urutan dijaga dengan antrean, pesan ganda dibuang lewat nomor urut
function sealed(key,publish,onMsg){
  let n=0,last=0,tx=Promise.resolve(),rx=Promise.resolve();
  return {
    send(m){tx=tx.then(async()=>{const i=crypto.getRandomValues(new Uint8Array(12)),k=++n;
      const d=await crypto.subtle.encrypt({name:'AES-GCM',iv:i},key,new TextEncoder().encode(JSON.stringify({n:k,m})));
      publish({i:b64(i),d:b64(d)})}).catch(()=>{})},
    recv(e){rx=rx.then(async()=>{
      const o=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(e.i)},key,un64(e.d))));
      if(o.n<=last)return;last=o.n;onMsg(o.m)}).catch(()=>{})}
  };
}
const parse=b=>{try{const o=JSON.parse(b.toString());return o&&typeof o==='object'?o:null}catch(e){return null}};

/* ---------- pembuat meja ----------
   cb.onConnect(conn) dipanggil untuk tiap pemain dan harus mengembalikan {message(obj), close()}.
   cb.onReady() dipanggil sekali begitu salah satu jalur siap. */
function host(code,cb){
  let closed=false,ready=false,peer=null,lastTick=Date.now();
  const links=new Set(),clients=[];
  const isReady=()=>{if(!ready&&!closed){ready=true;cb.onReady()}};
  function accept(rawSend,rawClose){
    const l={at:Date.now(),dead:false};
    const h=cb.onConnect({send:rawSend,close:()=>l.end()});
    l.recv=m=>{if(l.dead)return;l.at=Date.now();if(m&&m.t==='~')rawSend({t:'~'});else h.message(m)};
    l.end=()=>{if(l.dead)return;l.dead=true;links.delete(l);h.close();try{rawClose()}catch(e){}};
    links.add(l);return l;
  }
  // jalur 1: WebRTC
  function openPeer(){
    if(closed||!root.Peer)return;
    const p=peer=new root.Peer(peerId(code),PEER_OPTS());
    const again=ms=>{if(peer===p&&!closed){peer=null;try{p.destroy()}catch(e){}setTimeout(openPeer,ms)}};
    p.on('open',isReady);
    p.on('connection',c=>{let l=null;
      c.on('open',()=>{l=accept(m=>{if(c.open)c.send(m)},()=>c.close())});
      c.on('data',d=>l&&l.recv(d));
      c.on('close',()=>l&&l.end());c.on('error',()=>l&&l.end());
    });
    p.on('disconnected',()=>setTimeout(()=>{if(peer===p&&!closed&&!p.destroyed&&p.disconnected)try{p.reconnect()}catch(e){again(3000)}},1500));
    p.on('close',()=>again(3000));
    p.on('error',e=>{if(e.type==='unavailable-id'||p.destroyed)again(6000)});
  }
  // jalur 2: MQTT terenkripsi
  const pairP=root.mqtt&&root.crypto?.subtle?newPair().catch(()=>null):Promise.resolve(null);
  async function openRelay(url){
    const pair=await pairP;if(!pair||closed)return;
    const c=root.mqtt.connect(url,mqttOpts()),chans=new Map();clients.push(c);
    c.on('error',()=>{});
    c.on('connect',()=>c.subscribe(base(code)+'/h',{qos:1},e=>{if(!e)isReady()}));
    c.on('message',async(t,b)=>{
      const e=parse(b);if(!e||typeof e.c!=='string'||!/^[0-9a-f]{32}$/.test(e.c))return;
      const pub=o=>c.publish(base(code)+'/c/'+e.c,JSON.stringify(o),{qos:1});
      let ch=chans.get(e.c);
      if(e.k){
        if(!ch){
          if(chans.size>=40)return;
          ch={};chans.set(e.c,ch);
          try{
            const key=await derive(pair.priv,e.k);
            ch.s=sealed(key,pub,m=>ch.l.recv(m));
            ch.l=accept(m=>ch.s.send(m),()=>{chans.delete(e.c);pub({x:1})});
          }catch(_){chans.delete(e.c);return}
        }
        if(ch.s)pub({k:pair.pub});
      }else if(e.d){if(ch&&ch.s)ch.s.recv(e);else if(!ch)pub({x:1})}
    });
  }
  openPeer();RELAYS.forEach(openRelay);
  const timer=setInterval(()=>{
    const now=Date.now();
    // halaman baru bangun setelah dibekukan HP: beri waktu semua pemain, jangan langsung dianggap putus
    if(now-lastTick>12000)links.forEach(l=>l.at=now);
    lastTick=now;
    for(const l of [...links])if(now-l.at>30000)l.end();
  },5000);
  return {close(){closed=true;clearInterval(timer);try{peer&&peer.destroy()}catch(e){}clients.forEach(c=>c.end(false))}};
}

/* ---------- pemain ----------
   cb.onUp() tersambung, cb.onDown() putus (akan dicoba lagi sendiri), cb.onMessage(obj). */
function join(code,cb){
  let closed=false,active=null,heard=0,started=0,opening=[];
  function viaPeer(up,msg,down){
    if(!root.Peer)return {close(){}};
    let p=new root.Peer(PEER_OPTS()),done=false,c=null;
    const dial=()=>{
      if(done||p.destroyed||p.disconnected)return;
      c=p.connect(peerId(code),{reliable:true,serialization:'json'});const mine=c;
      mine.on('open',()=>up({send:m=>{if(mine.open)mine.send(m)}}));
      mine.on('data',msg);
      mine.on('close',()=>{if(c===mine)down()});
    };
    p.on('open',dial);
    p.on('error',e=>{if(e.type==='peer-unavailable')setTimeout(dial,3000)});
    return {close(){done=true;try{p.destroy()}catch(e){}}};
  }
  function viaRelay(url,up,msg,down){
    if(!root.mqtt||!root.crypto?.subtle)return {close(){}};
    const cid=rnd(16),c=root.mqtt.connect(url,mqttOpts());let s=null,busy=false,pair=null,timer=null;
    const pub=o=>c.publish(base(code)+'/h',JSON.stringify({c:cid,...o}),{qos:1});
    c.on('error',()=>{});
    c.on('connect',()=>c.subscribe(base(code)+'/c/'+cid,{qos:1},async e=>{
      if(e||s)return;
      pair=pair||await newPair();clearInterval(timer);
      const knock=()=>{if(!s&&c.connected)pub({k:pair.pub})};
      knock();timer=setInterval(knock,2500);
    }));
    c.on('message',async(t,b)=>{
      const e=parse(b);if(!e)return;
      if(e.x){if(s)down();return}
      if(e.k&&!s&&!busy){
        busy=true;
        try{const key=await derive(pair.priv,e.k);s=sealed(key,pub,msg);clearInterval(timer);up({send:m=>s.send(m)})}catch(_){}
        busy=false;
      }else if(e.d&&s)s.recv(e);
    });
    return {close(){clearInterval(timer);c.end(false)}};
  }
  function start(){
    if(closed)return;
    started=Date.now();const mine=opening=[];
    const add=open=>{
      const way={};mine.push(way);
      way.ch=open(ch=>{
        if(closed||opening!==mine||active)return;
        active={ch,way};heard=Date.now();
        mine.forEach(w=>{if(w!==way)setTimeout(()=>w.ch&&w.ch.close(),0)});
        cb.onUp();
      },m=>{if(active&&active.way===way){heard=Date.now();if(m&&m.t!=='~')cb.onMessage(m)}},
      ()=>{if(active&&active.way===way)lost()});
    };
    add(viaPeer);RELAYS.forEach(u=>add((a,b,c)=>viaRelay(u,a,b,c)));
  }
  function stop(){opening.forEach(w=>w.ch&&w.ch.close());opening=[];active=null}
  function lost(){if(closed)return;const was=!!active;stop();if(was)cb.onDown();setTimeout(()=>{if(!closed&&!opening.length)start()},800)}
  const tick=()=>{
    const now=Date.now();
    if(active){active.ch.send({t:'~'});if(now-heard>13000)lost()}
    else if(opening.length&&now-started>40000){stop();start()}
  };
  const timer=setInterval(tick,3000);
  start();
  return {send(m){if(active)active.ch.send(m)},close(){closed=true;clearInterval(timer);stop()}};
}
root.KoaLink={host,join,supported:()=>!!(root.Peer||(root.mqtt&&root.crypto?.subtle))};
})(globalThis);
