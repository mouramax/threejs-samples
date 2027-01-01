import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../dist');
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css'};
http.createServer((q,r)=>{let p=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(p.endsWith(path.sep))p+='index.html';
if(!p.startsWith(root)||!fs.existsSync(p)){r.statusCode=404;return r.end()}r.setHeader('content-type',T[path.extname(p)]??'application/octet-stream');fs.createReadStream(p).pipe(r)}).listen(8080,()=>console.log('http://localhost:8080'));
