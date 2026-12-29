import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import {nativeResolver,feature} from './native.mjs';
import { manifest } from './profiles.mjs';
import { resolver, validateSettings } from './providers.mjs';

const html = readFileSync(new URL('../public/configure.html',import.meta.url));
const js = readFileSync(new URL('../public/configure.js',import.meta.url));
const css = readFileSync(new URL('../public/style.css',import.meta.url));
const idFormat = /^(?:tt[0-9]{5,12}|tmdb:[0-9]{1,12})(?::[0-9]{1,4}:[0-9]{1,6})?$/;
const configRoute = /^\/(todos|dub|leg)\/(480|720|1080|2160)\/(dual|single)\/(manifest\.json|configure\/?|catalog\/movie\/ideal-open\.json|stream\/(movie|series)\/([^/]+)\.json)$/;

export function app(settings, request = fetch) {
  const {key,providers,native} = validateSettings(settings);
  const getStreams = native ? nativeResolver(request) : resolver(providers,request);
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    const send = (status,body,type='application/json') => {
      res.writeHead(status,{'Content-Type':type + '; charset=utf-8'});
      res.end(type === 'application/json' ? JSON.stringify(body) : body);
    };
    const missing = () => send(404,{error:'Não encontrado'});
    try {
      if (!['GET','HEAD','OPTIONS'].includes(req.method)) return send(405,{error:'Método não permitido'});
      const path = req.url.split('?')[0];
      if (path === '/health') return send(200,{ok:true});
      if (path === '/style.css') return send(200,css,'text/css');
      if (path === '/configure.js') return send(200,js,'text/javascript');
      if (!path.startsWith('/'+key+'/')) return missing();
      const tail = path.slice(key.length+1);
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
          m.version='0.2.0';
          m.resources=['catalog',{name:'stream',types:['movie','series'],idPrefixes:['tt']}];
          m.catalogs=[{type:'movie',id:'ideal-open',name:'Ideal • Teste de idiomas'}];
          delete m.idPrefixes;
          m.description='Busca própria por título e episódio. Até '+ceiling+'p. Fontes P2P identificadas. Teste com Sintel (2010).';
        }
        return send(200,m);
      }
      if (action.startsWith('catalog/')) return native ? send(200,{metas:[feature]}) : missing();
      let id;
      try { id = decodeURIComponent(encoded); } catch { return missing(); }
      if (!idFormat.test(id) || (type === 'movie' && /:\d+:\d+$/.test(id))) return missing();
      const streams = await getStreams(type,id,{mode,ceiling,allowDual:dual==='dual'});
      send(200,{streams,cacheMaxAge:0,staleRevalidate:0,staleError:0});
    } catch {
      send(502,{streams:[],cacheMaxAge:0,error:'Fontes temporariamente indisponíveis'});
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const cfg = JSON.parse(readFileSync(process.env.CONFIG_PATH || 'config.local.json','utf8'));
    const server = app(cfg);
    const port = Number(process.env.PORT || 7000);
    server.listen(port,process.env.HOST || '127.0.0.1',()=>console.log('Ideal Stremio ativo na porta',port));
    for (const event of ['SIGINT','SIGTERM']) process.on(event,()=>server.close());
  } catch {
    console.error('Confira o arquivo privado de configuração ou execute npm run setup.');
    process.exitCode = 1;
  }
}
