## Purpose
Reduzir esperas ao trocar de episódio e evitar buscas repetidas por anúncios da mesma série.

## ADDED Requirements

### Requirement: Indexação da série
O Ideal SHALL preparar metadados da série em segundo plano quando os dois filtros pedirem um episódio, preservando a seleção exata da mídia.

#### Scenario: Abertura da ficha
- **WHEN** os filtros pedem o mesmo episódio regular com conta pronta
- **THEN** a resposta não aguarda o calendário e a fila prioriza o lançamento seguinte, inclusive na mudança de temporada
- **AND** os anúncios comuns são reutilizados com separação por série e instalação

#### Scenario: Segurança e limites
- **WHEN** o servidor prepara outros episódios
- **THEN** a preparação não gera ticket, verifica áudio, registra torrent nem realiza chamadas ao TorBox
- **AND** a fila é limitada, deduplicada e interrompida na pausa da conta
- **AND** a abertura continua exigindo os filtros de identidade, arquivo, cache e idioma

#### Scenario: Calendário indisponível
- **WHEN** o calendário falha, aponta para outro host ou diverge do IMDb
- **THEN** a consulta direta permanece disponível sem seguir destinos arbitrários nem preencher a fila com episódios inventados
