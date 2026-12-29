## ADDED Requirements
### Requirement: Destinos da mídia
O Ideal SHALL restringir a entrega aos servidores HTTPS de mídia permitidos.

#### Scenario: Distribuição oficial
- **WHEN** a API responde com um subdomínio de tb-cdn.earth
- **THEN** validar o contêiner e as faixas antes de servir o ticket

#### Scenario: Destino inconsistente
- **WHEN** a URL usa HTTP, uma porta alternativa, credenciais ou um domínio parecido
- **THEN** rejeitar o pedido antes de contatar o destino
