# Verificação do instalador da main

O script e o pacote público de d8b7077 responderam com HTTP 200. A cópia de install.sh obtida por HTTPS coincidiu com o arquivo da main e com a cópia no pacote.

Em uma máquina virtual Debian 12.15 ARM64 com systemd, sem Node pré-instalado, executei a linha publicada no README como usuário com sudo. A VPS da família permaneceu fora desse ensaio.

- O instalador recusou um diretório de configuração incompleto e uma segunda execução sob bloqueio.
- A primeira execução instalou o Node 24.24.0 em /opt. O Ideal ficou ativo, /health retornou sucesso e /configure redirecionou para uma configuração individual. Os dois arquivos privados de configuração ficaram com permissão 0600. O teste não registrou seus conteúdos.
- A segunda execução gerou um backup. A configuração, as credenciais e os arquivos de controle do estado e do proxy permaneceram idênticos. Não sobraram pastas temporárias da instalação.
- Uma incompatibilidade de versão provocada em uma cópia de teste disparou a reversão. Conferi o código restaurado, a unidade do systemd, os arquivos de controle e a recuperação da saúde.
- ShellCheck passou nos quatro scripts. O pacote x64 do Node passou na conferência de SHA-256 e executou em um contêiner Debian x64. O teste integral de systemd foi em ARM64.

A emissão de certificado e a configuração do domínio continuam com o administrador de cada servidor.
