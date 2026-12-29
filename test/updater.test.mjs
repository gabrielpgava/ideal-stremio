import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {check,files,payload} from '../deploy/verify.mjs';

test('Pacote administrativo publicado tem assinatura válida',()=>{
  assert.ok(check('.',readFileSync('deploy/updater.pub'))>0);
});

test('Atualizador recusa adulteração, chave substituída, retrocesso e geração repetida com outro conteúdo',t=>{
  const dir=mkdtempSync(join(tmpdir(),'ideal-sign-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir,'deploy'));
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  for(const name of files)writeFileSync(join(dir,name),name);
  function issue(generation,key=privateKey){
    const signature=sign(null,payload(dir,generation),key).toString('base64');
    const info={generation,signature};
    writeFileSync(join(dir,'deploy/updater.json'),JSON.stringify(info)+'\n');
    return info;
  }
  const installed=issue(2);
  const run=()=>check(dir,publicKey,installed);
  assert.equal(run(),2);
  issue(1);assert.throws(run,/recusada/);
  issue(3);assert.equal(run(),3);
  for(const name of files){
    writeFileSync(join(dir,name),'alterado');
    assert.throws(run,/inválida/);
    writeFileSync(join(dir,name),name);
  }
  writeFileSync(join(dir,'install.sh'),'outro');
  issue(2);assert.throws(run,/recusada/);
  issue(3,generateKeyPairSync('ed25519').privateKey);assert.throws(run,/inválida/);
});
