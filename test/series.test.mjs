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
      if(q.startsWith('Blue')&&/S\d+E\d+$/.test(q))state.queries.push(q.split(' ').at(-1));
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

const tick=()=>new Promise(resolve=>setImmediate(resolve));
function calendar(episodes,external=imdb) {
  return (url,options)=>{
    assert.equal(options.headers.authorization,undefined);
    if(url.pathname==='/lookup/shows'){
      assert.equal(options.redirect,'manual');
      assert.equal(url.searchParams.get('imdb'),imdb);
      return new Response(null,{status:301,headers:{location:'https://api.tvmaze.com/shows/99'}});
    }
    assert.equal(url.href,'https://api.tvmaze.com/shows/99?embed=episodes');
    assert.equal(options.redirect,'error');
    return Response.json({id:99,externals:{imdb:external},_embedded:{episodes}});
  };
}
const regular=(season,number)=>({season,number,type:'regular',airstamp:'2020-01-09T10:00:00Z'});
const aired=[regular(1,2),regular(1,3),regular(2,1),regular(2,2)];

test('A ficha não espera o calendário. A fila cruza temporadas sem tocar na conta nem gerar links',async t=>{
  let now=Date.now(),release,lookups=0;
  t.mock.method(Date,'now',()=>now);
  const s=source(),wait=new Promise(r=>{release=r});
  s.calendar=async(u,opts)=>{
    lookups++;
    await wait;
    return calendar([...aired,regular(2,2),regular(0,1),regular(2,0),{...regular(2,3),type:'special'},
      {...regular(2,4),airstamp:'2999-01-01T00:00:00Z'}, {...regular(2,5),airstamp:null}])(u,opts);
  };
  assert.equal((await s.open('1:3',true)).length,1);
  assert.equal(lookups,1);
  assert.deepEqual(s.queries,['S01E03']);
  release();
  await tick();
  assert.deepEqual(s.queries,['S01E03','S02E01']);
  await s.resolve.warm([],0);
  assert.equal(s.queries.length,2);
  for(let n=0;n<4;n++){
    now+=5100;
    await s.resolve.warm([],0);
  }
  assert.deepEqual(s.queries,['S01E03','S02E01','S02E02','S01E02']);
  assert.deepEqual([s.checks.length,s.tickets.length,s.scans],[1,1,1]);
  assert.equal((await s.open('2:1',true)).length,1);
  await tick();
  assert.equal(lookups,2);
  assert.equal(s.queries.length,4);
  assert.equal(s.br,1);
  assert.deepEqual(s.tickets.at(-1),[hash(3),imdb+':2:1']);
  assert.equal(s.checks.length,2);
});

test('Calendário fora da origem, sem vínculo ou indisponível não contamina a ficha',async()=>{
  for(const fn of [
    ()=>new Response(null,{status:301,headers:{location:'https://api.tvmaze.com.evil.test/shows/1'}}),
    ()=>new Response('99'),()=>new Response(null,{status:429}),
    calendar(aired,'tt9999999'),calendar([regular(6,1)]),()=>{throw Error('offline')}
  ]){
    const s=source();
    s.calendar=fn;
    assert.equal((await s.open('1:2',true)).length,1);
    await tick();
    assert.deepEqual(s.queries,['S01E02']);
    assert.equal((await s.open('1:3')).length,1);
    assert.deepEqual(s.queries,['S01E02','S01E03']);
  }
});

test('Conta pausada interrompe a fila e consulta avulsa não a reinicia',async t=>{
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const s=source();
  s.calendar=calendar(aired);
  await s.open('1:2');
  await tick();
  assert.deepEqual(s.queries,['S01E02']);
  await s.open('1:2',true);
  await tick();
  assert.deepEqual(s.queries,['S01E02','S01E03']);
  s.active=false;
  now+=5100;
  await s.resolve.warm([],0);
  s.active=true;
  await s.resolve.warm([],0);
  assert.equal(s.queries.length,2);
});

test('O primeiro trecho respeita o calendário e só presume o próximo número se ele faltar',async()=>{
  const s=source();
  s.calendar=calendar(aired);
  await s.resolve.prepareSeries(imdb+':1:3',true);
  await tick();
  assert.deepEqual(s.queries,['S02E01']);
  s.active=false;
  await s.resolve.warm([],0);
  const fallback=source();
  await fallback.resolve.prepareSeries(imdb+':1:2',true);
  assert.deepEqual(fallback.queries,['S01E03']);
});

test('Séries longas usam uma janela de buscas e uma ficha distante ainda tem prioridade',async t=>{
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const s=source();
  s.calendar=calendar(Array.from({length:100},(_,i)=>regular(1,i+1)));
  await s.open('1:2',true);
  await tick();
  assert.deepEqual(s.queries,['S01E02','S01E03']);
  await s.open('1:90');
  assert.equal(s.queries.at(-1),'S01E90');
  for(let n=0;n<35;n++){
    now+=5100;
    await s.resolve.warm([],0);
  }
  assert.equal(s.queries.length,27);
  assert.equal(s.queries.at(-1),'S01E27');
  assert.equal(s.br,1);
  assert.equal(s.tickets.length,1);
});
