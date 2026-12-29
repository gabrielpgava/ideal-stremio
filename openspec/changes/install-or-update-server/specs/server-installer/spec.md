## Purpose
Instalar o serviço numa máquina nova e atualizar uma cópia existente sem expor credenciais.

## ADDED Requirements

### Requirement: Comando único no servidor
O instalador SHALL usar o mesmo endereço HTTPS para a primeira instalação e todas as atualizações.

#### Scenario: Servidor limpo
- **WHEN** um administrador executa a linha em Debian com systemd e curl
- **THEN** instala o serviço em modo nativo, verifica a saúde e indica o caminho público de configuração sem revelar a chave

#### Scenario: Atualização
- **WHEN** o serviço já está instalado e ativo
- **THEN** reutiliza a configuração, preserva estado e proxy e executa testes, backup e verificação de saúde com reversão em caso de falha

#### Scenario: Instalação incompleta ou falha de transferência
- **WHEN** os arquivos necessários estão incompletos, a transferência falha ou outra execução está ativa
- **THEN** interrompe a instalação sem sobrescrever o serviço
