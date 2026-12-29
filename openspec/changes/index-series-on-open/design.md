## Context
Os dois manifestos recebem pedidos de fontes por episódio. O catálogo próprio contém filmes. A simples visualização de capas em outro catálogo não avisa o Ideal. O primeiro sinal disponível é o pedido do Stremio pelas fontes de um episódio.

## Goals / Non-Goals
Preparar os lançamentos da série ao receber os pedidos dos dois filtros, sem exigir reprodução, fazer varredura da Home ou alterar a ordem de outros addons. Não inferir o que alguém assistiu. Não ampliar a cota de áudio.

## Decisions
- Reaproveitar o título, os nomes locais e os anúncios de toda a série por IMDb entre episódios. Filtrar novamente o episódio e a lista de arquivos em cada uso.
- Preferir a ordem dos episódios regulares já lançados na [API TVmaze](https://www.tvmaze.com/api) com vínculo IMDb conferido. Aceitar somente o endereço canônico da própria API. Sem calendário confiável, manter a busca direta e a antecipação no player.
- Preparar as consultas específicas em segundo plano, com prioridade ao próximo episódio e ao uso interativo. Limitar o trabalho e a memória na VPS. Os episódios além da fila mantêm o índice geral e recebem prioridade ao abrir.
- Usar a fila somente para metadados públicos. Conferir arquivo e disponibilidade na consulta real e preservar separados os dois grupos de idioma.

## Risks / Trade-offs
Fontes externas variam, impõem limites e podem não ter registros para uma série. Uma busca concluída pode não gerar cartão. Reaproveitar anúncios por tempo limitado e interromper a fila se a conta entrar em pausa.
