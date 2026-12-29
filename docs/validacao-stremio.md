# Validação do Ideal no Stremio Desktop 5.1.33

O perfil instalado usava o teto de 2160p e áudio dual. Mantivemos o endereço e os dois catálogos na atualização do manifesto de 0.4.0 para 0.5.1. Também consultamos 1080p pela API para Sintel (3) e Dexter T02E03 (5).

Antes da correção, Sintel e Dexter T02E03 tinham resultados na API e nenhum cartão Ideal no aplicativo. O [cliente](https://github.com/Stremio/stremio-core/blob/development/src/types/resource/stream.rs) interpreta title como outro nome de description. O serviço passou a enviar apenas description, inclusive após acrescentar os horários de capítulos. A VPS recebeu apenas essa correção de 5b87c5e, com backup e 27 testes aprovados. A saúde local e HTTPS respondeu positivamente. O reforço de validação em 6887384 permanece local. A suíte local passou de 27 para 30 testes, todos aprovados inclusive em sequência.

## Opções do Ideal

A API registra a linha de base da VPS. A coluna Desktop registra as fichas após a correção. Traço indica falta de contagem conclusiva. Os rótulos não confirmam o áudio ouvido.

| Título | API | Desktop | Observação |
| --- | ---: | ---: | --- |
| Dexter Ressurreição T02E02 | 5 | — | Idioma incerto |
| Dexter Ressurreição T02E03 | 5 | 5 | Duas em inglês e três incertas. Resumo até 01:25 e abertura até 03:10 |
| Dexter Ressurreição T02E04 | 5 | — | Idioma incerto |
| The Last of Us T01E01 | 5 | 5 | Idioma incerto |
| The Last of Us T01E02 | 1 | — | Rótulo Dublado |
| Breaking Bad T01E01 | 1 | — | Rótulo Dublado |
| Stranger Things T01E01 | 5 | — | Idioma incerto |
| Sintel | 3 | 3 | Uma Dublado e duas Legendado |
| Matrix | 0 | 0 | Nenhuma opção final |
| Interestelar | 2 | 2 | Rótulo Dublado |
| Toy Story | 2 | 2 | Rótulo Dublado |
| As Vantagens de Ser Invisível | 1 | — | Rótulo Dublado na API |

Em Matrix, uma consulta local posterior ao índice retornou um candidato da API Bay por IMDb e dois pela busca brasileira antes de deduplicação e cache. Knaben, YTS e Nyaa retornaram zero após a triagem local. Não foi possível atribuir a ausência na VPS a uma etapa específica.

## Reprodução

Em Sintel, a opção MP4 da Blender Foundation pelo Ideal exibiu imagem após cerca de 35 segundos. O contador avançou de 5 para 7 segundos de 14min48s e o salto chegou aos 17 segundos. Foi possível selecionar Português e retornar à lista. A legenda do estúdio respondeu à consulta HTTP. Sincronização, áudio PT-BR, retomada e autoplay ficaram sem confirmação. Os demais títulos foram consultados apenas por metadados. A presença de opções TorBox não comprova reprodução.

## Reteste dos cartões em português

A atualização 177e29a foi aplicada sobre a versão 0.5.1 em produção, preservando o manifesto instalado. A suíte da branch local passou em 33 testes. O pacote isolado, sem as alterações de 6887384, passou em 30 testes no computador e na VPS. O conteúdo instalado correspondeu ao pacote testado. O serviço e o Caddy permaneceram ativos após o reinício.

| Ficha no Stremio Desktop | Resultado do Ideal no reteste |
| --- | --- |
| Dexter Ressurreição T02E03 | Três opções em inglês segundo as faixas e duas com inglês provável. Sugestão em 1080p. Resumo até 01:25 e abertura até 03:10. |
| The Last of Us T01E01 | Antes, cinco opções com idioma não confirmado. Depois, uma em inglês segundo a faixa e quatro com inglês provável. |
| The Last of Us T01E02 | Uma opção com dublagem provável. |
| Interestelar | Duas opções com dublagem provável e uma sugestão. |
| Sintel | Uma opção dublada e duas legendadas. Reprodução testada no MP4 do estúdio. |

A API devolveu HTTP 200 e as mesmas contagens nas quatro consultas diretas de Dexter T02E03, The Last of Us T01E01, Interestelar e Sintel. Nenhuma dessas respostas continha o campo duplicado, links externos de reprodução ou infoHash.

O MP4 de Sintel exibiu imagem e passou de 00:22 a 00:26. Após avançar, as legendas estavam desligadas. A seleção de Português na opção exclusiva exibiu a fala esperada com acentos em 01:54. Ao sair e reabrir o mesmo cartão, o vídeo retomou em 01:54 com legenda, avançou até 02:01 e voltou à lista ao sair. O teste não incluiu reprodução dos títulos comerciais nem confirmação auditiva de dublagem.

## Dexter Ressurreição T02E03 em português brasileiro

A busca anterior não consultava o [torrent-indexer](https://github.com/felipemarinho97/torrent-indexer). Na amostra por IMDb, um dos 25 anúncios correspondia ao episódio e indicava áudio brasileiro. O TorBox informou vídeo e atalho de internet no pacote. O Ideal recusou o conjunto. O anúncio não comprova dublagem.

A revisão d996004 integra o índice brasileiro para filmes e séries e considera edições de áudio duplo do BitSearch para episódios. A consulta pública do episódio encontrou 14 candidatos no Knaben, sete repetidos no EZTV, um no índice brasileiro e dois novos no BitSearch. Restaram 17 identificadores distintos antes do cache. Esses números variam. A integração não consulta outros addons.

As duas alternativas do BitSearch estavam em cache. Só a de 3,43 GB foi registrada e analisada. A primeira tentativa ficou na tela de carregamento e a consulta HEAD devolveu 503. A API oficial apontava para um [domínio de distribuição do TorBox](https://support.torbox.app/en/articles/13181686-accessing-torbox-with-nextdns) ausente da lista de destinos aceitos. A revisão c55d7dc corrigiu a lista. A VPS passou em 38 testes, com backup e verificação da saúde e do conteúdo instalado. O pacote incluiu a validação de mídia de 6887384. Durante o diagnóstico houve uma pausa temporária da API. A conta voltou ao estado pronto após a verificação. O serviço manteve o manifesto 0.5.1.

- **API** — HEAD 200 com vídeo Matroska. Após a leitura das faixas, a lista do perfil instalado passou a oferecer uma opção dublada de 1080p e duas em inglês. Todas usam tickets do Ideal.
- **Stremio Desktop 5.1.33** — o cartão de 3,43 GB apareceu como Dublado. A reprodução retomou com imagem e avançou de 51:41 para 51:44. O menu mostrou Português (Brasil) e inglês dos Estados Unidos. Após selecionar a faixa brasileira, recuar dez segundos e retomar, o contador avançou de 51:34 para 51:41. Foi possível ouvir o diálogo em português brasileiro e ler a legenda brasileira completa incorporada. O player também ofereceu a opção de legenda forçada. Retorno à ficha confirmado.
- **Limites** — teste curto do episódio autorizado. A disponibilidade depende da resposta dos índices e do cache. Sem reprodução de episódios vizinhos ou teste de avanço automático.

## Dois addons no mesmo servidor, versão 0.6.0

A seleção combinada de 8d6461b destacava a primeira dublagem verificada. Uma conferência inicial do pacote falhou por um espaço extra no nome digitado no terminal. A comparação independente do SHA-256 do pacote e dos arquivos instalados confirmou a revisão correta. Para 4d7d8a8, a conferência passou antes da extração e após a instalação. A VPS fez backup e passou nos 42 testes sequenciais. A primeira consulta de saúde durante o reinício precisou de uma nova tentativa. A segunda confirmou a versão e os dois manifestos. Ideal e Caddy ativos.

Com b762c9b e 4d7d8a8, o perfil familiar passou a usar **Ideal • Dublado** e **Ideal • Legendado**. Os dois apareceram no seletor All do Desktop 5.1.33. Cada filtro exibiu só a edição de 3,43 GB de Dexter T02E03 com sua própria instrução de faixa. O perfil combinado foi removido após essa conferência. Na lista de instalados ficaram os dois novos addons, em 4K com áudio duplo. A conta e os demais addons foram preservados.

Na primeira consulta direta da versão 0.6.0, com TorBox ativo, foram observadas as seguintes opções. Os números contam cartões. A marca provável identifica uma indicação do anúncio sem verificação da faixa.

| Ficha | Dublado | Legendado |
| --- | --- | --- |
| Dexter T02E02 | 1 provável | 0 |
| Dexter T02E03 | 1 | 1 |
| Dexter T02E04 | 0 | 0 |
| The Last of Us T01E01 e T01E02 | 1 provável por episódio | 0 |
| Breaking Bad e Stranger Things T01E01 | 0 | 0 |
| Sintel | 1 | 2 |
| Matrix | 0 | 0 |
| Interestelar e Toy Story | 2 prováveis por filme | 0 |
| As Vantagens de Ser Invisível | 1 provável | 0 |

A consulta dos dois perfis na VPS levou 195 ms para Dexter T02E03, 277 ms para T02E04, 262 ms para Matrix e 179 ms para Interestelar. Para Um Sonho de Liberdade, foram 1.635 ms na primeira consulta e 173 ms na repetição, sem opções. O grupo de continuidade de T02E02 e T02E03 coincidiu na opção dublada. T02E04 também ficou sem cartão do Ideal no Desktop. A reprodução automática não foi observada.
