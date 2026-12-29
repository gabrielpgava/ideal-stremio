## ADDED Requirements
### Requirement: Recuperação da biblioteca verificada
O serviço SHALL recuperar registros analisados de qualquer página da conta para filmes e episódios.
#### Scenario: Registro antigo
- **WHEN** o título some dos índices e o registro está depois da primeira página
- **THEN** recuperar pelo ID, validar arquivo e cache e tocar sem cadastro adicional
#### Scenario: Atualização interrompida
- **WHEN** a paginação falha
- **THEN** preservar o último arquivo completo e respeitar a pausa da conta
