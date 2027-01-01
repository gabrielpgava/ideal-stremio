import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {nativeResolver, matches, feature, resolveTitle} from '../src/native.mjs';
import {app} from '../src/server.mjs';
import {validateSettings} from '../src/providers.mjs';

const key='b'.repeat(48);
const prefs={mode:'todos',ceiling:1080};

test('A fonte nativa funciona sem manifestos de terceiros',async t=>{
  assert.throws(()=>validateSettings({key,native:true,providers:['https://example.org/manifest.json']}));
  const visited=[];
  const server=app({key,native:true},async url=>{
    visited.push(url.host);
    throw Error('Índice temporariamente indisponível');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port+'/'+key+'/todos/1080/dual/';
  const m=await (await fetch(base+'manifest.json')).json();
  assert.equal(m.resources[1].name,'stream');
  const list=await (await fetch(base+'catalog/movie/'+m.catalogs[0].id+'.json')).json();
  assert.equal(list.metas[0].id,feature.id);
  const {streams}=await (await fetch(base+'stream/movie/'+feature.id+'.json')).json();
  assert.ok(streams.every(s=>s.description && !('title' in s)));
  assert.ok(streams.some(s=>s.name.includes('Dublado')));
  assert.ok(streams.some(s=>s.name.includes('Legendado') && s.subtitles?.[0].lang==='por'));
  assert.deepEqual(visited,['apibay.org','api.knaben.org','apibay.org','yts.pw','nyaa.si']);
  assert.equal((await fetch(base.replace(key,'other')+'manifest.json')).status,404);
});

test('Recusa ano, episódio e pacotes incorretos',()=>{
  const movie={name:'Jardim Azul',year:2015};
  assert.ok(matches('Jardim.Azul.2015.1080p.PT-BR',movie));
  assert.ok(!matches('Jardim Azul 2018 Legendado',movie));
  assert.ok(!matches('Jardim Azul 2 2015 Dublado',movie));
  const episode={...movie,episode:'S01E01'};
  assert.ok(matches('Jardim Azul S01E01 1080p',episode));
  for (const s of ['S01E01E02','S01E01-E02','S01E010','S01','S01E04','S02E01'])
    assert.ok(!matches('Jardim Azul '+s+' 1080p',episode));
});

test('Busca própria consulta apenas metadados e índice direto e reusa resultados entre perfis',async ()=>{
  const calls=[];
  const resolve=nativeResolver(async u=>{
    calls.push(u.hostname);
    if (u.hostname==='v3.sg.media-imdb.com') return Response.json({d:[{id:'tt1000000',l:'Jardim Azul',y:2015}]});
    if(u.hostname!=='api.knaben.org') throw Error('Indisponível');
    assert.equal(u.searchParams.get('q'),'Jardim Azul S02E03');
    const hit=(title,hash,seeders=7)=>({title:'Jardim.Azul.S02E03.'+title,hash:hash.repeat(40),seeders,bytes:100000000});
    return Response.json({hits:[hit('PT-BR.720p','a'),hit('Legendado.1080p','b'),hit('Dublado','c',0),
      hit('Unknown','d'),hit('SUBBED','e'),hit('Dublado','f'.repeat(2))]});
  });
  const result=await resolve('series','tt1000000:2:3',prefs);
  assert.equal(result.length,2);
  assert.equal((await resolve('series','tt1000000:2:3',{...prefs,mode:'leg'})).length,1);
  assert.deepEqual(calls,['v3.sg.media-imdb.com','query.wikidata.org','api.knaben.org','apibay.org','eztvx.to','nyaa.si','apibay.org','apibay.org']);
});

test('A opção de teste obedece ao teto de resolução',async ()=>{
  const resolve=nativeResolver(async()=>Response.json({hits:[]}));
  const r=await resolve('movie',feature.id,{mode:'leg',ceiling:720});
  assert.equal(r.some(x=>x.url),false);
  assert.ok(r.every(x=>x.name.includes('Legendado')));
});

test('O registro aberto conhecido de Sintel recebe a legenda do estúdio',async ()=>{
  const resolve=nativeResolver(async()=>Response.json({hits:[
    {title:'Sintel (2010) 720p BRRip x264 -YTS',seeders:3,hash:'a'.repeat(40)}
  ]}));
  const result=await resolve('movie',feature.id,prefs);
  assert.ok(result.find(s=>s.infoHash)?.subtitles?.[0]?.url.endsWith('sintel_pt.srt'));
  assert.equal((await resolve('movie',feature.id,{...prefs,mode:'dub'})).some(s=>s.infoHash),false);
});

test('Título brasileiro, duplicatas, seeds e episódio de três índices diretos',async()=>{
  const resolve=nativeResolver(async u=>{
    switch(u.hostname) {
      case 'v3.sg.media-imdb.com': return Response.json({d:[{id:'tt1000000',l:'Blue Garden',y:2015}]});
      case 'query.wikidata.org':return Response.json({results:{bindings:[{name:{value:'Jardim Azul','xml:lang':'pt-br'}}]}});
      case 'api.knaben.org':return Response.json({hits:u.searchParams.get('q').startsWith('Jardim')?
        [{title:'Jardim Azul S01E01 Dublado 720p',hash:'a'.repeat(40),seeders:80}]:[]});
      case 'apibay.org':return Response.json(['a','b','f'].map((c,i)=>({name:'Jardim Azul S01E01 Dublado '+(i===0?720:1080)+'p',
        info_hash:c.repeat(40),category:'205',imdb:i===2?'tt1234567':'tt1000000',seeders:'8'})));
      case 'eztvx.to':return Response.json({torrents:[1,2].map(n=>({title:'Blue Garden S01E01 PT-BR 1080p',imdb_id:1000000,season:1,episode:n,hash:String(n).repeat(40),seeds:10}))});
      case 'nyaa.si':return new Response('<rss><item><title>[Test] Blue Garden S01E01 720p Legendado</title><nyaa:seeders>4</nyaa:seeders><nyaa:infoHash>'+'d'.repeat(40)+'</nyaa:infoHash></item></rss>');
    }
  });
  const result=await resolve('series','tt1000000:1:1',prefs);
  assert.deepEqual(result.map(x=>x.infoHash[0]),['1','b','a','d']);
  assert.match(result[2].description,/80 fontes/);
  assert.match(result[3].name,/Legendado/);
});

test('YTS exige ID e idioma específico, com legenda do estúdio só para Sintel',async()=>{
  const resolve=nativeResolver(async u=>{
    if(u.hostname!=='yts.pw') throw Error();
    return Response.json({status:'ok',data:{movies:[{imdb_code:feature.id,year:2010,
      torrents:[{hash:'4'.repeat(40),seeds:9,quality:'1080p'}]}]}});
  });
  const result=await resolve('movie',feature.id,prefs);
  assert.ok(result.some(x=>x.infoHash && x.subtitles[0].lang==='por'&&x.description.includes('YTS')));
});

test('Os filtros nativos têm IDs, catálogos e fontes independentes na mesma instalação do servidor',async t=>{
  const server=app({key,native:true},async()=>{throw Error('offline')});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  for(const [mode,language,catalog,other] of [['dub','Dublado','ideal-open','ideal-leg'],['leg','Legendado','ideal-leg','ideal-open']]){
    const get=path=>fetch('http://127.0.0.1:'+server.address().port+'/'+key+'/'+mode+'/2160/dual/'+path+'.json');
    const m=await (await get('manifest')).json();
    assert.equal(m.id,'com.idealopposite.stremio.'+mode);
    assert.equal(m.name,'Ideal • '+language);
    assert.equal(m.version,'0.7.3');
    assert.deepEqual(m.catalogs.map(x=>x.id),[catalog]);
    assert.deepEqual(m.resources[1],{name:'stream',types:['movie','series'],idPrefixes:['tt']});
    assert.equal((await get('catalog/movie/'+other)).status,404);
    assert.equal((await (await get('catalog/movie/'+catalog)).json()).metas[0].id,feature.id);
    const {streams}=await (await get('stream/movie/'+feature.id)).json();
    assert.ok(streams.length>0&&streams.every(s=>s.name.includes(language)&&!s.title&&!s.infoHash&&!s.externalUrl));
  }
});

test('Cinemeta recupera o título se o IMDb falhar, respeitando ID, tipo e ano inicial',async()=>{
  const meta={id:'tt1234567',type:'series',name:'Jardim',releaseInfo:'2020–2023'};
  const request=async u=>{
    if(u.hostname==='v3-cinemeta.strem.io')return Response.json({meta});
    throw Error('timeout');
  };
  const item=await resolveTitle(request,'series','tt1234567:3:7');
  assert.equal(item.year,2020);
  assert.equal(item.episode,'S03E07');
  assert.equal(await resolveTitle(request,'series','tt1234568:3:7'),null);
  assert.equal(await resolveTitle(request,'movie','tt1234567'),null);
});
