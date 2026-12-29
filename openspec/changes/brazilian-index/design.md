## Context
A busca por IMDb do torrent-indexer retornou 25 registros e uma opção para T02E03. O campo IMDb pode conter um endereço e o idioma pode vir de etiquetas geradas pelo índice.

## Decisions
Consultar somente /search com o identificador público. Normalizar o identificador sem acessar o endereço. Validar o título, o episódio ou o ano, o formato do identificador do torrent e as indicações de áudio. Reutilizar os controles de prazo, tamanho, cache e arquivo. As faixas lidas prevalecem sobre o anúncio.

## Risks
A fonte pode devolver anúncios sem cache, divergentes ou inseguros. O índice agregado pode estar desatualizado. Falhas desta fonte não devem impedir consultas às demais.

## Exploração complementar
O único resultado brasileiro de T02E03 foi recusado por conter um atalho no pacote. O BitSearch, um dos índices consultados pelo TorrentApi, retornou duas edições Dual diferentes com arquivo em cache. Consultar metadados de episódios com o título original e o número, sem executar código da página. A indicação Dual permite investigar o arquivo, sem atribuir idioma. Exigir o título e o episódio também no arquivo. A disponibilidade da fonte brasileira não deve afetar as demais.
