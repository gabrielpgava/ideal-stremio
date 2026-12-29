import {pipeline} from 'node:stream/promises';
import {segmentService,withChapters} from './segments.mjs';
import {shelves,catalogDefinitions} from './shelves.mjs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { torBox } from './torbox.mjs';
import {nativeResolver,feature} from './native.mjs';
import { manifest } from './profiles.mjs';
import { resolver, validateSettings } from './providers.mjs';

const html = readFileSync(new URL('../public/configure.html',import.meta.url));
const js = readFileSync(new URL('../public/configure.js',import.meta.url));
const css = readFileSync(new URL('../public/style.css',import.meta.url));
const assets=new Map(['cinema.jpg','ideal.png','torbox.js'].map(name=>['/'+name,
  [readFileSync(new URL('../public/'+name,import.meta.url)),name.endsWith('.js')?'text/javascript':name.endsWith('.png')?'image/png':'image/jpeg']]));
const idFormat = /^(?:tt[0-9]{5,12}|tmdb:[0-9]{1,12})(?::[0-9]{1,4}:[0-9]{1,6})?$/;
const configRoute = /^\/(todos|dub|leg)\/(480|720|1080|2160)\/(dual|single)\/(manifest\.json|configure\/?|catalog\/movie\/ideal-(?:open|leg)(?:\/[^/]{1,500})?\.json|stream\/(movie|series)\/([^/]+)\.json)$/;

async function readJSON(req) {
  const chunks=[];
  let n=0;
  for await (const data of req) {
    if((n+=data.length)>1024) throw Error('Corpo muito grande');
    chunks.push(data);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function app(settings, request = fetch, {directory,owner}={}) {
  const {key,providers,native} = validateSettings(settings);
  const box=native && owner && directory ? torBox({request,directory}) : null;
  const segments=segmentService(request);
  let scanning=false;
  const shelf=native?shelves(request,feature,box):null;
  const getStreams = native ? nativeResolver(request,box,shelf) : resolver(providers,request);
  const requests=new Map();
  // Only paired stream GETs from the split installation can start a background check.
  function paired(req,type,id,mode,max,dual){
    if(!box||mode==='todos'||req.method!=='GET'||req.headers.purpose||req.headers['sec-purpose']||
       req.headers['x-purpose']||req.headers['x-moz'])return false;
    const key=[type,id,max,dual].join('/');
    const prev=requests.get(key);
    if(prev&&prev.until>Date.now()&&prev.mode!==mode){
      requests.delete(key);
      return true;
    }
    if(requests.size>=64)requests.delete(requests.keys().next().value);
    requests.set(key,{mode,until:Date.now()+15000});
    return false;
  }
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
    const send = (status,body,type='application/json') => {
      res.writeHead(status,{'Content-Type':type + '; charset=utf-8'});
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    const missing = () => send(404,{error:'Não encontrado'});
    try {
      const path = req.url.split('?')[0];
      const host=req.headers.host??'';
      if(!/^[a-z0-9.-]+(:[0-9]{1,5})?$/i.test(host)) return missing();
      const local=/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
      const origin=(local?'http://':'https://')+host;
      if(req.method==='POST'&&path==='/'+key+'/torbox'&&box) {
        if(req.headers.origin!==origin || req.headers['x-ideal-owner']!==owner ||
          req.headers['content-type']!=='application/json') return missing();
        try {
          const input=JSON.parse(await readJSON(req));
          if(input.action==='scan'){
            if(scanning) return send(409,{error:'Análise em curso'});
            if(typeof input.id!=='string'||!/^tt\d{5,12}(:\d{1,4}:\d{1,5})?$/.test(input.id))return missing();
            scanning=true;
            try {
              const type=input.id.includes(':')?'series':'movie';
              const list=await getStreams(type,input.id,{mode:'todos',ceiling:1080,allowDual:true,origin});
              const reports=[];
              for(const stream of list.filter(x=>x.url?.startsWith(origin+'/play/')).slice(0,input.limit===4?4:5)){
                reports.push(await box.scan(stream.url.split('/').pop()));
                if(box.status().state==='paused') break;
              }
              return send(200,{reports,status:box.status()});
            } finally {scanning=false;}
          }
          return send(200,await box.configure(input.action,input.key));
        } catch {return send(400,{error:'Confira a chave e tente de novo.'});}
      }
      if (!['GET','HEAD','OPTIONS'].includes(req.method)) return send(405,{error:'Método não permitido'});
      if (assets.has(path)) {
        res.setHeader('Access-Control-Allow-Origin','*');
        const [data,type]=assets.get(path);
        res.writeHead(200,{'Content-Type':type});
        return res.end(data);
      }
      const play=/^\/play\/([a-f0-9]{48})$/.exec(path);
      if(play && box) {
        res.setHeader('Access-Control-Allow-Origin','*');
        if(req.method==='OPTIONS') {res.writeHead(204);return res.end();}
        const abort=new AbortController();
        res.once('close',()=>abort.abort());
        const file=await box.media(play[1],req.headers.range,req.method,abort.signal);
        if(!file) return send(503,{error:'Não foi possível validar o vídeo.'});
        res.writeHead(file.status,file.headers);
        if(!file.body)return res.end();
        const episode=file.firstRequest&&box.episode(play[1])?.match(/^(tt\d+:\d+:)(\d{1,5})$/);
        if(episode)void getStreams.warm([episode[1]+(+episode[2]+1)],2);
        try {await pipeline(file.body,res);} catch {res.destroy();}
        return;
      }
      if (path === '/health') return send(200,{ok:true});
      if (path === '/style.css') return send(200,css,'text/css');
      if (path === '/configure.js') return send(200,js,'text/javascript');
      if (path === '/configure' || path === '/configure/') return send(200,html,'text/html');
      if (!path.startsWith('/'+key+'/')) return missing();
      const tail = path.slice(key.length+1);
      if (tail==='/torbox') return send(200,box?box.status():{state:'disabled'});
      if (['/','/configure','/configure/'].includes(tail)) return send(200,html,'text/html');
      const match = configRoute.exec(tail);
      if (!match) return missing();
      const [,mode,max,dual,action,type,encoded] = match;
      if (action.startsWith('configure')) return send(200,html,'text/html');
      res.setHeader('Access-Control-Allow-Origin','*');
      res.setHeader('Access-Control-Allow-Methods','GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Accept');
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
      const ceiling = Number(max);
      if (action === 'manifest.json') {
        const m = manifest(mode,ceiling);
        if (native) {
          m.version='0.6.0';
          m.logo=origin+'/ideal.png';
          m.background=origin+'/cinema.jpg';
          m.resources=['catalog',{name:'stream',types:['movie','series'],idPrefixes:['tt']}];
          m.catalogs=catalogDefinitions(mode);
          delete m.idPrefixes;
          const language={todos:'os dois idiomas',dub:'áudio em português do Brasil',leg:'legendas em português'}[mode];
          m.description='Filmes e séries com '+language+' até '+(ceiling===2160?'4K':ceiling+'p')+'. Se houver mais de um áudio, escolha a faixa no Stremio.';
        }
        return send(200,m);
      }
      if (action.startsWith('catalog/')) {
        if(!shelf) return missing();
        const [, ,catalog,extra]=action.slice(0,-5).split('/');
        if(!catalogDefinitions(mode).some(c=>c.id===catalog)) return missing();
        const params=new URLSearchParams(extra||'');
        const skip=Number(params.get('skip')||0);
        if(!Number.isInteger(skip)||skip<0) return missing();
        const kind=catalog==='ideal-leg'?'leg':'dub';
        const search=params.get('search')||'';
        const metas=await shelf.list(kind,{origin,ceiling,allowDual:dual==='dual',search,skip});
        if(box)void getStreams.warm(metas.slice(0,search?4:2).map(m=>m.id),search?1:0);
        return send(200,{metas,cacheMaxAge:metas.length>1?120:60});
      }
      let id;
      try { id = decodeURIComponent(encoded); } catch { return missing(); }
      if (!idFormat.test(id) || (type === 'movie' && /:\d+:\d+$/.test(id))) return missing();
      const [choices,times]=await Promise.all([
        getStreams(type,id,{origin,mode,ceiling,allowDual:dual==='dual',analyze:paired(req,type,id,mode,max,dual)}),
        native&&type==='series'?segments(id):[]
      ]);
      const streams=withChapters(native?choices.filter(x=>!x.externalUrl&&!x.infoHash):choices,times);
      send(200,{streams,cacheMaxAge:0,staleRevalidate:0,staleError:0});
    } catch {
      send(502,{streams:[],cacheMaxAge:0,error:'Fontes temporariamente indisponíveis'});
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const cfg = JSON.parse(readFileSync(process.env.CONFIG_PATH || 'config.local.json','utf8'));
    const directory=process.env.STATE_DIRECTORY;
    const owner=process.env.CREDENTIALS_DIRECTORY&&readFileSync(process.env.CREDENTIALS_DIRECTORY+'/owner','utf8').trim();
    const server = app(cfg,fetch,{directory,owner});
    const port = Number(process.env.PORT || 7000);
    server.listen(port,process.env.HOST || '127.0.0.1',()=>console.log('Ideal Stremio ativo na porta',port));
    for (const event of ['SIGINT','SIGTERM']) process.on(event,()=>server.close());
  } catch {
    console.error('Confira o arquivo privado de configuração ou execute npm run setup.');
    process.exitCode = 1;
  }
}
