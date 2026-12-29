import http from 'node:http'
import { stat, readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve, sep, extname } from 'node:path'
export const root = fileURLToPath(new URL('../',import.meta.url))
const types={
  '.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json',
  '.txt':'text/plain; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp',
  '.woff2':'font/woff2','.gz':'application/gzip','.wasm':'application/wasm','.webmanifest':'application/manifest+json'
}
export async function serve({port=0,base='/snipdew/',folder=root}={}) {
  const dir=resolve(folder)
  const server=http.createServer(async(req,res)=>{
    const end=(code,msg)=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8'});res.end(msg)}
    if(req.method!=='GET'&&req.method!=='HEAD')return end(405,'GET only')
    try {
      const url=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
      if((url==='/'||url===base.slice(0,-1))&&base!=='/') {
        res.writeHead(302,{Location:base});res.end();return
      }
      if(!url.startsWith(base))return end(404,'Missing')
      const file=url.slice(base.length)||'index.html'
      const full=resolve(dir,file)
      if(!full.startsWith(dir+sep)||file.includes('\\')||!/^((app|icons|ocr|docs)\/|index\.html$|manifest\.webmanifest$|sw\.js$)/.test(file))return end(404,'Missing')
      if(!(await stat(full)).isFile())return end(404,'Missing')
      const bytes=await readFile(full)
      res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Length':bytes.length,'X-Content-Type-Options':'nosniff'})
      res.end(bytes)
    }catch{end(404,'Missing')}
  })
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok))
  return {server,url:'http://127.0.0.1:'+server.address().port+base}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const {url}=await serve({port:Number(process.env.PORT)||4880})
  console.log('Snipdew → '+url)
}
