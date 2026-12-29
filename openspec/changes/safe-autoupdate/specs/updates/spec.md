## ADDED Requirements
### Requirement: Atualização segura
O servidor SHALL preservar a reprodução e a instalação funcional.
#### Scenario: Reprodução
- **WHEN** há reprodução em andamento ou recente
- **THEN** adiar a atualização
#### Scenario: Falha
- **WHEN** a nova versão falha após a troca
- **THEN** restaurar o aplicativo e a data anteriores
#### Scenario: Painel
- **WHEN** o usuário acessa /status
- **THEN** exibir versão e data sem dados de conta
