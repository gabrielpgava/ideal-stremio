## 1. Varredura
- [x] 1.1 Testar páginas, rodízio, falhas e persistência.
- [x] 1.2 Verificar o serviço na VPS.

## 2. Evidências
Os 75 testes passaram, incluindo paginação, episódios intermediários, retomada da fila e calendário por temporada. A atualização da VPS para a revisão a7e843e preservou o HTTPS e as configurações. O procedimento criou um backup.

O contador da varredura avançou de 1 para 2, com 48 filmes e 50 séries na fila naquele momento. Outro processo leu do disco os resultados de um filme e de um episódio. O arquivo de progresso tinha permissão 0600. O diagnóstico da API indicou duas opções por grupo em Dexter T02E03. A varredura segue em andamento.
