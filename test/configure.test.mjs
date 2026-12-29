import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script=readFileSync('public/configure.js','utf8');
const key='x'.repeat(48);
test('A entrada pública aceita link privado sem encaminhar o segredo administrativo',async()=>{
  let submit, destination;
  const fields={'#access':{},'#login':{addEventListener:(_,fn)=>submit=fn},'#access-key':{},'#error':{}};
  runInNewContext(script,{
    location:{pathname:'/configure',assign:path=>destination=path},
    document:{querySelector:k=>fields[k]},fetch:async path=>({ok:path.startsWith('/'+key+'/')})
  });
  for(const [value,path] of [['inválido',undefined],[key,'/'+key+'/configure'],
    ['https://example.org/'+key+'/leg/720/single/manifest.json#torbox=private','/'+key+'/leg/720/single/configure']]){
    fields['#access-key'].value=value;
    await submit({preventDefault(){}});
    assert.equal(destination,path);
  }
});

test('Os dois links restauram e atualizam as preferências e copiam o manifesto correto',async()=>{
  const changes=[];
  const form={elements:{max:{},dual:{}},addEventListener:(_,fn)=>changes.push(fn)};
  const fields={'#preferences':form,'#install':{}};
  for(const id of ['#dub','#leg','#todos']){
    const panel={'.link':{},input:{},output:{},'.primary':{},'.app':{},button:{addEventListener:(_,fn)=>panel.copy=fn}};
    panel.querySelector=k=>panel[k];
    fields[id]=panel;
  }
  let copied;
  const clipboard={writeText:async value=>{copied=value}};
  const location=new URL('https://example.org/'+key+'/leg/720/single/configure');
  runInNewContext(script,{location,document:{querySelector:k=>fields[k]},
    navigator:{clipboard}});
  for (const profile of ['dub','leg','todos']) {
    assert.equal(fields['#'+profile].input.value,location.origin+'/'+key+'/'+profile+'/720/single/manifest.json');
  }
  form.elements.max.value='2160';
  form.elements.dual.checked=true;
  changes.forEach(fn=>fn());
  for(const profile of ['dub','leg','todos']){
    const panel=fields['#'+profile];
    await panel.copy();
    assert.equal(copied,location.origin+'/'+key+'/'+profile+'/2160/dual/manifest.json');
    assert.equal(panel['.app'].href,copied.replace('https:','stremio:'));
    assert.equal(panel['.primary'].href,'https://web.stremio.com/#/addons?addon='+encodeURIComponent(copied));
  }
  const dub=fields['#dub'];
  let selected=false;
  clipboard.writeText=async()=>{throw Error('blocked')};
  dub.input.focus=()=>assert.equal(dub['.link'].open,true);
  dub.input.select=()=>{selected=true};
  await dub.copy();
  assert.ok(selected);
  assert.match(dub.output.textContent,/Copie/);
});
