## 1. Recuperação
- [x] 1.1 Testar ausência nos índices, isolamento e rejeição de pacote inseguro.
- [x] 1.2 Validar no servidor e no Stremio.

## 2. Evidência de validação
- Antes da correção, Dexter T02E03 não aparecia nas fontes do Ideal no Desktop. Havia 16 candidatos distintos no cache, 11 com arquivo aprovado. Os dois pacotes brasileiros continham atalhos e permaneceram bloqueados.
- Duas edições com áudio PT-BR e inglês e legenda em português estavam na conta, com arquivo e tamanho conferidos no cache, mas ausentes dos índices.
- A regressão falhou antes da mudança e passou depois. Os 67 testes passaram em sequência. A VPS instalou a revisão ad2c78f com backup, testes, HTTPS e configurações conferidas.
- Depois da correção, o Desktop exibiu 1080p e 2160p em ambos os grupos. Na reprodução curta de 1080p pelo Dublado, houve imagem e avanço até 00:07 com Português (Brasil) selecionado. Pelo Legendado, o 2160p retomou em 00:07 e avançou até 00:10 com imagem. O menu oferecia legenda em português. Não houve confirmação auditiva de diálogo nem alteração de preferências.
