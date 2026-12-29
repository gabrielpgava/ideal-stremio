# Validação da fonte nativa

Versão 0.2.0, revisão implantada em 28/12/2026 (BRT), commit 4ca4f55ab68165094601dcda7d0410f2357d79f7.

- [x] Conferir o conteúdo da revisão extraída contra o repositório. Os hashes dos arquivos coincidiram.
- [x] Executar os 15 testes em Node.js 24 localmente e Node.js 20.19.2 no Debian 13. Ambos passaram.
- [x] Ativar o serviço com usuário dinâmico, acesso local via 127.0.0.1 e proxy HTTPS com Caddy. Verificar o estado ativo e o início automático dos dois serviços.
- [x] Validar externamente a configuração, o manifesto, CORS e o catálogo de teste. Consultar Sintel pelos três perfis, obtendo duas opções no perfil dublado e quatro no legendado. As contagens incluem alternativas para abrir o mesmo vídeo no navegador.
- [x] Confirmar a disponibilidade do MP4 e da legenda com requisições HTTP sem baixar o filme. Confirmar o manifesto após encerrar a sessão administrativa.

A seleção e a reprodução no cliente da família dependem do aplicativo usado. Não se testou a reprodução de mídia nem a seleção automática de faixas. A disponibilidade das fontes é variável. O serviço não exige instalar outros addons de fontes.
