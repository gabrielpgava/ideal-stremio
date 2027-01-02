export const profiles = { todos: 'Dublados e legendados', dub: 'Dublado', leg: 'Legendado' };
export const resolutions = [4320,2160,1440,1080,720,576,480,360,240,144,-1,0];
export const res = [480, 720, 1080, 2160];

export function manifest(mode, ceiling, demo = false) {
  const id = 'idealtest' + mode;
  const label = demo ? 'Teste de idiomas' : profiles[mode];
  return {
    id: 'com.idealopposite.stremio.' + (demo ? 'demo.' : '') + mode,
    name: 'Ideal • ' + (demo && mode !== 'todos' ? 'Teste ' + profiles[mode] : label),
    version: '0.1.0',
    description: demo
      ? 'Escolha o trailer dublado ou legendado no catálogo de teste. A demonstração não consulta provedores pessoais.'
      : 'Filmes e séries • ' + profiles[mode] + ' • até ' + ceiling + 'p. Idioma informado pela fonte.',
    types: demo ? ['movie'] : ['movie', 'series'],
    resources: demo ? ['catalog','meta','stream'] : ['stream'],
    idPrefixes: demo ? [id] : ['tt', 'tmdb:'],
    catalogs: demo ? [{type:'movie', id, name:'Ideal • ' + label}] : [],
    behaviorHints: {configurable: !demo, configurationRequired: false}
  };
}
