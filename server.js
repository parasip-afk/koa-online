// Server statis kecil untuk mencoba KOA di komputer sendiri: node server.js lalu buka http://localhost:3000
// Untuk dipasang di internet tidak perlu server ini: cukup unggah isi folder public/ ke hosting statis
// (misalnya Hugging Face Static Space atau GitHub Pages). Mode online berjalan peer-to-peer.
'use strict';
const http=require('http'),fs=require('fs'),path=require('path');
const PORT=process.env.PORT||3000;
const PUB=path.join(__dirname,'public');
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.webp':'image/webp','.mp3':'audio/mpeg','.png':'image/png','.ico':'image/x-icon','.json':'application/json'};
http.createServer((req,res)=>{
  let p=decodeURIComponent((req.url||'/').split('?')[0]);
  if(p==='/')p='/index.html';
  const file=path.normalize(path.join(PUB,p));
  if(!file.startsWith(PUB+path.sep)){res.writeHead(403);return res.end()}
  fs.readFile(file,(err,data)=>{
    if(err){res.writeHead(404,{'content-type':'text/plain'});return res.end('Tidak ditemukan')}
    res.writeHead(200,{'content-type':MIME[path.extname(file)]||'application/octet-stream'});
    res.end(data);
  });
}).listen(PORT,()=>console.log('KOA jalan di http://localhost:'+PORT));
