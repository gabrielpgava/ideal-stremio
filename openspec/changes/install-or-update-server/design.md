## Context
O serviço existente usa systemd e um proxy HTTPS separado. O setup nativo hoje imprime um caminho privado. O teste de versão aceita versões anteriores ao mínimo indicado no pacote.

## Goals / Non-Goals
Oferecer um único comando para Debian com systemd e manter o mesmo endereço nas atualizações. Não alterar contas, proxy, firewall, DNS, outras aplicações ou a instalação global de Node.

## Decisions
O instalador usa uma pasta temporária privada e um bloqueio contra duas execuções. Baixa a main pelo GitHub e só prossegue com uma cópia completa. Usa o Node do sistema quando compatível ou uma versão LTS própria do Ideal, com SHA-256 conferido antes da extração. O serviço permanece em loopback. A saída de setup não revela credenciais.

## Risks / Trade-offs
O comando executa código da main como administrador. A documentação deve permitir revisar o script. Em caso de instalação parcial, o operador recebe um diagnóstico antes de qualquer substituição. Na atualização, o procedimento atual guarda e restaura a unidade e o código se a saúde falhar.
