(async()=>{
  const owner=new URLSearchParams(location.hash.slice(1)).get('torbox');
  if(key==='configure'||!owner)return;
  const el=id=>document.getElementById(id);
  const form=el('preferences');
  const {max,dual}=form.elements;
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
  el('quality').append(max.parentElement);
  el('audio-options').append(dual.parentElement);
  form.hidden=true;
  const qualities=[...max.options].map(option=>{
    el('preferred').append(option.cloneNode(true));
    const label=document.createElement('label');
    label.className='row';
    const input=document.createElement('input');
    input.type='checkbox';
    input.value=option.value;
    label.append(input,option.text);
    el('allowed').append(label);
    return input;
  });
  function order(){
    const rows=[...el('catalogs').children];
    rows.forEach((row,i)=>{
      row.children[1].disabled=!i;
      row.children[2].disabled=i===rows.length-1;
    });
  }
  function render(p){
    max.value=p.ceiling;
    dual.checked=p.allowDual;
    el('preferred').value=p.preferred;
    el('fallback').checked=p.fallback;
    el('size').value=p.maxGB?p.maxGB+' GB':'0';
    el('limit').value=p.maxPerGroup;
    el('style').value=p.style;
    el('priority').value=p.priority;
    qualities.forEach(input=>input.checked=p.qualities.includes(+input.value));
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
    return {ceiling:+max.value,preferred:+el('preferred').value,
      qualities:qualities.filter(i=>i.checked).map(i=>+i.value),fallback:el('fallback').checked,
      allowDual:dual.checked,priority:el('priority').value,maxGB:parseInt(el('size').value,10),
      maxPerGroup:+el('limit').value,style:el('style').value,
      catalogs:[...el('catalogs').querySelectorAll('input:checked')].map(i=>i.value)};
  }
  function refresh(event){
    el('rotation').textContent='';
    const pref=el('preferred');
    if(+pref.value>+max.value)pref.value=max.value;
    qualities.forEach((input,i)=>{
      input.disabled=pref.options[i].disabled=+input.value>+max.value;
      if(input.disabled)input.checked=false;
      if(input.value===pref.value&&!input.checked){
        const other=qualities.find(x=>x.checked&&+x.value<=+max.value);
        if(event?.target===input&&other)pref.value=other.value;
        else input.checked=true;
      }
    });
    const p=settings();
    const dirty=JSON.stringify(p)!==JSON.stringify(saved?.settings);
    el('apply').disabled=!dirty;
    el('rotate').disabled=dirty;
    el('feedback').textContent=dirty?'Salve para aplicar as alterações aos dois addons.':'Preferências salvas.';
    el('overview').textContent=[pref.selectedOptions[0].text+' preferido',p.maxGB?p.maxGB+' GB por arquivo':'Tamanho livre',
      p.maxPerGroup?p.maxPerGroup+' opções por idioma':'Todas as opções',p.catalogs.length+' listas'].join(' · ');
    for(const b of el('presets').children)b.setAttribute('aria-pressed',String(+b.dataset.max===p.ceiling&&
      p.preferred===p.ceiling&&+b.dataset.size===p.maxGB&&qualities.every(q=>q.checked===!q.disabled)));
    const dub=p.priority==='dub';
    el('preview').textContent=['Ideal • '+(dub?'Dublado':'Legendado'),pref.selectedOptions[0].text+' • TorBox',
      p.style!=='compact'?'Sugestão · T2 E3 · 2,40 GB':'',dub?'':'Áudio em inglês\nLegenda em português',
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
      qualities:qualities.map(q=>+q.value).filter(q=>q<=ceiling)});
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
