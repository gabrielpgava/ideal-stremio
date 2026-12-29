## ADDED Requirements
### Requirement: Varredura contínua
O serviço SHALL avançar por páginas e episódios regulares lançados sem depender de uma ficha aberta.
#### Scenario: Reinício
- **WHEN** o processo recomeça após uma ficha preparada
- **THEN** ler os candidatos públicos e retomar o progresso sem misturar instalações
#### Scenario: Fila ocupada
- **WHEN** há populares para atualizar continuamente
- **THEN** reservar trabalho para páginas posteriores, inclusive episódios intermediários
