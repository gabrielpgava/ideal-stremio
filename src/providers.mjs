import {selectStreams} from './filter.mjs';

export function providerBase(value) {
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password || u.hash || u.search ||
      !u.pathname.endsWith('/manifest.json')) throw Error('Use uma URL HTTPS terminada em /manifest.json.');
  return new URL('./',u);
}

export function validateSettings(settings) {
  if (!/^[a-zA-Z0-9_-]{32,100}$/.test(settings?.key ?? '')) throw Error('Chave de instalação inválida.');
  if (settings.native === true) {
    if (settings.providers?.length) throw Error('Modo nativo não aceita outros addons.');
    return {key: settings.key, native:true};
  }
  if (!Array.isArray(settings.providers) || !settings.providers.length || settings.providers.length > 8)
    throw Error('Configure de 1 a 8 provedores.');
  return {key:settings.key, providers:settings.providers.map((p,i) => ({
    label: 'Fonte ' + (i+1), base:providerBase(p)
  }))};
}

async function readStreams(response) {
  if (!response.ok || !response.body) throw Error('Fonte indisponível');
  const chunks = [];
  let length = 0;
  for await (const bytes of response.body) {
    length += bytes.byteLength;
    if (length > 2000000) throw Error('Resposta grande demais');
    chunks.push(bytes);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!Array.isArray(data?.streams)) throw Error('Resposta inválida');
  return data.streams.slice(0,1000);
}

export function resolver(providers, request = fetch) {
  const pending = new Map();
  // Share only simultaneous lookups. Playback URLs may expire or be account-specific.
  async function lookup(type, id) {
    const path = 'stream/' + type + '/' + encodeURIComponent(id) + '.json';
    if (pending.has(path)) return pending.get(path);
    if (pending.size >= 12) throw Error('Ocupado');
    const work = Promise.allSettled(providers.map(async ({base,label}) => {
      const response = await request(new URL(path,base),{
        headers:{accept:'application/json'}, redirect:'error', signal:AbortSignal.timeout(6500)
      });
      return {label, streams:await readStreams(response)};
    })).then(statuses => {
      const ok = statuses.filter(s => s.status === 'fulfilled').map(s => s.value);
      if (!ok.length) throw Error('Nenhum provedor disponível');
      return ok;
    }).finally(() => pending.delete(path));
    pending.set(path,work);
    return work;
  }
  return async (type,id,options) => selectStreams(await lookup(type,id),options);
}
