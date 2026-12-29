import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,renameSync,writeFileSync,lstatSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';

const day=24*60*60*1000;
const digest=value=>createHash('sha256').update(value).digest('hex');
const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

// An owner opts in by provisioning a private empty JSON array. Never reset a broken ledger.
export function audioQuota(directory,clock) {
  const path=directory&&join(directory,'audio-quota.local.json');
  function read(){
    if(!path)return;
    try{
      const file=lstatSync(path);
      if(!file.isFile()||(file.mode&0o077)||file.size>4096)return;
      const entries=JSON.parse(readFileSync(path,'utf8'));
      if(!Array.isArray(entries)||entries.length>5||entries.some(x=>!valid(x?.title)||!valid(x?.file)||
         !Number.isSafeInteger(x.at)||x.at<=0||x.at>clock()))return;
      return entries.filter(x=>clock()-x.at<day);
    }catch{return;}
  }
  // Synchronous reservation in the single service process, before the POST, even on timeout.
  function reserve(id,hash,commit=true){
    const rows=read(),title=digest(id),file=digest(hash);
    if(!rows||rows.length>=5||rows.filter(x=>x.title===title).length>=2||rows.some(x=>x.file===file))return false;
    if(!commit)return true;
    const tmp=path+'.'+randomBytes(8).toString('hex');
    try{
      rows.push({title,file,at:clock()});
      writeFileSync(tmp,JSON.stringify(rows),{mode:0o600,flag:'wx',flush:true});
      renameSync(tmp,path);
      return true;
    }catch{
      try{rmSync(tmp,{force:true});}catch{}
      return false;
    }
  }
  return {configured:()=>!!path&&existsSync(path),enabled:()=>!!read(),reserve};
}
