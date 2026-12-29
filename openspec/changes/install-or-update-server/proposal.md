## Why
Quem hospeda o Ideal hoje precisa baixar o repositório e escolher entre dois comandos. Uma URL estável permite instalar e atualizar com a mesma linha.

## What Changes
- Publicar um instalador de uma linha na main. Baixar a revisão pública por HTTPS e detectar o estado do serviço.
- Reaproveitar os scripts de instalação e atualização, os testes, o backup e a reversão.
- Evitar dependência de Node global em um servidor novo e preservar as configurações de instalações existentes.

## Capabilities
### New Capabilities
- `server-installer` — instalação e atualização do Ideal via curl.

## Impact
README, guia de servidor, scripts de instalação, testes Linux e publicação do código no GitHub. O serviço de produção não executa o instalador durante o teste.
