import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nativeResolver} from '../src/native.mjs';
import {episodeFile} from '../src/episodes.mjs';

const imdb='tt1000000',prefs={mode:'dub',ceiling:1080,allowDual:true,origin:'https://example.test'};
const hash=n=>String(n).repeat(40);
const filename=tag=>'Jardim Azul '+tag+' 1080p Dublado.mkv';
const list=['S01E02','S01E03','S02E01','S02E02'];
function source(){
  const state={titles:0,br:0,eztv:0,queries:[],checks:[],tickets:[],scans:0,active:true};
  const request=async (u,opts)=>{
    if(u.hostname==='v3.sg.media-imdb.com'){
      state.titles++;
      return Response.json({d:[{id:imdb,l:'Blue Garden',y:2025}]});
    }
    if(u.hostname==='query.wikidata.org')return Response.json({results:{bindings:[{name:{value:'Jardim Azul'}}]}});
    if(u.hostname==='torrent-indexer.darklyn.org'){
      state.br++;
      const rows=list.map((tag,i)=>({imdb,title:filename(tag),audio:['Português'],info_hash:hash(i+1),seed_count:8,
        files:[{path:filename(tag)}]}));
      return Response.json({results:[...rows,{...rows[1],info_hash:hash(7),files:rows[0].files},
        {...rows[2],info_hash:hash(8),files:[...rows[2].files,{path:'atalho.url'}]}]});
    }
    if(u.hostname==='eztvx.to'){
      state.eztv++;
      return Response.json({torrents:[{imdb_id:1000000,season:1,episode:2,title:filename('S01E03'),hash:hash(6),seeds:22}]});
    }
    if(u.hostname==='api.knaben.org'){
      const q=u.searchParams.get('q');
      if(q.startsWith('Blue'))state.queries.push(q.split(' ').at(-1));
      return Response.json({hits:[]});
    }
    if(u.hostname==='api.tvmaze.com'&&state.calendar)return state.calendar(u,opts);
    throw Error('offline');
  };
  const box={status:()=>({state:state.active?'ready':'paused'}),
    inspect:async(ids,id)=>{
      state.checks.push([ids,id]);
      return new Map(ids.flatMap(h=>{
        const f=episodeFile([{name:filename(list[+h[0]-1])}],id);
        return f?[[h,f]]:[];
      }));
    },
    ticket:(h,id)=>{state.tickets.push([h,id]);return prefs.origin+'/play/opaque'},
    automatic:()=>state.scans++};
  state.create=()=>nativeResolver(request,box);
  state.resolve=state.create();
  state.open=(suffix,analyze=false)=>state.resolve('series',imdb+':'+suffix,{...prefs,analyze});
  return state;
}

test('Reutiliza os anúncios da série entre temporadas sem misturar o episódio, a conta ou os arquivos',async t=>{
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const s=source();
  const answers=await Promise.all(['1:2','1:3','2:1'].map(tag=>s.open(tag)));
  assert.deepEqual(answers.map(a=>a.length),[1,1,1]);
  assert.deepEqual([s.titles,s.br,s.eztv],[1,1,1]);
  assert.deepEqual(s.checks.sort(),[1,2,3].map((n,i)=>[[hash(n)],imdb+':'+['1:2','1:3','2:1'][i]]));
  await s.create()('series',imdb+':1:2',prefs);
  assert.equal(s.br,2);
  now+=600001;
  await s.open('2:2');
  assert.equal(s.br,3);
  assert.equal(s.scans,0);
});
