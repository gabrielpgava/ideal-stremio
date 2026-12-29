## ADDED Requirements
### Requirement: Consulta antecipada
O servidor SHALL preparar títulos populares sem consultar histórico, cadastrar vídeos ou emitir tickets.
#### Scenario: Ficha preparada
- **WHEN** a ficha é aberta com índice público pronto
- **THEN** aproveitar os candidatos e conferir arquivos na conta da instalação
#### Scenario: Série
- **WHEN** a série consta nos populares
- **THEN** preparar o primeiro e o último episódio regular já lançado
