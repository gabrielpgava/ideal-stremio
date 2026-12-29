## ADDED Requirements
### Requirement: Áudio fácil de escolher
O Ideal SHALL apresentar o idioma em português e separar informações das faixas de estimativas.

#### Scenario: Faixa verificada
- **WHEN** o arquivo contém áudio em inglês e legenda brasileira
- **THEN** mostrar inglês e legenda em português, ignorando qualquer indicação de dublagem da fonte

#### Scenario: Versão internacional sem faixa identificada
- **WHEN** uma versão neutra tem idioma original único conhecido
- **THEN** indicar o idioma como provável apenas na lista geral, sem usar a estimativa para continuidade ou filtros estritos

#### Scenario: Ordem das opções
- **WHEN** há várias opções no mesmo grupo
- **THEN** priorizar faixas identificadas, mantendo resolução, episódio, tamanho e disponibilidade legíveis

#### Scenario: Dublagem confirmada ao lado de opções originais
- **WHEN** a lista começa com uma edição dublada verificada e há várias opções em inglês
- **THEN** destacar a edição dublada uma vez e manter as opções em inglês sem destaque
