- [x] 1.1 Validar assinaturas, recuperação e atualização na VPS.

## Evidências

Os 78 testes passaram localmente e na cópia baixada do GitHub. O verificador da geração 1 aceitou a geração 2. Os testes com chaves descartáveis recusaram adulteração, outra chave, retrocesso e conteúdo divergente com o mesmo número.

A simulação em contêiner sem rede externa, com controle de serviços simulado, cobriu a instalação, a pausa por reprodução, falha de testes, alteração administrativa isolada e restauração do código, scripts e unidades após falha de HTTPS.

A migração pelo Termix instalou 4d671983. O primeiro disparo registrou que o serviço já estava atualizado. Depois de confirmar a nova revisão no GitHub, rearmamos somente o timer para antecipar o ciclo. Ele disparou às 11h59 de Brasília e instalou 9947e8f4 sem iniciar o serviço de atualização à mão. O backup, os dois manifestos, as somas dos scripts e da assinatura, o painel HTTPS e o agendamento seguinte foram conferidos. Configurações, domínio, credencial administrativa e Caddy permaneceram iguais. A reversão foi provocada apenas no ambiente isolado.
