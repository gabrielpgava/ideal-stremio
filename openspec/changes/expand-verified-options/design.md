## Context
Uma ficha busca metadados públicos e pede listas de arquivos ao TorBox. A detecção de áudio existente ocorre durante uma análise explícita ou ao tocar.

## Goals / Non-Goals
Ampliar resultados por idioma e manter os controles da conta, os dois manifestos e o transporte nativo. A prioridade entre addons é uma configuração do perfil no Desktop.

## Decisions
- Limitar a verificação a quatro lotes sequenciais de 24 para respeitar o limite de resposta da VPS. Compartilhar consultas iguais e invalidar todos os lotes se a conta mudar.
- Usar a mesma seleção de arquivo e sondagem do player para a leitura automática. A fila deve ser pequena, deduplicada e restrita às fichas solicitadas.
- Aproveitar títulos localizados e índices diretos. Nenhum link retornado pela busca pode ir ao player.
- Testar com arquivos sintéticos, comparar a API nas duas modalidades e só testar vídeo nos títulos autorizados.

## Risks / Trade-offs
Os provedores podem limitar consultas. Uma edição pode ficar disponível somente na próxima abertura da ficha. Não prometer uma quantidade fixa de vídeos.

## Limites autorizados
O perfil prioriza apenas as fontes de reprodução. A análise pode registrar no máximo dois itens novos por ficha e cinco por dia na instalação, apenas em cache e sem cobrança extra. Tratar uma janela móvel de 24 horas como dia para não abrir cota extra na virada. Reservar a cota antes do cadastro, manter a contagem após reiniciar, usar a mesma cota para os dois filtros e recusar novos cadastros se a persistência falhar.
