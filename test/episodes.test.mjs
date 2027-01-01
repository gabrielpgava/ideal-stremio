import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {episodeFile,episodeMatch} from '../src/episodes.mjs';
import {app} from '../src/server.mjs';
import {nativeResolver} from '../src/native.mjs';

const prefs={mode:'todos',ceiling:1080,allowDual:true};
test('Uma instalação separa filmes por idioma e mantém o link de reprodução da ficha',async t=>{
  const key='e'.repeat(48);
  const server=app({native:true,key},async u=>{
    if(u.hostname!=='apibay.org'||u.searchParams.get('cat')!=='201,207') throw Error('offline');
    const release=(name,n)=>({imdb:'tt100000'+n,category:'201',seeders:'12',info_hash:String(n).repeat(40),name});
    return Response.json([release('O Ver&atilde;o (2015) 1080p Dublado',1),
      release('Outra Vida 2025 720p Legendado',2),release('Fora 2024 2160p Dublado',3),
      release('Outro 2020 1080p HD',4)]);
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const get=async path=>(await fetch('http://127.0.0.1:'+server.address().port+'/'+key+'/todos/1080/dual/'+path+'.json')).json();
  const manifest=await get('manifest');
  assert.equal(manifest.id,'com.idealopposite.stremio.todos');
  assert.deepEqual(manifest.catalogs.map(c=>c.id),['ideal-open','ideal-leg']);
  const dub=await get('catalog/movie/ideal-open');
  assert.deepEqual(dub.metas.map(x=>x.name),['O Verão','Sintel']);
  assert.deepEqual((await get('catalog/movie/ideal-leg')).metas.map(x=>x.name),['Outra Vida','Sintel']);
  assert.equal((await get('catalog/movie/ideal-open/search=verao')).metas.length,1);
  assert.equal((await get('catalog/movie/ideal-open/skip=100')).metas.length,0);
  assert.deepEqual((await get('stream/movie/'+dub.metas[0].id)).streams,[]);
});

test('O arquivo de Dexter precisa corresponder à segunda temporada e ao episódio 3',()=>{
  const m={name:'Dexter: Resurrection',aliases:['Dexter: Ressurreição'],year:2025,season:2,number:3};
  for(const s of ['S02E03','T02 EP03','02x03','S2E3']) {
    assert.equal(episodeMatch('Dexter Ressurreição '+s+' 1080p Dublado',m),'episode');
  }
  for(const s of ['S02E02','S01E03','S02E03-E04','S02E030','S02E03E04','S02E03-04']) {
    assert.ok(!episodeMatch('Dexter Resurrection '+s+' 1080p Dublado',m));
  }
  assert.equal(episodeMatch('Dexter Resurrection 2ª Temporada Completa Dublado',m),'pack');
  const files=[{name:'s02e02.mkv'},{name:'s02e03.mkv'},{name:'sample.s02e03.mkv'}];
  assert.equal(episodeFile(files,'tt33043892:2:3',true).name,'s02e03.mkv');
  assert.equal(episodeFile(files,'tt33043892:2:4',true),null);
});

test('Pacote só por TorBox com arquivo confirmado e continuidade entre indexadores',async()=>{
  const hash='c'.repeat(40);
  const request=async u=>{
    if(u.hostname==='v3.sg.media-imdb.com')return Response.json({d:[{id:'tt33043892',l:'Dexter: Resurrection',y:2025}]});
    if(u.hostname==='apibay.org'&&u.searchParams.get('q')==='Dexter Ressurreição Dublado') return Response.json([
      {name:'Dexter Ressurreição S02 1080p Dublado',imdb:'tt33043892',category:205,info_hash:hash,seeders:6}]);
    throw Error('offline');
  };
  const box={inspect:async(ids,id)=>id.endsWith(':5')?new Map():new Map([[hash,{name:'Dexter S02E0'+id.at(-1)+'.mkv'}]]),
    cached:async hashes=>new Set(hashes),ticket:()=> 'https://example.test/play/1'};
  const resolve=nativeResolver(request,box);
  const a=await resolve('series','tt33043892:2:3',prefs),b=await resolve('series','tt33043892:2:4',prefs);
  assert.equal(a.length,1);assert.match(a[0].name,/Dublado.*\n1080p.*TorBox/);
  assert.equal(a[0].behaviorHints.bingeGroup,b[0].behaviorHints.bingeGroup);
  assert.equal((await resolve('series','tt33043892:2:5',prefs)).length,0);
  assert.equal((await nativeResolver(request)('series','tt33043892:2:3',prefs)).length,0);
});

test('Separa anúncios do filme e do episódio sem escolher pelo tamanho',()=>{
  const ad={name:'Pasta/ACESSE O OFICIAL – Portal.SE.mp4',size:2400740};
  const film={name:'Pasta/Jardim.2023.1080p.DUAL.mkv',size:3543944399};
  const ep={name:'Jardim.S02E04.mkv'};
  assert.equal(episodeFile([ad,film],'tt1234567'),film);
  assert.equal(episodeFile([ad],'tt1234567'),null);
  assert.equal(episodeFile([ep,{name:'Visite_nosso_site_oficial.S02E04.mp4'}],'tt1234567:2:4'),ep);
  assert.equal(episodeFile([ad,ep],'tt1234567:2:5'),null);
  for(const name of ['Outro.mp4','O Oficial 2023.mkv','ACESSE O OFICIAL.exe.mp4'])
    assert.equal(episodeFile([film,ad,{name,size:2400740}],'tt1234567'),null);
});
