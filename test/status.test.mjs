import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {app} from '../src/server.mjs';
import {catalogCache} from '../src/catalog-cache.mjs';
import {catalogStatus} from '../src/status.mjs';

test('Status público agrega séries, ignora repetições e não expõe fichas ou credenciais',async t=>{
  const directory=mkdtempSync(join(tmpdir(),'ideal-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const disk=catalogCache(directory),key='b'.repeat(48);
  assert.match(await catalogStatus(directory)(),/Iniciando|Pausa por falta de espaço/);
  for(const id of ['movie/tt1234567','movie/tt1234567','series/tt1234568:1:1','series/tt1234568:2:1'])
    disk.store(id,[{streams:[{infoHash:'a'.repeat(40)}]}]);
  const lane={offset:50,pending:[]},now=Date.now();
  disk.checkpoint({turn:3,processed:3,movie:lane,series:lane,since:now-4000000,recent:[now-4000000,now-50000,now]});
  const server=app({key,native:true},async()=>{throw Error('offline')},{directory,owner:key,popular:true});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port+'/status';
  const res=await fetch(url);
  assert.equal(res.status,200);
  const html=await res.text();
  assert.match(html,/Filmes<\/dt><dd>1.*Séries<\/dt><dd>1.*Episódios<\/dt><dd>2/s);
  assert.match(html,/500 h/);
  assert.doesNotMatch(html,/tt123|a{40}|b{48}|infoHash/);
  assert.equal((await fetch(url+'/',{method:'HEAD'})).status,200);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
