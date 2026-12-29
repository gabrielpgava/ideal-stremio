## Context
O shell recebe o instalador por pipe. Ler a resposta pelo terminal de controle.
## Decisions
Aceitar apenas domínio DNS, preservar o proxy atual e usar a verificação TLS do sistema. Guardar somente o domínio público. Validar e reverter a alteração do Caddy quando necessário.
## Risks
DNS e conectividade externa dependem do administrador. A configuração privada não pode aparecer na saída.
