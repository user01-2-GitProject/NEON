const http=require('http'),fs=require('fs'),path=require('path');// Serves an exported web build with SPA fallback: node scripts/serve-web.cjs dist
const root=require('path').resolve(process.argv[2]||'dist');
const types={'.js':'application/javascript','.html':'text/html','.png':'image/png','.wav':'audio/wav','.gif':'image/gif','.css':'text/css','.json':'application/json','.ttf':'font/ttf'};
http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);let f=path.join(root,p);
if(!f.startsWith(root)||!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(root,'index.html');
res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(res);}).listen(8081);
