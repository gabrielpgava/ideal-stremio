(()=>{
  if (location.pathname.split('/')[1]==='configure') return;
  const el=id=>document.getElementById(id);
  const names=new Intl.DisplayNames('pt-BR',{type:'language',fallback:'none'});
  const languages=codes=>[...new Set(codes.map(c=>names.of(c)||'sem identificação'))].join(', ');
  const endpoint='/'+location.pathname.split('/')[1]+'/torbox';
  const owner=new URLSearchParams(location.hash.slice(1)).get('torbox');
  const states={
    pending:['Verificação pendente','A próxima busca verificará a conta antes de usar o TorBox.'],
    off:['Desligado','Com uma assinatura ativa, os itens do índice podem ser verificados antes da reprodução.'],
    ready:['Ativo','Abra um filme ou episódio e escolha uma opção com a marca TorBox.'],
    paused:['Pausado','As fontes sem validação de arquivo ficam ocultas.']
  };
  const reasons={key:'Chave recusada.',plan:'Confira se a assinatura paga está ativa.',
    limit:'O TorBox informou um limite de uso.',api:'A API está temporariamente indisponível.'};
  function show(data) {
    if(!states[data.state]) return;
    el('torbox').hidden=false;
    el('manage').hidden=!/^[a-f0-9]{40}$/.test(owner);
    el('state').textContent=states[data.state][0];
    el('state').dataset.value=data.state;
    const at=data.retryAt>Date.now()?new Date(data.retryAt).toLocaleString('pt-BR'):'agora';
    el('detail').textContent=data.reason
      ?reasons[data.reason]+' '+states.paused[1]+' Nova verificação na primeira busca a partir de '+at+'.'
      :states[data.state][1];
    el('audio-panel').hidden=data.state!=='ready'&&data.state!=='pending';
    el('check').hidden=el('remove').hidden=data.state==='off';
    el('save').textContent=data.state==='off'?'Salvar e testar':'Substituir chave';
  }
  async function submit(action) {
    const input=el('secret');
    const key=action==='save'?input.value.trim():undefined;
    if(action==='save'&&!key){input.focus();el('notice').textContent='Cole a chave antes de salvar.';return;}
    if(action==='remove'&&!confirm('Desligar o TorBox e apagar a chave de todos os perfis?')) return;
    input.value='';
    const buttons=document.querySelectorAll('#manage button');
    for(const b of buttons) b.disabled=true;
    el('notice').textContent='Verificando…';
    try {
      const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Ideal-Owner':owner},
        body:JSON.stringify({action,key}),cache:'no-store'});
      if(!r.ok) throw Error();
      const data=await r.json();
      show(data);
      el('notice').textContent=action==='remove'?'Chave removida.':action==='save'?'Chave salva na VPS.':'Verificação concluída.';
    } catch {el('notice').textContent='Não foi possível concluir. Confira o link administrativo, a chave e a conexão.';}
    finally {for(const b of buttons) b.disabled=false;}
  }
  el('scan').addEventListener('click',async()=>{
    const id=el('media-id').value.trim();
    if(!/^tt\d{5,12}(:\d{1,4}:\d{1,5})?$/.test(id)){
      el('report').textContent='Confira o identificador do filme ou episódio.';return;
    }
    el('scan').disabled=true;
    el('report').textContent='Verificando os idiomas…';
    try {
      const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','X-Ideal-Owner':owner},
        body:JSON.stringify({action:'scan',id}),cache:'no-store'});
      if(!r.ok) throw Error();
      const data=await r.json();
      show(data.status);
      el('report').textContent=data.reports.map((f,i)=>
        (i+1)+'. '+(f.audio?.length?'Áudio '+languages(f.audio)+(f.subtitles?.length?' · Legendas '+languages(f.subtitles):''):'Leitura indisponível')).join('\n')||'Nenhuma versão disponível em cache.';
    } catch {el('report').textContent='Não foi possível concluir a análise.';}
    finally {el('scan').disabled=false;}
  });
  for(const action of ['save','check','remove']) el(action).addEventListener('click',()=>submit(action));
  fetch(endpoint,{cache:'no-store'}).then(r=>r.json()).then(show).catch(()=>{
    el('torbox').hidden=false;
    el('state').textContent='Sem conexão';
    el('detail').textContent='Recarregue a página para consultar o TorBox.';
  });
})();
