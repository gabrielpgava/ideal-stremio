## ADDED Requirements
### Requirement: Atualizador assinado
O serviço SHALL verificar localmente cada nova geração administrativa antes de ativá-la.
#### Scenario: Alteração sem assinatura ou versão anterior
- **WHEN** o pacote falha na verificação ou tenta retroceder
- **THEN** o código administrativo instalado permanece intacto
#### Scenario: Atualizador novo e aplicativo idêntico
- **WHEN** a geração assinada avança e o servidor está livre
- **THEN** atualizar o agendamento e os scripts mesmo sem mudanças no aplicativo
#### Scenario: Falha
- **WHEN** a ativação falha
- **THEN** restaurar os scripts, as unidades e o aplicativo anteriores
