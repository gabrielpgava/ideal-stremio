import {existsSync,mkdirSync,readFileSync,readdirSync,renameSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {res,resolutions} from './profiles.mjs';

export const catalogs={
  language:'Por idioma',top:'Em alta',new:'Lançamentos',digital:'Cinema em casa',
  series:'Séries em destaque',br:'Cinema brasileiro',best:'Mais bem avaliados',
  family:'Família',ready:'Disponíveis agora',now:'Sessão do momento'
};
export const defaults={ceiling:1080,preferred:1080,qualities:[480,720,1080],fallback:true,
  allowDual:true,priority:'dub',maxGB:10,maxPerGroup:3,style:'standard',catalogs:['language','top','series']};

export function validate(p){
  const subset=(a,values)=>Array.isArray(a)&&a.length<=values.length&&new Set(a).size===a.length&&a.every(x=>values.includes(x));
  const custom=p&&Object.hasOwn(p,'limits');
  const values=custom?resolutions:res;
  const validLimits=custom?
    p.limits&&typeof p.limits==='object'&&!Array.isArray(p.limits)&&
    Object.keys(p.limits).length===values.length&&values.every(q=>Number.isSafeInteger(p.limits[q])&&p.limits[q]>=0):
    [3,6,12,0].includes(p?.maxPerGroup);
  if(!p||!validLimits||Object.keys(p).length!==Object.keys(defaults).length||
    !subset(p.qualities,values)||!p.qualities.includes(p.preferred)||
    (custom?p.fallback||p.ceiling!==Math.max(...p.qualities,p.qualities.includes(-1)?9999:0):!res.includes(p.ceiling))||
    p.qualities.some(q=>q>p.ceiling)||typeof p.fallback!=='boolean'||typeof p.allowDual!=='boolean'||
    !['dub','leg'].includes(p.priority)||![0,5,10,20,40].includes(p.maxGB)||
    !['compact','standard','detailed'].includes(p.style)||
    !subset(p.catalogs,Object.keys(catalogs)))throw Error('Preferências inválidas');
  return p;
}

export function preferenceStore(directory){
  const root=join(directory,'preferences');
  const path=id=>join(root,id+'.local.json');
  function read(id){
    try{
      const {settings,token}=JSON.parse(readFileSync(path(id),'utf8'));
      if(token!==''&&!/^[a-f0-9-]{36}$/.test(token))throw Error('Link inválido');
      return {settings:validate(settings),token};
    }catch(e){if(e.code!=='ENOENT')throw e;}
  }
  function save(id,settings,rotate){
    const previous=read(id);
    const data={settings:validate(settings),token:rotate?randomUUID():previous?.token||''};
    mkdirSync(root,{recursive:true,mode:0o700});
    // A página pública cria UUIDs sem conta. Limite o espaço reservado aos perfis.
    if(!existsSync(path(id))&&readdirSync(root).length>=10000)throw Error('Limite de perfis');
    const file=path(id);
    writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600});
    renameSync(file+'.tmp',file);
    return data;
  }
  return {read,save};
}
