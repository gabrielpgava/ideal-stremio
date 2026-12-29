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

## Reteste da versão 0.6.0 com a revisão bd16cbb

### VPS pelo Termix

Conferi o pacote e os arquivos instalados pelo SHA-256. O procedimento fez backup. Os 46 testes passaram no Mac e no Debian. O primeiro pedido de saúde durante o reinício encontrou a porta fechada e a tentativa seguinte passou. Ideal e Caddy ficaram ativos e o TorBox voltou pronto para consultas.

### Catálogos e tempo de resposta da API

As medidas abaixo são amostras da API na VPS. O tempo até aparecer imagem no aplicativo depende também da conexão e do player.

| Catálogo do Ideal | Capas antes | Capas após conferir disponibilidade | Primeira consulta | Repetição |
| --- | ---: | ---: | ---: | ---: |
| Dublado | 54 | 18 | 3.566 ms | 21 ms |
| Legendado | 13 | 2 | 333 ms | 5 ms |

As duas primeiras fichas de Dublado retornaram 2 e 4 cartões em 1.569 e 2.058 ms. As duas primeiras de Legendado retornaram 1 e 2 em 1.406 e 607 ms. As prateleiras consideram até 100 identificadores de arquivo por lista em lotes de 24, com reaproveitamento por até dois minutos. A ficha confere a disponibilidade novamente. Uma capa pode perder as opções se o cache mudar.

| Ficha consultada nos dois addons juntos | Dublado | Legendado | Tempo |
| --- | ---: | ---: | ---: |
| Dexter T02E03 | 1 | 1 | 996 ms e 208 ms na repetição |
| Dexter T02E04 | 0 | 0 | 1.289 ms |
| Matrix | 0 | 0 | 2.017 ms |
| Interestelar | 2 prováveis | 0 | 985 ms |

Zero significa que a consulta terminou sem opção compatível. Pode haver outras edições fora dos índices, sem cache ou sem evidência suficiente. A interface encerra o carregamento ao receber a lista. Após uma lista vazia, uma nova solicitação a partir de 30 segundos pode renovar a busca. A ficha aberta não é atualizada automaticamente pelo addon.

O índice dos dois addons guarda até 96 consultas em memória. Ao receber outro pedido após dez minutos, pode servir os metadados anteriores durante a atualização, por no máximo uma hora desde a busca original. A fila prioriza o episódio seguinte da mesma temporada após o primeiro GET de mídia validado, depois os quatro primeiros resultados de uma busca própria e as duas primeiras capas de cada catálogo. Essa etapa não registra itens no TorBox. O [protocolo do Stremio](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/protocol.md) não entrega ao addon a ordem de Continuar assistindo nem as listas dos outros addons. O Ideal não grava um histórico familiar.

### Stremio Desktop 5.1.33

- **Dexter T02E03** — o indicador de dois addons carregando deu lugar ao seletor Todos. Os dois filtros mostraram a mesma edição de 1080p e 3,43 GB, cada um com instrução própria de áudio. A antiga contagem de fontes indicava pessoas compartilhando uma edição. Esse número saiu dos cartões TorBox.
- **Legendado** — o vídeo avançou de 00:01 a 00:10 e o salto foi até 00:20. Entre duas observações, a posição mudou de 00:25 para 42:05 por motivo indeterminado. Com o áudio em inglês e a legenda completa em português do Brasil selecionados no player, ouvi diálogo em inglês e vi a tradução na imagem entre 42:15 e 42:18. A legenda forçada apareceu como alternativa separada.
- **Dublado** — ao reabrir pelo outro cartão, o vídeo retomou em 42:18. Selecionei Português (Brasil), ouvi a dublagem e observei a imagem avançar de 42:31 a 42:35. O teste atualizou a retomada do perfil para T02E03, com cerca de 15 minutos restantes.
- **Dexter T02E04** — a ficha terminou de carregar sem opção do Ideal. Sem teste de reprodução automática para o episódio seguinte.
- **Interestelar** — a pesquisa em português encontrou Interstellar. A ficha geral mostrou três addons carregando e depois dois cartões do Ideal Dublado. Somente consulta da ficha.
- **Sintel** — ao rolar a busca, o curta apareceu nas duas seções do Ideal. Abri a ficha pela seção Legendado. O seletor Todos mostrou um cartão Dublado e dois Legendado. A reprodução do curta foi testada na etapa anterior.

Os cartões de Dexter indicaram o fim do resumo em 01:25 e da abertura em 03:10. A [resposta de stream do SDK](https://github.com/Stremio/stremio-addon-sdk/blob/master/docs/api/responses/stream.md) não oferece ao addon um botão para saltar a esses horários ou um comando para escolher a faixa. A seleção fica no player nativo.

## Mais edições no Ideal 0.6.0 até b452e25

### VPS e API

O limite passou de 24 para 96 candidatos distintos por ficha. A pesquisa de Dexter T02E03 passou de 17 para 20 candidatos na amostra dos índices. Uma busca específica por áudio duplo encontrou a edição em 2160p que faltava na primeira página. O TorBox confirmou o cache e a análise identificou as faixas. Outra edição de 1,04 GB tinha inglês e turco, sem legenda em português.

Em Interestelar, as caixas de metadados de dois MP4 mediam mais de 5 MB cada. A leitura por trechos conseguiu validar os vídeos com 327.779 e 360.547 bytes. Um tinha áudio sem identificação e outro português sem região e inglês. Nenhum tinha legenda em português. Ambos ficaram fora dos dois grupos. Não houve reprodução do filme.

A atualização pelo Termix fez backup e manteve os endereços. Os 59 testes passaram no Mac com Node 26.15.0 e na VPS com Node 20.19.2. A saúde respondeu após o reinício. Ideal e Caddy ativos, arquivos instalados iguais aos do pacote. O TorBox estava pronto e havia cinco reservas nas últimas 24 horas ao final das consultas. Reserva conta uma tentativa, mesmo se a análise falhar.

| Consulta da API na VPS | Dublado | Legendado |
| --- | ---: | ---: |
| Dexter T02E02 | 1 provável | 0 |
| Dexter T02E03 | 2 | 2 |
| Dexter T02E04 e T02E05 | 0 | 0 |
| Dexter T02E06 | 1 provável | 0 |
| The Last of Us T01E01 | 0 | 0 |
| The Last of Us T01E02 | 1 provável | 0 |
| Breaking Bad e Stranger Things T01E01 | 0 | 0 |
| Matrix | 0 | 0 |
| Interestelar e As Vantagens de Ser Invisível | 1 provável por filme | 0 |
| Toy Story | 2 prováveis | 0 |

Amostras durante a atualização. Na medição final, os dois filtros juntos levaram 824, 1.444, 1.330 e 796 ms para T02E03 a T02E06, respectivamente. Os zeros indicam ausência de opção elegível naquele momento.

### Stremio Desktop 5.1.33

- Em Todos, a ordem das fontes começa por Ideal • Dublado e Ideal • Legendado. Não alterei a pesquisa nem o painel. Ao reabrir T02E03 após a análise, cada grupo passou de uma para duas opções. São os mesmos dois arquivos de 2160p (9,99 GB) e 1080p (3,43 GB).
- Em 2160p, o player iniciou em inglês. Selecionei Português (Brasil), ouvi a dublagem e vi o vídeo avançar de 45:46 a 45:53. Voltei a 45:43 e a reprodução prosseguiu. Por Legendado, houve retomada em 45:54. Após recuar, ouvi o inglês e vi a tradução com a faixa completa em português brasileiro, separada da legenda forçada.
- Em 1080p, vi imagem e avanço de 45:58 a 46:03 e as duas faixas no menu. O trecho curto desta rodada não permitiu confirmar a fala novamente. A duração de 56:42 difere dos 55:32 da edição de 2160p. Mudar de versão pode alterar a cena na retomada.
- T02E04 terminou de carregar sem cartão Ideal. O teste não comprovou avanço automático. A verificação de Sintel está na rodada anterior.

## Indexação de séries na revisão 5606766

O Ideal 0.6.0 passou a reaproveitar os anúncios da série e a priorizar o episódio seguinte assim que recebe os pedidos dos dois idiomas. Antes, essa preparação dependia do início da reprodução. No teste local com índices públicos e TorBox simulado, o episódio 4 iniciou as buscas do 5, 6 e 7 em ordem. IMDb, Wikidata, EZTV e o índice brasileiro receberam uma consulta cada entre os quatro episódios.

Pelo Termix, conferi a assinatura do pacote, o backup e os arquivos instalados. Passaram os 66 testes no Mac e no Debian. Saúde positiva após a segunda tentativa no reinício, Ideal e Caddy ativos, TorBox pronto e cinco reservas nas últimas 24 horas, sem aumento durante a preparação.

Abri T02E03 no Stremio Desktop 5.1.33. Antes de abrir outro episódio, o diagnóstico da VPS encontrou os índices prontos de T02E04 a T02E09. Os tempos abaixo medem a consulta dos dois filtros da API após a preparação. O TorBox voltou a conferir os arquivos.

| Dexter T02 | Em cache | Passaram na triagem | Dublado / Legendado | Tempo | Desktop |
| --- | ---: | ---: | --- | ---: | --- |
| E03 | — | — | 2 / 2 | 1.048 ms | Ideal em primeiro e segundo, 2160p e 1080p em cada grupo |
| E04 | 18 | 11 | 0 / 0 | 835 ms | Ficha carregada sem Ideal |
| E05 | 19 | 14 | 0 / 0 | 557 ms | Ficha carregada sem Ideal |
| E06 | 14 | 11 | 1 provável / 0 | 261 ms | Conferência desta revisão apenas pela API |
| E07, E08, E09 | 14, 14, 12 | 11, 10, 11 | — | — | Apenas diagnóstico da preparação |

Em E04 e E05, os candidatos do índice brasileiro e do BitSearch em português não passaram pela seleção do arquivo. Em E04, uma edição dupla já analisada não comprovou dublagem brasileira nem a combinação de áudio original e legenda em português. Em E05, três edições duplas ficaram sem análise. A cota estava completa. Em E06, a fonte brasileira passou e o idioma anunciado ainda requer confirmação. A busca antecipada não registra vídeos e não garante continuidade. Nesta revisão testei a navegação. A evidência de reprodução de E03 está na seção anterior.
