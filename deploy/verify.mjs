// O timer sempre inicia a verificação com a cópia e a chave já instaladas.
import {createHash,verify} from 'node:crypto';
import {readFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

export const files=['install.sh','deploy/install.sh','deploy/update.sh','deploy/runtime.sh','deploy/https.sh',
  'deploy/ideal-stremio.service','deploy/ideal-update.service','deploy/ideal-update.timer',
  'deploy/verify.mjs','deploy/updater.pub'];

function read(path){
  const stat=lstatSync(path);
  if(!stat.isFile()||stat.size>1024*1024)throw Error('Arquivo administrativo inválido');
  return readFileSync(path);
}
export function payload(root,generation){
  if(!Number.isSafeInteger(generation)||generation<1)throw Error('Geração inválida');
  const hashes=files.map(name=>[name,createHash('sha256').update(read(join(root,name))).digest('hex')]);
  return Buffer.from(JSON.stringify(['ideal-updater-v1',generation,hashes]));
}
export function check(root,key,previous){
  const text=read(join(root,'deploy/updater.json')).toString();
  const {generation,signature}=JSON.parse(text);
  if(text!==JSON.stringify({generation,signature})+'\n'||Buffer.from(signature,'base64').toString('base64')!==signature)
    throw Error('Assinatura inválida');
  if(!verify(null,payload(root,generation),key,Buffer.from(signature,'base64')))throw Error('Assinatura inválida');
  if(previous){
    if(!Number.isSafeInteger(previous.generation)||generation<previous.generation||
        (generation===previous.generation&&signature!==previous.signature))throw Error('Geração recusada');
  }
  return generation;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const previous=process.argv[2]?JSON.parse(read(process.argv[2])):null;
    console.log(check('.',read(new URL('./updater.pub',import.meta.url)),previous));
  }catch{
    console.error('Pacote administrativo recusado. Confira a assinatura e a geração.');
    process.exitCode=1;
  }
}
