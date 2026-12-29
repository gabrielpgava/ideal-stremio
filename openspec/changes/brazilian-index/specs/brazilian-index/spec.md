## ADDED Requirements
### Requirement: Consulta ao índice brasileiro
O Ideal SHALL consultar o índice público combinado e exigir o mesmo IMDb, título e episódio ou ano do filme.

#### Scenario: Temporada de ano posterior
- **WHEN** o anúncio tem identificador correto, título brasileiro e episódio exato de uma temporada posterior à estreia
- **THEN** considerar a indicação brasileira de áudio como provável e validar o arquivo do TorBox

#### Scenario: Resultado sem segurança
- **WHEN** faltam arquivos em cache, há risco, ambiguidade ou divergência de episódio
- **THEN** omitir a opção sem recorrer a links do indexador ou reprodução P2P

#### Scenario: Áudio duplo sem idioma
- **WHEN** uma edição alternativa tem indicação Dual e arquivo compatível, sem prova do idioma
- **THEN** omitir dos filtros de idioma até a análise de faixas e manter as opções de áudio original já identificadas
