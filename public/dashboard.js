(async()=>{
  const owner=new URLSearchParams(location.hash.slice(1)).get('torbox');
  if(key==='configure'||!owner)return;
  const el=id=>document.getElementById(id);
  const form=el('preferences');
  const {dual}=form.elements;
  const root='/'+key+'/';
  async function post(action,data){
    const response=await fetch(root+'preferences',{method:'POST',
      headers:{'Content-Type':'application/json','X-Ideal-Owner':owner},
      body:JSON.stringify({action,...data})});
    if(!response.ok)throw Error();
    return response.json();
  }
  el('install').hidden=true;
  el('loading').textContent='Carregando preferências…';
  let config;
  try{config=await post('read');}
  catch{
    el('loading').textContent='Não foi possível abrir as preferências. Confira o endereço de administração e recarregue.';
    return;
  }
  el('loading').textContent='';
  const {catalogs,defaults}=config;
  let saved=config.saved;
  el('managed').hidden=true;
  const dashboard=el('dashboard');
  el('audio-options').append(dual.parentElement);
  form.hidden=true;
  const names={4320:'8K',2160:'4K',1440:'1440p',1080:'1080p',720:'720p',480:'480p',0:'Desconhecida','-1':'Outras'};
  const pref=el('preferred');
  const rows=config.resolutions.map(q=>{
    const name=names[q]||q+'p';
    const option=new Option(name,q);
    pref.append(option);
    const row=el('quality-row').content.firstElementChild.cloneNode(true);
    const [toggle,minus,plus,all]=row.querySelectorAll('button');
    const number=row.querySelector('input');
    row.querySelector('strong').textContent=name;
    const extra=![2160,1080,720,480].includes(q);
    el(extra?'additional':'allowed').append(row);
    for(const [control,label] of [[minus,'Diminuir'],[plus,'Aumentar'],[all,'Sem limite'],[number,'Quantidade']])
      control.setAttribute('aria-label',label+' · '+name);
    toggle.onclick=()=>{
      if(toggle.ariaPressed==='true'&&rows.filter(x=>x.toggle.ariaPressed==='true').length===1){
        el('quality-note').textContent='Ative outra resolução antes de desligar esta.';
        return;
      }
      toggle.ariaPressed=String(toggle.ariaPressed!=='true');
      refresh();
    };
    minus.onclick=()=>{number.stepDown();refresh();};
    plus.onclick=()=>{number.stepUp();refresh();};
    all.onclick=()=>{all.ariaPressed=String(all.ariaPressed!=='true');refresh();};
    number.oninput=refresh;
    return {q,option,toggle,number,minus,plus,all,extra};
  });
  function order(){
    const rows=[...el('catalogs').children];
    rows.forEach((row,i)=>{
      row.children[1].disabled=!i;
      row.children[2].disabled=i===rows.length-1;
    });
  }
  function render(p){
    dual.checked=p.allowDual;
    pref.value=p.preferred;
    el('size').value=p.maxGB?p.maxGB+' GB':'0';
    el('style').value=p.style;
    el('priority').value=p.priority;
    for(const {q,toggle,number,all} of rows){
      const limit=p.limits?.[q]??p.maxPerGroup;
      toggle.ariaPressed=String(p.qualities.includes(q)||(!p.limits&&p.qualities.includes(480)&&
        (q===360||q===576)&&q<=p.ceiling));
      number.value=limit||3;
      all.ariaPressed=String(limit===0);
    }
    el('catalogs').replaceChildren();
    for(const id of new Set([...p.catalogs,...Object.keys(catalogs)])){
      const row=document.createElement('div');
      row.className='catalog-row';
      const label=document.createElement('label');
      label.className='row';
      const input=document.createElement('input');
      input.type='checkbox';
      input.value=id;
      input.checked=p.catalogs.includes(id);
      label.append(input,catalogs[id]);
      row.append(label);
      for(const up of [true,false]){
        const button=document.createElement('button');
        button.textContent=up?'↑':'↓';
        button.setAttribute('aria-label',(up?'Subir ':'Descer ')+catalogs[id]);
        button.onclick=()=>{
          if(up)row.previousElementSibling.before(row);
          else row.nextElementSibling.after(row);
          order();
          button.disabled?input.focus():button.focus();
          refresh();
        };
        row.append(button);
      }
      el('catalogs').append(row);
    }
    order();
    refresh();
  }
  function settings(){
    const qualities=rows.filter(x=>x.toggle.ariaPressed==='true').map(x=>x.q);
    const limits=Object.fromEntries(rows.map(({q,number,all})=>[q,all.ariaPressed==='true'?0:+number.value]));
    return {ceiling:Math.max(...qualities,qualities.includes(-1)?9999:0),preferred:+pref.value,
      qualities,fallback:false,allowDual:dual.checked,priority:el('priority').value,maxGB:parseInt(el('size').value,10),
      limits,style:el('style').value,
      catalogs:[...el('catalogs').querySelectorAll('input:checked')].map(i=>i.value)};
  }
  function refresh(){
    el('rotation').textContent='';
    let extraCount=0;
    for(const {option,toggle,number,minus,plus,all,extra} of rows){
      const off=toggle.ariaPressed!=='true';
      if(extra&&!off)extraCount++;
      option.disabled=all.disabled=off;
      const unlimited=all.ariaPressed==='true';
      number.disabled=plus.disabled=off||unlimited;
      minus.disabled=number.disabled||+number.value<=1;
      if(number.disabled&&(!Number.isSafeInteger(+number.value)||+number.value<1))number.value=3;
    }
    el('extra-count').textContent=extraCount?'· '+extraCount+(extraCount===1?' ativa':' ativas'):'';
    if(!pref.value||pref.selectedOptions[0].disabled)pref.value=rows.find(x=>!x.option.disabled).q;
    const p=settings();
    const valid=rows.every(({number})=>Number.isSafeInteger(+number.value)&&+number.value>0);
    el('quality-note').textContent=valid?'':'Digite uma quantidade inteira a partir de 1.';
    const dirty=JSON.stringify(p)!==JSON.stringify(saved?.settings);
    el('apply').disabled=!dirty||!valid;
    el('rotate').disabled=dirty;
    el('feedback').textContent=dirty?'Salve para aplicar as alterações aos dois addons.':'Preferências salvas.';
    el('overview').textContent=[p.qualities.length===1?'1 resolução':p.qualities.length+' resoluções',
      p.maxGB?p.maxGB+' GB por arquivo':'Tamanho livre',p.catalogs.length+' listas'].join(' · ');
    for(const b of el('presets').children)b.setAttribute('aria-pressed',String(+b.dataset.max===p.ceiling&&
      p.preferred===p.ceiling&&+b.dataset.size===p.maxGB&&rows.every(({q})=>p.qualities.includes(q)===(q>=360&&q<=p.ceiling))));
    const dub=p.priority==='dub';
    el('preview').textContent=['Ideal • '+(dub?'🇧🇷 Dublado':'🌎 Legendado'),(p.preferred===-1?'900p':p.preferred===0?'Resolução desconhecida':pref.selectedOptions[0].text)+' • ⚡ TorBox',
      p.style!=='compact'?'⭐ Sugestão · 🎬 T2 E3 · 💾 2,40 GB':'',dub?'':'🔊 Áudio em inglês · 💬 Legenda em português',
      p.style==='detailed'?'Áudio verificado: '+(dub?'português do Brasil':'inglês')+' · H.264 · MKV':''].filter(Boolean).join('\n');
  }
  function links(){
    form.dataset.fixed='yes';
    form.dataset.token=saved.token;
    form.dispatchEvent(new Event('change'));
    el('install').hidden=false;
  }
  async function save(rotate){
    if(rotate&&!confirm('Invalidar os links de instalação e exigir a reinstalação dos addons?'))return;
    const target=el(rotate?'rotation':'feedback');
    const data=settings();
    const reinstall=JSON.stringify(data.catalogs)!==JSON.stringify(saved?.settings.catalogs);
    dashboard.inert=true;
    el('rotate').disabled=true;
    target.textContent='Salvando…';
    try{
      saved=await post(rotate?'rotate':'save',{settings:data});
      links();
      refresh();
      target.textContent=rotate?'Links antigos desativados. Reinstale os addons.':
        reinstall?'Salvo. Instale ou reinstale os addons para atualizar as fileiras.':'Salvo. As próximas buscas usarão suas preferências.';
    }catch{target.textContent='Não foi possível salvar. Confira a conexão e tente novamente.';}
    finally{dashboard.inert=false;el('rotate').disabled=!el('apply').disabled;}
  }
  dashboard.addEventListener('change',refresh);
  el('apply').onclick=()=>save(false);
  el('rotate').onclick=()=>save(true);
  el('reset').onclick=()=>render(defaults);
  for(const button of el('presets').children)button.onclick=()=>{
    const ceiling=+button.dataset.max;
    render({...settings(),ceiling,preferred:ceiling,maxGB:+button.dataset.size,
      qualities:config.resolutions.filter(q=>q>=360&&q<=ceiling)});
  };
  dashboard.hidden=el('tools').hidden=false;
  render(saved?.settings??defaults);
  if(saved)links();
  const health=async()=>{
    const start=performance.now();
    const response=await fetch('/health');
    if(!response.ok)throw Error();
    el('health').textContent='Ideal online · '+Math.round(performance.now()-start)+' ms';
  };
  health().catch(()=>el('health').textContent='Sem conexão');
  for(const action of ['ping','movie','series'])el(action).onclick=async()=>{
    const out=el('diagnostic');
    const id=el('sample').value.trim()||(action==='movie'?'tt1727587':'tt33043892:2:3');
    if(action!=='ping'&&!(action==='movie'?/^tt\d{5,12}$/:/^tt\d{5,12}:[1-9]\d{0,2}:[1-9]\d{0,3}$/).test(id)){
      out.textContent='Confira o ID do '+(action==='movie'?'filme.':'episódio.');return;
    }
    const buttons=el('tools').querySelectorAll('.actions button');
    buttons.forEach(b=>b.disabled=true);
    out.textContent='Consultando…';
    try{
      await health();
      if(action==='ping'){
        const r=await post('ping');
        out.textContent=el('health').textContent+'\n'+r.services.map(line).join('\n');
      }else{
        const r=await post('test',{id});
        out.textContent=[id+' · '+(r.count===null?'Busca indisponível':r.count+' opções'),
          ...r.services.map(line)].join('\n');
      }
    }catch{out.textContent='Não foi possível concluir o teste. Tente novamente.';}
    finally{buttons.forEach(b=>b.disabled=false);}
  };
  function line(service){
    if(service.off)return service.host+' · Desconectado';
    return service.host+' · '+(service.ok?'OK':'Indisponível')+' · '+service.ms+' ms';
  }
})();
