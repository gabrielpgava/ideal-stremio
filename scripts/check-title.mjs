// Aggregate release metadata only. Does not read any credentials or request media.
import {resolveTitle} from '../src/native.mjs';
import {get,matches} from '../src/indexes.mjs';
for(const id of process.argv.slice(2,8)){
  if(!/^tt\d{5,12}(:\d{1,3}:\d{1,4})?$/.test(id)) continue;
  const media=await resolveTitle(fetch,id.includes(':')?'series':'movie',id).catch(()=>null);
  if(!media){console.log('Missing',id);continue;}
  console.log(media.name,media.episode??media.year,media.aliases?.[0]??'');
  const term=(media.aliases?.[0]??media.name);
  const k=async(q,c)=>(await get(fetch,'https://api.knaben.org/v2/search',{q,c,o:'seeders',s:100})).hits;
  const p=async q=>(await get(fetch,'https://apibay.org/q.php',{q,cat:200})).map(r=>({...r,title:r.name}));
  const lookups=[
    ['TPB',p(media.imdb)],['TPBbr',p(term+' Dublado')],
    ['Kn',k(media.name+' '+(media.episode??media.year),media.episode?2000000:3000000)],
    ['KnBR',k(term+' '+(media.episode?.slice(0,3)??'')+' Dublado',media.episode?2000000:3000000)],
    ['KnPT',k(media.name+' PT-BR',media.episode?2000000:3000000)]
  ];
  const responses=await Promise.allSettled(lookups.map(x=>x[1]));
  responses.forEach(({value:rows},i)=>{
    const key=lookups[i][0];
    if(!Array.isArray(rows)) return console.log(key,'unavailable');
    const pt=rows.filter(x=>/dublad|legendad|pt[. _-]?br|portugu|brazil|\bdual\b/i.test(x.title));
    const single=pt.filter(x=>matches(x.title,media));
    const tags=pt.slice(0,2).map(x=>x.title.replace(/[^a-z0-9 ._-]/ig,'').slice(0,54));
    console.log(key,rows.length,pt.length,single.length,tags.join(' / '));
  });
}
