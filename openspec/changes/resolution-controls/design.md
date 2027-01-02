## Context
O filtro atual agrega resoluções baixas e corta a lista inteira por idioma.

## Decisions
Manter a leitura dos perfis antigos. Salvar limites por categoria nos novos perfis, com zero para ilimitado. Usar 0 para altura ausente e -1 para outras alturas. Aplicar a cota após ordenar e eliminar duplicatas. Manter links existentes.

## Risks
Um arquivo sem informação de resolução pode ser pesado. Exibir o aviso junto ao controle e preservar o filtro de tamanho.
