# Referência do Stremio

Esta pasta inclui a documentação completa do [Stremio Addon SDK 1.6.10](https://github.com/Stremio/stremio-addon-sdk/tree/7df8b5c0b65e6c475ea053a392543bd36887bcb7), o README original e a [licença MIT](stremio-addon-sdk/LICENSE.md) de SmartCode OOD. Os arquivos em `stremio-addon-sdk/` são uma cópia exata dessa revisão. Links absolutos iniciados por uma barra no material original se referem ao repositório de origem. O servidor Ideal implementa o protocolo HTTP diretamente em Node.js, sem importar o pacote.

| Consulta | Arquivo local |
| --- | --- |
| Introdução e exemplos | [Guia](stremio-addon-sdk/docs/README.md) e [exemplos](stremio-addon-sdk/docs/examples.md) |
| Rotas e convenções | [Protocolo](stremio-addon-sdk/docs/protocol.md) |
| Recursos, tipos e catálogos | [Manifesto](stremio-addon-sdk/docs/api/responses/manifest.md) |
| Home, busca e paginação | [Catálogo](stremio-addon-sdk/docs/api/requests/defineCatalogHandler.md) |
| Capas e identificação dos episódios | [Metadados](stremio-addon-sdk/docs/api/responses/meta.md) |
| Playback e continuidade | [Streams e bingeGroup](stremio-addon-sdk/docs/api/responses/stream.md) |
| Legendas e idioma | [Subtitles](stremio-addon-sdk/docs/api/responses/subtitles.md) |
| Eventos que o player pode enviar | [Player](stremio-addon-sdk/docs/api/requests/definePlayerHandler.md) |
| Instalação e validação | [Deep links](stremio-addon-sdk/docs/deep-links.md) e [testes](stremio-addon-sdk/docs/testing.md) |

Para atualizar a referência, compare a nova revisão com a indicada acima, copie a pasta docs inteira e os arquivos README.md e LICENSE.md da raiz oficial para stremio-addon-sdk, confira a licença e atualize a versão nesta página.
