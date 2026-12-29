- [x] 1.1 Implementar, testar a reversão em isolamento e validar o timer e o painel em produção.

## Evidências

76 testes passaram. Em contêiner sem rede externa, com systemd simulado, a instalação, o adiamento por uso, a interrupção por testes, a reversão após falha de HTTPS e a atualização subsequente preservaram os arquivos de configuração e estado sintéticos.

Na VPS, o instalador ativou o timer. Um ciclo sem mudança reconheceu a revisão instalada. Após o disparo manual do serviço do timer, o atualizador instalou a revisão 37651993 sobre 796e759c, com backup, validação dos manifestos e HTTPS. As configurações conferidas permaneceram iguais. O navegador confirmou os três campos em /status. Não foi provocada falha em produção.
