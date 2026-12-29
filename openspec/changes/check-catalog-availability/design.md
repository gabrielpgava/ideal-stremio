## Context
O Stremio só apresenta a seção do addon quando recebe um cartão. A busca por anúncio não comprova disponibilidade.

## Decisions
Usar os filtros de arquivos e idioma da ficha. Limitar consultas passivas a 24 hashes por requisição e 100 anúncios por lista, reusar o resultado curto para pesquisa e paginação. Preservar Sintel em caso de pausa. Revalidar ao abrir a ficha. Compartilhar a busca simultânea entre os dois addons.

## Risks
O cache pode mudar entre a capa e a ficha. Só o player verifica a reprodução. O Ideal não controla o catálogo nem os indicadores de carregamento de outros addons.

As chamadas de catálogo incluem busca e página, sem a ordem de Continuar assistindo nem as listas de outros addons. Usar os pedidos diretos como prioridade, sem assinar eventos da biblioteca. Antecipar apenas metadados por uma fila curta, com uma pesquisa por vez. Reusar resultados anteriores por até uma hora durante a renovação, sempre exigindo a verificação atual do TorBox antes de emitir tickets. Não persistir consultas, progresso, preferências ou endereços.
