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
