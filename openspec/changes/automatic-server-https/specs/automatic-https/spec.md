## Purpose
Concluir a hospedagem com um endereço HTTPS para configurar os dois addons.
## ADDED Requirements
### Requirement: Configuração de domínio
O instalador SHALL manter o comando único e verificar o serviço antes de imprimir o link.
#### Scenario: Domínio informado
- **WHEN** o administrador fornece um domínio válido
- **THEN** configurar o Caddy, verificar o HTTPS e mostrar apenas o caminho público
#### Scenario: Conflito ou erro
- **WHEN** o proxy não pode ser atualizado ou o certificado falha
- **THEN** preservar os sites anteriores e informar como tentar de novo
