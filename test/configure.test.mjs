import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Exercise the browser script against the form contract without a browser or network.
test('O configurador restaura o perfil e copia a nova seleção',async ()=>{
  const events={};
  const form={
    elements:{mode:{value:'todos'},max:{value:'1080'},dual:{checked:true}},
    addEventListener:(key,fn)=>{events[key]=fn}
  };
  const fields={form,'#link':{},'#open':{},'#status':{},'#copy':{addEventListener:form.addEventListener}};
  class TestFormData {
    get(k){return form.elements[k].value;}
    has(k){return form.elements[k].checked;}
  }
  let copied;
  const location=new URL('https://example.org/some-key/leg/720/single/configure');
  runInNewContext(readFileSync('public/configure.js','utf8'),{
    location, FormData:TestFormData, document:{querySelector:k=>fields[k]},
    navigator:{clipboard:{writeText:async value=>{copied=value}}}
  });
  assert.equal(fields['#link'].value,'https://example.org/some-key/leg/720/single/manifest.json');
  assert.equal(fields['#open'].textContent,'Instalar Legendado');
  form.elements.mode.value='dub';form.elements.max.value='2160';form.elements.dual.checked=true;
  events.change();
  await events.click();
  assert.equal(copied,'https://example.org/some-key/dub/2160/dual/manifest.json');
  assert.equal(fields['#open'].href,copied.replace('https:','stremio:'));
  assert.equal(fields['#open'].textContent,'Instalar Dublado');
});
