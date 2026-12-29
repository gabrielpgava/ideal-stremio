## Why
Uma edição com arquivo válido ficou na capa do episódio. A API do TorBox respondeu com um domínio oficial de mídia ausente na lista do Ideal. A consulta HEAD devolveu 503 antes da leitura das faixas.

## What Changes
- Reconhecer os subdomínios de distribuição documentados, com o mesmo controle na reprodução e na análise.
- Testar a rejeição de domínios parecidos, porta, credenciais e HTTP.

## Capabilities
### New Capabilities
- `torbox-official-cdn` Validação dos destinos de distribuição.

## Impact
Entrega no player nativo e diagnóstico de arquivos já registrados.
