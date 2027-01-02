import {catalogStatus,version} from './status.mjs';
import {pipeline} from 'node:stream/promises';
import {popularService} from './popular.mjs';
import {segmentService,withChapters} from './segments.mjs';
import {preferenceStore,defaults,catalogs} from './preferences.mjs';
import {shelves,catalogDefinitions,discovery} from './shelves.mjs';
import { createServer } from 'node:http';
import {createHmac,randomUUID} from 'node:crypto';
import {join} from 'node:path';
import { readFileSync,existsSync,mkdirSync,writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { torBox } from './torbox.mjs';
import {nativeResolver,feature} from './native.mjs';
import { manifest,resolutions } from './profiles.mjs';
import { resolver, validateSettings } from './providers.mjs';

const html = readFileSync(new URL('../public/configure.html',import.meta.url));
const managedHTML=html.toString().replace('<form id="preferences">','<form id="preferences" hidden>');
const js = readFileSync(new URL('../public/configure.js',import.meta.url));
const css = readFileSync(new URL('../public/style.css',import.meta.url));
const assets=new Map(['cinema.jpg','ideal.png','torbox.js','dashboard.js'].map(name=>['/'+name,
  [readFileSync(new URL('../public/'+name,import.meta.url)),name.endsWith('.js')?'text/javascript':name.endsWith('.png')?'image/png':'image/jpeg']]));
const uuidFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const idFormat = /^(?:tt[0-9]{5,12}|tmdb:[0-9]{1,12})(?::[0-9]{1,4}:[0-9]{1,6})?$/;
const configRoute = /^\/(todos|dub|leg)\/(480|720|1080|2160)\/(dual|single)\/(manifest\.json|configure\/?|catalog\/(?:movie|series)\/ideal-[a-z]+(?:\/[^/]{1,500})?\.json|stream\/(movie|series)\/([^/]+)\.json)$/;

async function readJSON(req) {
  const chunks=[];
  let n=0;
  for await (const data of req) {
    if((n+=data.length)>1024) throw Error('Corpo muito grande');
    chunks.push(data);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function app(settings, request = fetch, {directory,owner,popular=false}={}) {
  const {key,providers,native} = validateSettings(settings);
  const segments=segmentService(request);
  const discover=discovery(request);
  const prefs=native&&directory&&preferenceStore(directory);
  let worker,status,playing=0,protectedUntil=0,updatingUntil=0;
  function runtime(box) {
    const shelf=native?shelves(request,feature,box,discover,key=>worker?.read(key)):null;
    const getStreams = native ? nativeResolver(request,box,shelf,key=>worker?.read(key)) : resolver(providers,request);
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
    return {box,shelf,getStreams,paired,scanning:false};
  }
  const primary=runtime(native && owner && directory ? torBox({request,directory}) : null);
  const guest=native ? runtime(null) : null;
  const installations=new Map();
  const admin=id=>createHmac('sha256',owner||key).update('ideal-install:'+id).digest('hex');
  function installation(id,create=false) {
    if(!primary.box)return guest;
    const dir=join(directory,id);
    const cached=installations.get(id);
    if(cached){
      cached.expiry.refresh();
      return cached;
    }
    if(!existsSync(dir)){
      if(!create)return guest;
      mkdirSync(dir,{mode:0o700});
      writeFileSync(join(dir,'audio-quota.local.json'),'[]',{mode:0o600,flag:'wx'});
    }
    // Keep active playback tickets for their two-hour lifetime.
    const current=runtime(torBox({request,directory:dir}));
    current.expiry=setTimeout(()=>installations.delete(id),2*60*60*1000).unref();
    installations.set(id,current);
    return current;
  }
  const server=createServer(async (req, res) => {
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
      // Reserva curta para a troca. A decisão e o bloqueio de novos tickets são síncronos.
      if(path==='/internal/update'&&req.method==='POST'){
        if(!owner||!local||req.socket.remoteAddress!=='127.0.0.1'||req.headers['x-forwarded-for']||
           req.headers.origin||req.headers['x-ideal-owner']!==owner)return missing();
        if(playing||protectedUntil>Date.now())return send(409,{busy:true});
        updatingUntil=Date.now()+30000;
        return send(200,{idle:true});
      }
      if (native && ['/configure','/configure/'].includes(path) && ['GET','HEAD'].includes(req.method)) {
        const id=randomUUID();
        res.writeHead(302,{Location:'/'+id+'/configure'+(prefs?'#torbox='+admin(id):'')});
        return res.end();
      }
      const first=path.split('/')[1];
      const uuid=native && first!==key && uuidFormat.test(first) ? first : null;
      const prefix='/'+(uuid||key);
      const mediaOrigin=uuid?origin+prefix:origin;
      const profileId=uuid||'primary';
      if(req.method==='POST'&&path===prefix+'/preferences'&&prefs){
        if(req.headers.origin!==origin||req.headers['content-type']!=='application/json'||
          (!uuid&&!owner)||req.headers['x-ideal-owner']!==(uuid?admin(uuid):owner))return missing();
        let input;
        try{input=JSON.parse(await readJSON(req));}catch{return send(400,{error:'Pedido inválido'});}
        const saved=prefs.read(profileId);
        if(input?.action==='read')return send(200,{catalogs,defaults,saved,resolutions});
        if(input?.action==='save'||input?.action==='rotate'){
          try{
            const next=prefs.save(profileId,input.settings,input.action==='rotate');
            if(input.action==='rotate')(uuid?installations.get(uuid):primary)?.box?.revoke();
            return send(200,next);
          }catch{return send(400,{error:'Confira as preferências e o espaço do servidor.'});}
        }
        if(input?.action!=='ping'&&(input?.action!=='test'||typeof input.id!=='string'||!/^tt\d{5,12}(:[1-9]\d{0,2}:[1-9]\d{0,3})?$/.test(input.id)))return missing();
        const current=uuid?installation(uuid):primary;
        if(current.scanning)return send(409,{error:'Análise em curso'});
        current.scanning=true;
        try{
          const services=new Map();
          const timed=async(url,options)=>{
            const start=Date.now();
            let ok=false;
            try{
              const result=await request(url,options);
              ok=result.ok||result.status===301;
              return result;
            }finally{
              const host=new URL(url).hostname;
              const prev=services.get(host);
              services.set(host,{host,ok:ok||!!prev?.ok,ms:Math.max(prev?.ms||0,Date.now()-start)});
            }
          };
          const start=Date.now();
          const state=current.box?await current.box.configure('check'):{state:'off'};
          services.set('TorBox',{host:'TorBox',ok:state.state==='ready',off:state.state==='off',ms:Date.now()-start});
          if(input.action==='ping'){
            const result=await timed(new URL('https://v3.sg.media-imdb.com/suggestion/t/tt1727587.json'),
              {signal:AbortSignal.timeout(3000),redirect:'error'}).catch(()=>null);
            await result?.body?.cancel();
            return send(200,{services:[...services.values()]});
          }
          const type=input.id.includes(':')?'series':'movie';
          const resolve=nativeResolver(timed,current.box,current.shelf);
          const rows=await resolve(type,input.id,{...(saved?.settings??defaults),mode:'todos',origin:mediaOrigin,preview:true})
            .catch(()=>null);
          return send(200,{services:[...services.values()],
            count:rows?.filter(x=>!x.infoHash&&!x.externalUrl).length??null});
        }finally{current.scanning=false;}
      }
      if(req.method==='POST'&&path===prefix+'/torbox'&&primary.box) {
        if(req.headers.origin!==origin || req.headers['x-ideal-owner']!==(uuid?admin(uuid):owner) ||
          req.headers['content-type']!=='application/json') return missing();
        try {
          const input=JSON.parse(await readJSON(req));
          let current=uuid?installation(uuid):primary;
          if(uuid&&current===guest&&input.action==='save'){
            // Don't allocate persistent storage for arbitrary public submissions.
            const check=await torBox({request}).configure('save',input.key);
            if(check.state!=='ready')return send(400,{error:'Não foi possível validar a conta TorBox.'});
            current=installation(uuid,true);
          }
          const {box,getStreams}=current;
          if(!box)return missing();
          if(input.action==='scan'||input.action==='coverage'){
            if(current.scanning) return send(409,{error:'Análise em curso'});
            if(typeof input.id!=='string'||!/^tt\d{5,12}(:\d{1,4}:\d{1,5})?$/.test(input.id))return missing();
            current.scanning=true;
            try {
              const type=input.id.includes(':')?'series':'movie';
              if(input.action==='coverage'){
                if(!local||uuid||req.headers['x-forwarded-for']||
                  !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return missing();
                const counts=await getStreams(type,input.id,{mode:'todos',ceiling:2160,allowDual:true,diagnose:true});
                return send(200,counts);
              }
              const list=await getStreams(type,input.id,{mode:'todos',ceiling:1080,allowDual:true,origin:mediaOrigin});
              const reports=[];
              for(const stream of list.filter(x=>x.url?.startsWith(mediaOrigin+'/play/')).slice(0,input.limit===4?4:5)){
                reports.push(await box.scan(stream.url.split('/').pop()));
                if(box.status().state==='paused') break;
              }
              return send(200,{reports,status:box.status()});
            } finally {current.scanning=false;}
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
      const current=uuid?installation(uuid):primary;
      const {box,getStreams,shelf,paired}=current;
      const play=/^\/play\/([a-f0-9]{48})$/.exec(uuid?path.slice(prefix.length):path);
      if(play && box) {
        res.setHeader('Access-Control-Allow-Origin','*');
        if(req.method==='OPTIONS') {res.writeHead(204);return res.end();}
        if(updatingUntil>Date.now())return send(503,{error:'Atualizando o Ideal'});
        if(box.episode(play[1])){
          playing++;
          res.once('close',()=>{
            playing--;
            // A pausa e o buffer podem fechar a conexão durante a validade do ticket.
            protectedUntil=Date.now()+2*60*60*1000;
          });
        }
        // O proxy pode manter conexões abandonadas abertas depois de sair do player.
        res.setTimeout(5*60*1000,()=>res.destroy());
        const abort=new AbortController();
        res.once('close',()=>abort.abort());
        const file=await box.media(play[1],req.headers.range,req.method,abort.signal);
        if(!file) return send(503,{error:'Não foi possível validar o vídeo.'});
        res.writeHead(file.status,file.headers);
        if(!file.body)return res.end();
        if(file.firstRequest)void getStreams.prepareSeries(box.episode(play[1]),true);
        try {await pipeline(file.body,res);} catch {res.destroy();}
        return;
      }
      if (status && (path==='/status'||path==='/status/') && req.method!=='OPTIONS') {
        try {return send(200,await status(),'text/html');}
        catch {return send(503,'Status temporariamente indisponível','text/plain');}
      }
      if (path === '/health') return send(200,{ok:true});
      if (path === '/style.css') return send(200,css,'text/css');
      if (path === '/configure.js') return send(200,js,'text/javascript');
      if (path === '/configure' || path === '/configure/') return send(200,html,'text/html');
      if (!path.startsWith(prefix+'/')) return missing();
      const tail = path.slice(prefix.length);
      if (tail==='/torbox') return send(200,box?box.status():{state:uuid&&primary.box?'off':'disabled'});
      const saved=prefs?.read(profileId);
      if (['/','/configure','/configure/'].includes(tail))return send(200,saved?managedHTML:html,'text/html');
      const guard=saved?.token?'/'+saved.token:'';
      if(!tail.startsWith(guard+'/'))return missing();
      const match = configRoute.exec(tail.slice(guard.length));
      if (!match) return missing();
      const [,mode,max,dual,action,type,encoded] = match;
      if (action.startsWith('configure')) return send(200,saved?managedHTML:html,'text/html');
      res.setHeader('Access-Control-Allow-Origin','*');
      res.setHeader('Access-Control-Allow-Methods','GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Accept');
      if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
      const options={...(saved?.settings??{ceiling:Number(max),allowDual:dual==='dual'}),externalSubs:!!box};
      const {ceiling}=options;
      if (action === 'manifest.json') {
        const m = manifest(mode,ceiling);
        if(uuid)m.id+='.'+uuid;
        if (native) {
          m.version=version;
          m.logo=origin+'/ideal.png';
          m.background=origin+'/cinema.jpg';
          m.resources=['catalog',{name:'stream',types:['movie','series'],idPrefixes:['tt']}];
          m.catalogs=catalogDefinitions(mode,options.catalogs);
          delete m.idPrefixes;
          const language={todos:'os dois idiomas',dub:'áudio em português do Brasil',leg:box?'legenda em português ou busca de legenda no player':'legendas em português'}[mode];
          m.description='Filmes e séries com '+language+(options.limits?' nas resoluções selecionadas':' até '+(ceiling===2160?'4K':ceiling+'p'))+'. Se houver mais de um áudio, escolha a faixa no Stremio.';
        }
        return send(200,m);
      }
      if (action.startsWith('catalog/')) {
        if(!shelf) return missing();
        const [,catalogType,catalog,extra]=action.slice(0,-5).split('/');
        if(!catalogDefinitions(mode,options.catalogs).some(c=>c.id===catalog&&c.type===catalogType)) return missing();
        const params=new URLSearchParams(extra||'');
        const skip=Number(params.get('skip')||0);
        if(!Number.isInteger(skip)||skip<0) return missing();
        const kind=catalog==='ideal-leg'?'leg':'dub';
        const search=params.get('search')||'';
        const metas=await shelf.list(kind,{...options,origin,mode,catalog:catalog.slice(6),search,skip});
        if(box&&catalogType==='movie')void getStreams.warm(metas.slice(0,search?4:2).map(m=>m.id),search?1:0);
        return send(200,{metas,cacheMaxAge:metas.length>1?120:60});
      }
      let id;
      try { id = decodeURIComponent(encoded); } catch { return missing(); }
      if (!idFormat.test(id) || (type === 'movie' && /:\d+:\d+$/.test(id))) return missing();
      const [choices,times]=await Promise.all([
        getStreams(type,id,{...options,origin:mediaOrigin,mode,analyze:paired(req,type,id,mode,max,dual)}),
        native&&type==='series'?segments(id):[]
      ]);
      const streams=withChapters(native?choices.filter(x=>!x.externalUrl&&!x.infoHash):choices,times);
      send(200,{streams,cacheMaxAge:0,staleRevalidate:0,staleError:0});
    } catch {
      send(502,{streams:[],cacheMaxAge:0,error:'Fontes temporariamente indisponíveis'});
    }
  });
  if(popular&&primary.box){
    status=catalogStatus(directory);
    worker=popularService(request,primary.getStreams.preparePublic,segments,console.log,directory);
    server.once('listening',worker.start);
    server.once('close',worker.stop);
  }
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const cfg = JSON.parse(readFileSync(process.env.CONFIG_PATH || 'config.local.json','utf8'));
    const directory=process.env.STATE_DIRECTORY;
    const owner=process.env.CREDENTIALS_DIRECTORY&&readFileSync(process.env.CREDENTIALS_DIRECTORY+'/owner','utf8').trim();
    const server = app(cfg,fetch,{directory:directory||'.ideal-state',owner,popular:true});
    const port = Number(process.env.PORT || 7000);
    server.listen(port,process.env.HOST || '127.0.0.1',()=>console.log('Ideal Stremio ativo na porta',port));
    for (const event of ['SIGINT','SIGTERM']) process.on(event,()=>server.close());
  } catch {
    console.error('Confira o arquivo privado de configuração ou execute npm run setup.');
    process.exitCode = 1;
  }
}
