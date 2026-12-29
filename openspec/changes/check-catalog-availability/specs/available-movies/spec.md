## ADDED Requirements
### Requirement: Catálogo com disponibilidade verificada
O Ideal SHALL filtrar as capas dos índices por disponibilidade na VPS sem registrar arquivos no TorBox.

#### Scenario: Arquivos incompatíveis
- **WHEN** uma lista contém anúncios sem cache, pacotes inseguros ou faixas incompatíveis
- **THEN** excluir as respectivas capas quando não houver outro candidato válido e manter a opção independente

#### Scenario: Atualização limitada
- **WHEN** as consultas simultâneas ou próximas pedem a mesma lista
- **THEN** reusar os metadados por no máximo dois minutos, respeitando pausas e revalidando na ficha

#### Scenario: Busca sem resultado no idioma
- **WHEN** o perfil não tem cartões de um filme
- **THEN** permitir uma nova pesquisa após 30 segundos e buscar também pelo nome com a indicação Legendado, sem reduzir os filtros

#### Scenario: Pré-carregamento e renovação
- **WHEN** a pesquisa do Ideal retorna filmes ou o player solicita dados de um episódio
- **THEN** antecipar metadados em uma fila limitada, com prioridade para o próximo episódio e para a busca sobre a página inicial, sem criar tickets ou adicionar itens
- **AND** revalidar o cache de arquivo a cada ficha, inclusive ao usar uma resposta anterior durante a atualização de índices
