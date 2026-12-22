/* KOA — logika permainan bersama.
   Dipakai oleh server (Node.js) dan oleh browser (mode lawan bot + bantuan tampilan).
   createGame(env) membuat satu meja dengan keadaannya sendiri (S).
   env.later(fn, ms) menjadwalkan langkah bot, env.onChange(S) dipanggil setiap keadaan berubah. */
(function(root){
'use strict';

/* ---------- kartu ----------
   indeks 0-8: nilai 1-9 bersimbol koin (k1..k9), 9-17: tali (t1..t9), 18-26: muka (m1..m9),
   27: k0, 28: t0, 29: m0. Nilai ditandai bingkai; bingkai 1 (Hiu) punya 6 jenis kartu. */
const frame=k=>k<27?k%9+1:1, hiu=k=>frame(k)===1;
const FK=f=>f===1?[0,9,18,27,28,29]:[f-1,f+8,f+17];
const code=k=>k<27?'ktm'[k/9|0]+(k%9+1):'ktm'[k-27]+'0';
const MAXTAKE=5;
const WINS=3; // ronde yang harus dimenangkan seorang pemain
const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a};
const counts=h=>{const c=Array(30).fill(0);h.forEach(k=>{if(k>=0)c[k]++});return c};
const can=(c,a)=>{const n={};for(const j of a){n[j]=(n[j]||0)+1;if(c[j]<n[j])return false}return true};
const sub=(c,a,d)=>{for(const j of a)c[j]+=d};
const team=p=>p%2;
const dealtMinus=(d,k)=>d.map((v,j)=>j===k?Math.max(0,v-1):v);
const acqOf=(h,dealt)=>counts(h).map((v,k)=>Math.max(0,v-dealt[k]));

// n kaki: tiap kaki 3 kartu berbingkai sama (isi boleh beda), bukan Hiu
function kakis(c,n){
  const i=c.findIndex(x=>x>0);
  if(i<0)return n===0?[]:null;
  if(!n||hiu(i))return null;
  const G=FK(frame(i)).filter(j=>j>=i);
  for(let a=0;a<G.length;a++)for(let b=a;b<G.length;b++){
    const g=[i,G[a],G[b]];if(!can(c,g))continue;
    sub(c,g,-1);const r=kakis(c,n-1);sub(c,g,1);
    if(r)return [g,...r];
  }
  return null;
}
// 9 kartu = 1 mata (3 kartu sama persis) + 2 kaki.
// Mata Hiu sah hanya kalau minimal satu kartunya didapat saat main, dan tidak untuk pemain batu.
function nine(c,acq,batu){
  for(let k=0;k<30;k++)if(c[k]>=3&&(!hiu(k)||(!batu&&acq[k]>0))){
    c[k]-=3;const r=kakis(c,2);c[k]+=3;
    if(r)return [[k,k,k],...r];
  }
  return null;
}
// kartu yang ditunggu: 11 kartu = mata + 2 kaki + 2 kartu koa (sama persis, bukan Hiu)
function waitsOf(h,dealt,bt){
  if(h.length!==11||!dealt)return [];
  const c=counts(h),acq=acqOf(h,dealt),w=[];
  for(let x=0;x<30;x++)if(!hiu(x)&&c[x]>=2){c[x]-=2;if(nine(c,acq,bt))w.push(x);c[x]+=2}
  return w;
}
function winGroups(h,dealt,x,bt){
  const c=counts(h),acq=acqOf(h,dealt);
  if(hiu(x)||c[x]<2)return null;
  c[x]-=2;const r=nine(c,acq,bt);
  return r?[...r,[x,x,x]]:null;
}

function createGame(env={}){
  let S=null,memo=new Map(),botTok=0;
  const later=env.later||((f,ms)=>setTimeout(f,ms));
  const changed=()=>{S.seq=(S.seq||0)+1;env.onChange&&env.onChange(S)};
  const fx=(...s)=>{S.fx={n:(S.fx?.n||(Math.random()*1e6|0))+1,s}};

  /* ---------- aturan yang bergantung pada keadaan meja ---------- */
  const batu=p=>(S.pwins?.[p]||0)>=2;           // menang 2 ronde sendiri
  // kabek: kartu yang buangannya diambil (digeser) pemain kanan tidak boleh dibuang lagi oleh pembuangnya.
  // alasan sebuah jenis kartu tidak boleh dibuang sekarang:
  // 'baru' = kartu buangan yang baru diambil giliran ini; 'kabek' = terkabek, kecuali membuangnya langsung membuat Koa
  const kabek=p=>S.kabek[p];
  function whyBlocked(p,k){
    const h=S.hands[p];
    const r=x=>{
      if(S.noDisc&&S.noDisc.p===p&&S.noDisc.k===x)return 'baru';
      if(kabek(p).includes(x)){
        const h2=h.slice();h2.splice(h2.indexOf(x),1);
        if(!waitsOf(h2,dealtMinus(S.dealt[p],x),batu(p)).length)return 'kabek';
      }
      return null;
    };
    const why=r(k);
    return why&&!h.every(x=>r(x))?why:null;
  }
  const canDiscard=(p,k)=>!whyBlocked(p,k);
  // buangan Hiu hanya boleh diambil kalau langsung jadi mata; pemain batu tidak boleh mengambilnya
  const hiuTakeOK=p=>!S.last||!hiu(S.last.card)||(!batu(p)&&S.hands[p].filter(x=>x===S.last.card).length>=2);
  const canTakeNow=p=>!!S.last&&S.takes[p]<MAXTAKE&&hiuTakeOK(p);

  /* ---------- otak bot ---------- */
  function ev(c){
    const i=c.findIndex(x=>x>0);if(i<0)return {v:0,g:[]};
    const key=c.join('');const m=memo.get(key);if(m)return m;
    const opt=(rm,val,t)=>{sub(c,rm,-1);const r=ev(c);sub(c,rm,1);return {v:r.v+val,g:t?[{t,k:rm},...r.g]:r.g}};
    let b=opt([i],0,null);const tr=o=>{if(o.v>b.v)b=o};
    if(c[i]>=3)tr(opt([i,i,i],hiu(i)?22:30,'m'));
    if(c[i]>=2)tr(opt([i,i],hiu(i)?5:12,'p'));
    if(!hiu(i)){
      const G=FK(frame(i)).filter(j=>j>=i);
      for(let a=0;a<G.length;a++){
        if(G[a]!==i&&c[G[a]])tr(opt([i,G[a]],8,'q'));
        for(let d=a;d<G.length;d++){const g=[i,G[a],G[d]];if(!(g[1]===i&&g[2]===i)&&can(c,g))tr(opt(g,26,'k'))}
      }
    }
    if(memo.size>300000)memo.clear();
    memo.set(key,b);return b;
  }
  const seenCount=x=>S.disc.reduce((s,d)=>s+d.filter(k=>k===x).length,0);
  const noHiu=c=>{for(const k of FK(1))c[k]=0};
  function score(p,h,dealt){
    const w=waitsOf(h,dealt,batu(p));
    if(w.length)return 1000+w.reduce((s,x)=>s+Math.max(0,6-seenCount(x)-counts(h)[x])*10,0);
    const c=counts(h);if(batu(p))noHiu(c);
    return ev(c).v;
  }
  function bestDiscard(p,h){
    const c=counts(h),dealt=S.dealt[p];let bk=h[0],bv=-1e9;
    for(let k=0;k<30;k++)if(c[k]&&(h!==S.hands[p]||canDiscard(p,k))){
      const h2=h.slice();h2.splice(h2.indexOf(k),1);
      const v=score(p,h2,dealtMinus(dealt,k))+Math.random()*.5;
      if(v>bv){bv=v;bk=k}
    }
    return {k:bk,v:bv};
  }
  function wantTake(p,x){
    if(!canTakeNow(p))return false;
    const h=S.hands[p],cur=score(p,h,S.dealt[p]),b=bestDiscard(p,[...h,x]);
    return b.k!==x&&b.v>=cur+6;
  }
  // kelompok untuk ditampilkan: kalau sudah koa pakai susunan sah, kalau belum pakai tebakan terbaik
  function shape(p){
    const h=S.hands[p],w=S.wait[p];
    if(h.length===11&&w.length&&w[0]>=0){
      const c=counts(h);c[w[0]]-=2;const r=nine(c,acqOf(h,S.dealt[p]),batu(p));
      if(r)return [{t:'m',k:r[0]},{t:'k',k:r[1]},{t:'k',k:r[2]},{t:'p',k:[w[0],w[0]]}];
    }
    const c=counts(h);
    if(batu(p))noHiu(c);else if(S.dealt[p]){const a=acqOf(h,S.dealt[p]);for(const k of FK(1))if(!a[k])c[k]=0} // mata Hiu dari bagian awal belum sah
    return ev(c).g.filter(g=>g.t!=='q').map(g=>({t:g.t==='p'?'x':g.t,k:g.k}));
  }

  /* ---------- jalannya permainan ---------- */
  // 3 lakon = 180 kartu (tiap jenis 6 lembar). Ujung akhir array = kartu paling atas tumpukan cabutan.
  function newMatch(o={}){
    S={v:6,names:o.names||['Kamu','Bang Jun','Uni Sari','Mak Itam'],ctrl:o.ctrl||['h','b','b','b'],away:[false,false,false,false],
      scores:[0,0],pwins:[0,0,0,0],round:0,starter:0,seq:0,deck:shuffle(Array.from({length:180},(_,i)=>i%30))};
    newRound();
  }
  function newRound(){
    // kartu ronde sebelumnya (tangan, buangan, cabutan pemenang) diacak lalu ditaruh di BAWAH sisa cabutan
    if(S.hands){
      const used=[...S.hands.flat(),...S.disc.flat()];
      if(S.result&&S.result.x!=null)used.push(S.result.x);
      S.deck=[...shuffle(used),...S.deck];
    }
    const deck=S.deck,hands=[[],[],[],[]];
    for(let i=0;i<11;i++)for(let p=0;p<4;p++)hands[(S.starter+p)%4].push(deck.pop());
    Object.assign(S,{hands,dealt:hands.map(counts),taken:[[],[],[],[]],kabek:[[],[],[],[]],takes:[0,0,0,0],noDisc:null,disc:[[],[],[],[]],last:null,turn:S.starter,phase:'draw',drawn:null,pub:null,result:null});
    S.wait=hands.map((h,p)=>waitsOf(h,S.dealt[p],batu(p)));
    S.round++;
    S.ev={t:'start',p:S.turn};fx('shuffle');
    go();
  }
  function go(){
    botTok++;changed();
    if(S.phase==='end'||S.ctrl[S.turn]!=='b')return;
    // penanda sendiri: perubahan lain (misalnya pemain terputus) tidak boleh membatalkan langkah bot
    const mine=++botTok;
    later(()=>{if(botTok===mine)botStep()},S.phase==='draw'?750:700);
  }
  function botStep(){
    const p=S.turn;
    if(S.ctrl[p]!=='b'||S.phase==='end')return;
    if(S.phase==='draw'){
      const take=canTakeNow(p)&&wantTake(p,S.last.card);
      if(draw(p,take))go();
    }else discard(p,bestDiscard(p,S.hands[p]).k);
  }
  // aksi seorang pemain manusia, diperiksa dulu
  function applyAct(p,a,k){
    if(!S||S.phase==='end'||S.turn!==p||S.ctrl[p]!=='h')return false;
    if(S.phase==='draw'&&(a==='deck'||(a==='take'&&canTakeNow(p)))){if(draw(p,a==='take'))go();return true}
    if(S.phase==='discard'&&a==='buang'&&Number.isInteger(k)&&S.hands[p].includes(k)&&canDiscard(p,k)){discard(p,k);return true}
    return false;
  }
  function draw(p,take){
    let x;
    if(take){
      const from=S.last.p;
      x=S.last.card;S.disc[from].pop();S.takes[p]++;
      S.taken[p].push(x); // kartu geser: diketahui semua pemain
      // pembuang terkabek pada jenis kartu ini, kecuali kartunya Hiu atau pengambilnya sudah Koa
      if(!hiu(x)&&!S.wait[p].length&&!S.kabek[from].includes(x))S.kabek[from].push(x);
      S.noDisc={p,k:x};
      S.ev={t:'take',p,x,from};S.pub=null;
    }else{
      if(!S.deck.length){drawGame();return false}
      x=S.deck.pop();
      S.pub={p,x};S.ev={t:'draw',p,x};
      // kartu cabutan bisa memenangkan siapa pun yang sedang koa
      for(let o=0;o<4;o++){
        const q=(p+o)%4,g=S.wait[q].includes(x)&&winGroups(S.hands[q],S.dealt[q],x,batu(q));
        if(g){win(q,p,x,g);return false}
      }
    }
    fx('paper');
    S.last=null;S.hands[p].push(x);S.drawn=x;S.phase='discard';
    return true;
  }
  function discard(p,k){
    const h=S.hands[p];h.splice(h.indexOf(k),1);
    S.dealt[p]=dealtMinus(S.dealt[p],k);
    S.disc[p].push(k);S.last={p,card:k};S.drawn=null;S.noDisc=null;
    const e={t:'disc',p,k,koa:false,rel:[]};fx('drop');
    // kartu geser yang dibuang lagi tidak ditampilkan lagi
    const ti=S.taken[p].indexOf(k);if(ti>=0)S.taken[p].splice(ti,1);
    // pemain kanan membuang kartu geserannya (atau jenis yang sama): kabek jenis itu lepas
    const l=(p+3)%4;
    if(S.kabek[l].includes(k)){S.kabek[l]=S.kabek[l].filter(x=>x!==k);e.rel.push({t:'one',l,k})}
    const was=S.wait[p].length;S.wait[p]=waitsOf(h,S.dealt[p],batu(p));
    if(S.wait[p].length&&!was){
      e.koa=true;fx('drop','knock3');
      // Koa melepas kabek pemain di kirinya, dan kabek pemain ini sendiri
      if(S.kabek[l].length){S.kabek[l]=[];e.rel.push({t:'all',l})}
      if(S.kabek[p].length){S.kabek[p]=[];e.rel.push({t:'self',l:p})}
    }
    S.ev=e;
    if(!S.deck.length)return drawGame();
    S.turn=(p+1)%4;S.phase='draw';go();
  }
  function win(q,p,x,g){
    // kemenangan dihitung per pemain: begitu seorang pemain menang 3 ronde, timnya memenangkan permainan
    S.scores[team(q)]++;S.pwins[q]++;
    S.result={q,p,x,g,match:S.pwins[q]>=WINS};S.phase='end';
    S.starter=(q+1)%4; // pemenang ronde mendapat giliran terakhir di ronde berikutnya
   
    S.ev={t:'win',q};fx('paper','knock2');go();
  }
  function drawGame(){
    S.result={q:null};S.phase='end';S.starter=(S.starter+1)%4;
    S.ev={t:'seri'};go();
  }
  // kursi berganti pemilik (manusia <-> bot); bot langsung jalan kalau gilirannya
  function setCtrl(p,ctrl,name){S.ctrl[p]=ctrl;if(name)S.names[p]=name;S.away[p]=false;go()}
  function setAway(p,v){if(S.away[p]!==v){S.away[p]=v;changed()}}

  // lanjutkan permainan yang disimpan
  function resume(s){S=s;S.taken=S.taken||[[],[],[],[]];S.kabek=S.kabek||[[],[],[],[]];go()}

  // keadaan meja yang boleh dilihat satu kursi: kartu tangan pemain lain disembunyikan,
  // cabutan pemain lain hanya terlihat oleh pemain yang sudah Koa. Setelah ronde selesai semua kartu dibuka.
  function viewFor(seat){
    const v=JSON.parse(JSON.stringify(S));
    delete v.deck;v.deckN=S.deck.length;
    const end=S.phase==='end',sees=seat>=0&&S.wait[seat].length>0;
    for(let p=0;p<4;p++)if(p!==seat&&!end){
      v.hands[p]=S.hands[p].map(()=>-1);v.dealt[p]=null;v.wait[p]=S.wait[p].map(()=>-1);
    }
    if(v.pub&&v.pub.p!==seat&&!sees)v.pub={p:v.pub.p,x:-1};
    if(v.ev&&v.ev.t==='draw'&&v.ev.p!==seat&&!sees)v.ev={...v.ev,x:-1};
    if(S.turn!==seat)v.drawn=null;
    return v;
  }

  return {
    get S(){return S},setS(s){S=s},
    newMatch,newRound,applyAct,botStep,resume,setCtrl,setAway,viewFor,
    batu,kabek,whyBlocked,canDiscard,hiuTakeOK,canTakeNow,shape,
  };
}

const KoaCore={createGame,frame,hiu,FK,code,counts,team,MAXTAKE,waitsOf,winGroups,nine,acqOf};
if(typeof module!=='undefined'&&module.exports)module.exports=KoaCore;else root.KoaCore=KoaCore;
})(typeof globalThis!=='undefined'?globalThis:this);
