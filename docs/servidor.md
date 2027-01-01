# Ideal Stremio · Guia técnico

[Documentação local do SDK do Stremio](README.md)

Instale **Ideal • Dublado** e **Ideal • Legendado** para filtrar as opções na ficha de um filme ou episódio. Dentro de cada configuração, os dois addons usam a mesma conta TorBox opcional. O modo nativo faz a própria busca por título, ano ou episódio e dispensa a instalação de addons de fontes. Outros addons instalados continuam exibindo seus próprios resultados.

## Servidor nativo • 0.7.4

Ao abrir uma ficha, o Ideal consulta o IMDb e usa o Cinemeta se faltar o título ou o ano. Se o índice antigo não render opções, a mesma abertura aguarda a atualização em andamento. A disponibilidade depende dos arquivos presentes no TorBox e dos filtros da instalação.

Abra `/configure` para gerar um UUID. Salve nos favoritos o endereço completo após o redirecionamento, incluindo o trecho após `#`. Ele permite administrar somente essa instalação. Os links de instalação dão acesso à reprodução e devem ficar privados. Pelo Stremio, a opção de configurar reabre o mesmo UUID sem dar acesso à edição da conta.

Na VPS, cada UUID tem sua própria chave opcional e histórico de análises. O limite de novos registros para análise é de dois por ficha e cinco em 24 horas, somados entre os dois idiomas. A reprodução é independente desse contador. Se você cadastrar a mesma conta em várias configurações, os limites do plano TorBox continuam vinculados à conta. O acesso antigo pelo caminho privado continua funcionando separadamente.

### Hospedagem própria

Use um servidor Debian com systemd ativo, curl, certificados HTTPS, tar, gzip, sha256sum e flock. A porta local 7000 precisa estar livre na primeira instalação. A mesma linha instala ou atualiza o serviço.

```sh
curl -qfsS https://raw.githubusercontent.com/gabrielpgava/ideal-stremio/main/install.sh | sudo sh
```

Se já estiver como root, substitua `sudo sh` por `sh`. O comando executa código da `main` como administrador. Você pode revisar o [instalador](../install.sh) e os [scripts de implantação](../deploy/) antes de executar. O Ideal usa o Node de `/usr/bin/node` a partir de 20.19. Em x64 e ARM64, se precisar, baixa o [Node.js 24.24.0](https://nodejs.org/dist/v24.24.0/) para uso exclusivo do serviço em `/opt` e verifica o [SHA-256](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) antes de extrair.

1. Aponte o registro A do domínio para o IPv4 público do servidor. Se houver AAAA, confira se o IPv6 também chega ao servidor. Deixe as portas TCP 80 e 443 acessíveis pela internet.
2. Execute o comando em um terminal interativo. Digite apenas o domínio quando solicitado. O instalador usa o [HTTPS automático do Caddy](https://caddyserver.com/docs/automatic-https) e instala o pacote do Debian se necessário. Se o Caddy já atende outros sites, o instalador guarda uma cópia do Caddyfile, acrescenta o bloco do Ideal, valida e recarrega o serviço.
3. Aguarde a emissão do certificado. O instalador testa o redirecionamento de configuração e compara o arquivo público do configurador com o da instalação. Quando o link aparecer, abra-o e salve a página nos favoritos. Use essa mesma página para instalar Dublado e Legendado.

O instalador guarda só o nome do domínio em `/etc/ideal-stremio/domain`. A página pública `/configure` cria uma configuração nova a cada acesso. Para editar uma configuração existente, use seu favorito privado.

**Proxy próprio.** Deixe o campo em branco para preservar seu proxy. Sem terminal interativo, essa etapa também é ignorada. Se outro serviço já ocupa as portas, encaminhe o HTTPS para `127.0.0.1:7000` nele. Veja o [exemplo do Caddy](../deploy/Caddyfile.example). Mantenha a porta 7000 local e evite logs com caminhos privados.

**Se o HTTPS falhar**, confira DNS e portas. O script desfaz o bloco que acrescentou ao Caddyfile e mantém o Ideal instalado. Corrija o problema e repita o comando. Verifique o serviço local com `curl -fsS http://127.0.0.1:7000/health`.

### Atualizações automáticas

A instalação via systemd ativa `ideal-update.timer`. Ele consulta a `main` oficial cerca de dois minutos após a ativação e depois a cada hora. Quem usa uma versão personalizada deve desativar o timer para evitar que o código local seja substituído. Use `sudo systemctl disable --now ideal-update.timer` para desativar e `sudo systemctl enable --now ideal-update.timer` para reativar.

O atualizador fixa a revisão e compara `src` e `public`. Se houver mudanças, executa os testes com usuário temporário, sem rede externa e sem acesso às credenciais. A atualização espera as transmissões do Ideal terminarem e respeita duas horas após a última conexão com um ticket válido. Se houver uso, tenta novamente no próximo ciclo.

O serviço guarda a versão anterior em `/opt`, confere a saúde local, os manifestos e o HTTPS do domínio configurado. Se falhar, restaura a versão anterior. A página `/status` mostra a versão, o início do identificador do commit e a data da instalação em horário de Brasília. Use `systemctl list-timers ideal-update.timer` e `journalctl -u ideal-update.service -n 20` para conferir a execução.

O aplicativo atualizado recebe acesso normal às credenciais do Ideal. Ative essa opção apenas se confiar na manutenção da `main`. O próprio atualizador e as unidades do Ideal passam a receber atualizações assinadas. Uma instalação anterior à geração 1 precisa repetir a linha uma única vez entre sessões de reprodução. Esse comando também reativa o timer. Na primeira migração, a versão antiga permite verificar apenas as conexões abertas com `ss` (pacote iproute2). A atualização reinicia o Ideal e preserva os links, `/etc/ideal-stremio`, `/var/lib/ideal-stremio` e os demais sites do proxy. Uma instalação incompleta ou um serviço parado interrompe o comando. Confira `systemctl status ideal-stremio` e os caminhos indicados antes de tentar de novo. O comando não altera DNS nem firewall.

**Assinatura do atualizador.** A instalação inicial confia no instalador e no pacote oficial por HTTPS. Nos ciclos automáticos, a chave pública já instalada verifica a assinatura Ed25519 dos scripts administrativos, do verificador, da chave e das unidades do Ideal. Mudanças nesses arquivos exigem uma geração superior. Uma assinatura inválida interrompe o ciclo antes da troca. A proteção de geração se aplica ao atualizador. O aplicativo continua acompanhando a `main` com as permissões do serviço. O timer não atualiza o Debian, o Caddy nem o Node do sistema.

**Para o mantenedor.** Revise a lista de arquivos em `deploy/verify.mjs` e as mudanças administrativas antes de publicar. Para cada mudança assinada, consulte a geração em `deploy/updater.json` e execute `node scripts/sign-updater.mjs N` substituindo N pelo próximo número, sem editar o JSON à mão. Confira `node deploy/verify.mjs` e `npm run check` antes de publicar o pacote e a assinatura juntos. Guarde a chave privada de assinatura fora do repositório em `~/.config/ideal-stremio/updater.pem`, com permissão 0600. A perda dessa chave exige uma nova instalação de confiança nos servidores que a utilizam. O painel mostra a geração que acompanha a instalação em execução.

Para instalar a partir de uma cópia local revisada, use `sudo sh deploy/install.sh --native`. Para desenvolvimento local, execute `node scripts/setup.mjs --native` e `node src/server.mjs`. Guarde o caminho privado mostrado pelo assistente.

### Preferências e catálogos

Na versão 0.7, abra `/configure` e guarde o endereço completo. **Salvar preferências** aplica as opções aos dois idiomas e ao perfil combinado. As instalações antigas mantêm os parâmetros do endereço até o primeiro salvamento. Depois disso, os valores salvos prevalecem sobre a resolução e o dual-audio do endereço. Reinstale os addons ao mudar as fileiras do manifesto. O perfil combinado continua disponível.

O servidor mantém os ajustes em `preferences/<UUID>.local.json` no diretório de estado, com acesso restrito e gravação por substituição. O limite é de 10 mil configurações salvas por servidor. Preserve esse diretório nos backups. Localmente o padrão é `.ideal-state`. No Docker, monte um volume gravável pelo usuário node em `/home/node/.ideal-state`.

**Substituir links de instalação** invalida os endereços anteriores e os tickets de reprodução da instalação. Reinstale os addons pelo favorito. Uma conexão de vídeo já aberta pode continuar. Se o próprio favorito administrativo vazar, desconecte a conta e crie outra configuração.

- **Por idioma** consulta também as fichas populares indexadas na VPS. Com TorBox, a lista de séries prioriza títulos com o primeiro episódio disponível. **Cinema em casa** seleciona lançamentos WEB-DL ou WEBRip deste ano e do anterior. **Disponíveis agora** exige arquivo elegível no cache TorBox e exclui o filme de demonstração. O nome pode sugerir o idioma até a verificação das faixas.
- **Em alta** e **Séries em destaque** usam as primeiras três páginas do ranking Cinemeta. **Lançamentos** cobre os últimos 180 dias da seleção. **Mais bem avaliados** exige nota de pelo menos 8. **Família** reúne animações e filmes familiares. **Sessão do momento** escolhe gêneros pela hora de Brasília. **Cinema brasileiro** consulta filmes de produção brasileira no Wikidata. Essas listas ajudam na descoberta. A busca por fontes ocorre ao abrir a ficha.
- **Diagnóstico** mostra o tempo de resposta do Ideal, do TorBox quando conectado e das consultas de metadados. Os testes de filme e episódio informam quantas opções passaram pelos filtros do perfil combinado, sem registrar downloads nem iniciar o player. O tempo mede a resposta dos serviços, não a velocidade de reprodução.

A lista por idioma inclui **Sintel (2010)**, do projeto [Durian da Blender Foundation](https://durian.blender.org/download/). Há links para as versões em português no YouTube e uma opção de [MP4 no Internet Archive](https://archive.org/details/Sintel) com a legenda em português do estúdio. As versões no YouTube são identificadas pelos respectivos publicadores. A faixa de legenda do MP4 pode exigir seleção no player. Nenhum vídeo é copiado para o servidor.

### Como escolher o vídeo

Um vídeo com duas faixas e legenda em português pode aparecer nos dois addons. No player, selecione português do Brasil para assistir dublado ou escolha o outro áudio indicado e ative a legenda em português. O Stremio decide qual faixa toca primeiro.

Cada idioma começa com três opções do TorBox nas novas configurações. É possível escolher 3, 6, 12 ou todas as opções elegíveis. O perfil antigo sem ajustes salvos mantém o limite de cinco. Faixas confirmadas vêm antes da qualidade preferida. Quando nenhuma resolução marcada está disponível naquele idioma, o fallback opcional recupera uma alternativa inferior à preferida. Os limites de tamanho e resolução continuam valendo. Um teto de tamanho exclui arquivos TorBox sem tamanho conhecido. Quando há várias, a primeira recebe **Sugestão**. A quantidade de pessoas compartilhando o arquivo ajuda na ordenação e fica fora do cartão do TorBox.

- **Inglês** indica que os dados da faixa de áudio informam esse idioma.
- **Inglês provável** é uma estimativa pelo nome do arquivo ou pelo idioma original da obra. **Dublado (provável)** indica que a fonte anuncia dublagem, ainda sem verificação da faixa.
- **Dual-audio provável** indica duas faixas anunciadas. O idioma ainda precisa ser verificado.
- **Confira o áudio** aparece quando faltam pistas confiáveis. Abra o menu de áudio do Stremio para conferir as opções.
- **Legenda em português** informa o idioma do texto. A fala pode estar em outro idioma.

A busca usa o ID IMDb, o título, o ano e o episódio. O Wikidata pode fornecer o título brasileiro e o idioma original. O Ideal consulta Knaben, API Bay, YTS para filmes, EZTV para episódios e Nyaa. Na integração com o TorBox entram também Torrents-CSV e BitSearch pelo nome original e pelo nome localizado quando disponível. Para episódios, uma consulta adicional ao BitSearch usa DUAL. A etiqueta sozinha não comprova o idioma. O [índice brasileiro](https://github.com/felipemarinho97/torrent-indexer) é consultado por IMDb. Se o índice agregado não produzir candidatos para um filme, há uma consulta específica ao Torrent dos Filmes por nome e IMDb.

O servidor verifica até 96 candidatos distintos por ficha em quatro lotes de até 24. Cada lote exige os arquivos do cache. No proxy do TorBox, atalhos .url de até 4 KiB com tamanho explícito ficam isolados e nunca são requisitados. Outros itens perigosos invalidam o pacote. Vídeos promocionais com chamadas explícitas como “Acesse o oficial” são excluídos da seleção. Se ainda houver dois vídeos elegíveis para o mesmo filme ou episódio, o pacote é descartado. Uma pausa da conta descarta o resultado parcial. Uma fonte que responde com HTTP 429 entra em pausa por pelo menos um minuto, respeitando um prazo maior do provedor.

Com TorBox, o perfil Legendado também oferece filmes e episódios para buscar legendas no Stremio quando não há versão legendada. Essas opções exibem o áudio disponível ou estimado e ficam fora da continuidade de episódios. Se a faixa vier sem idioma, uma indicação explícita de dublagem continua como provável. Uma faixa identificada apenas como inglês descarta a indicação de dublagem. Pacotes exigem um arquivo identificado para o episódio, conferido novamente ao reproduzir. O Stremio decide o avanço automático. O Ideal agrupa opções por idioma, resolução, dual-audio e transporte, sem guardar histórico familiar.

### Populares em segundo plano

O servidor inicia a fila cinco segundos após ligar. Ele percorre as páginas públicas de [filmes](https://cinemeta-catalogs.strem.io/top/catalog/movie/top.json) e [séries](https://cinemeta-catalogs.strem.io/top/catalog/series/top.json) do Cinemeta. Os dez primeiros filmes e as cinco primeiras séries entram na fila rápida a cada 20 minutos. Ela prioriza o episódio mais recente e inclui a estreia.

Enquanto há populares na fila rápida, uma de cada três rodadas fica reservada para o restante do catálogo. Depois, todas as rodadas avançam pelo catálogo. A cada quatro rodadas dessa varredura, uma é para filmes e três para séries. O Ideal alterna as séries da página até visitar todos os episódios regulares já lançados que o TVmaze identifica. Calendários grandes são divididos por temporada. Após a última página, cada lista volta ao início depois de uma hora. A ordem dos títulos pode mudar entre consultas.

A VPS espera 20 segundos entre trabalhos. O diretório privado `catalog-v1` guarda o progresso e os candidatos públicos comprimidos por ficha. A fila pausa se restar até 1 GiB ou até 10% do espaço ou dos inodes. Ao reiniciar, o Ideal retoma o trabalho e pode servir candidatos antigos enquanto renova a busca. Uma ficha percorrida pode não ter nenhuma opção segura.

Ao abrir a ficha, o Ideal continua conferindo o cache, os arquivos e as faixas disponíveis na instalação. A varredura não usa histórico, acessa contas, consome vagas de análise ou cria links de reprodução. Para acompanhar o progresso, execute `journalctl -u ideal-stremio -g 'Populares:|Catálogo:' -n 10 --no-pager`.

### Antecipação de episódios

Quando o Stremio solicita as fontes de um episódio nos dois addons, o Ideal reutiliza os anúncios da série por até dez minutos. A capa em um catálogo de terceiros não gera um aviso ao Ideal. O calendário de episódios regulares já lançados vem do [TVmaze](https://www.tvmaze.com/api), sob licença [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/). O servidor confere o IMDb antes de usar a ordem dos episódios.

O próximo episódio tem prioridade, inclusive ao mudar de temporada. Para limitar o trabalho da VPS, a ficha prepara buscas específicas para até outros 24 episódios, uma a cada cinco segundos, depois do próximo. Séries longas compartilham o índice geral. Ao abrir uma ficha distante, a busca direta tem prioridade. O servidor guarda até oito séries e 96 pesquisas em memória por instalação. A fila é interrompida na pausa da conta.

Essa preparação não consulta o TorBox nem consome vagas de análise. Cada ficha ainda precisa confirmar o arquivo e o idioma. Uma versão nova pode aparecer ao reabrir a ficha. Se o calendário falhar, a consulta direta continua disponível.

### Disponibilidade e segurança

Uma capa no catálogo não garante que uma cópia em cache esteja disponível. O servidor de produção usa o modo nativo, exige TorBox para os resultados dos índices e não entrega P2P diretamente. Sem o TorBox permanecem apenas as fontes independentes de teste. Entradas com extensão perigosa, listas ambíguas ou sem arquivo elegível são descartadas. Os formatos verificados no caminho TorBox são MKV, WebM, MP4 e M4V. Antes de servir o arquivo, o servidor exige uma faixa de vídeo no cabeçalho do contêiner. Uma extensão ou um cabeçalho válido por si só não elimina todo risco. Mantenha o cliente atualizado.

### Recuperação de filmes e episódios

Quando uma edição já analisada desaparece da busca, o Ideal procura a mesma edição entre os registros da conta. Ele percorre a [lista do TorBox](https://api-docs.torbox.app/operations/get_torrent_list) em páginas de 100 até o fim. A primeira consulta com análises salvas cria o índice. Os dois addons usam o mesmo índice por dez minutos. A próxima consulta após esse prazo atualiza a lista. As análises novas entram também no índice ativo.

Cada instalação guarda o arquivo privado `library.local.json` com os identificadores e o estado de conclusão. As faixas ficam em `tracks.local.json`, sem descartar as antigas ao chegar a 500. Relatórios já descartados precisam de nova análise. O Ideal continua conferindo a disponibilidade e os arquivos antes de oferecer uma opção. A paginação não cadastra itens nem consome as vagas de análise.

### TorBox opcional em instalação nativa com systemd

O administrador usa o link privado de configuração acrescido de `#torbox=SEGREDO`, substituindo SEGREDO pelo conteúdo de `/etc/ideal-stremio/owner`. Guarde o endereço completo em local seguro. O fragmento é uma credencial administrativa e não faz parte do manifesto. Para revogá-lo, substitua o arquivo por outro segredo aleatório com 40 dígitos hexadecimais, mantenha a permissão 0600 e reinicie o serviço. Use HTTPS. O TorBox requer uma [API key](https://torbox.app/settings) e um plano pago ativo. O campo só grava a chave, sem exibi-la novamente. A chave vale para todos os dispositivos e fica no arquivo privado `/var/lib/ideal-stremio/torbox.local.json`, com permissão 0600. A instalação padrão sem systemd funciona com os índices e sem gestão do TorBox.

A [API do TorBox](https://api-docs.torbox.app/docs/torrents) recebe os hashes elegíveis para verificar o cache. O player usa um endereço temporário. O servidor pede o cadastro de itens somente em cache, com o envio a outros usuários desativado, ao tocar ou ao verificar faixas. Quando não há uma opção validada, a lista pode ficar vazia. Em caso de falha ao iniciar, volte ao título e selecione outra opção. Nunca há troca silenciosa de HTTPS para P2P.

Se o plano expirar ou houver erro da API, suspendemos a integração. Nova verificação na primeira busca elegível após 30 minutos para plano ou chave, 10 para limites e 2 para erro temporário. O prazo do provedor prevalece se for maior. O botão **Verificar agora** permite antecipar o teste após a renovação, respeitando o prazo obrigatório do provedor. A retomada requer conta paga válida e resposta correta do cache. A falta de um arquivo isolado não suspende a conta.

### Atualização

Na instalação por systemd, execute `sudo sh deploy/update.sh` a partir da nova revisão. O script valida o código, preserva as chaves e o proxy, guarda uma cópia em /opt e restaura a versão anterior se a verificação falhar. O servidor não faz pull automático do GitHub. O perfil já instalado continua consultando o mesmo endereço da VPS.

### Faixas e reprodução nativa

O Stremio é o player. O servidor consulta a estrutura do arquivo em cada novo link e encaminha o vídeo sob demanda com suporte a Range. O tráfego passa pela VPS, porque links da CDN podem conter a chave. Não há redirecionamento para o endereço privado da CDN ou gravação de vídeo em disco. Use apenas material que tenha autorização para acessar.

As fichas podem iniciar a verificação em segundo plano quando o servidor recebe pedidos dos dois idiomas para o mesmo vídeo e preferências dentro de 15 segundos. Esse sinal não comprova que alguém assistiu. Consultas de catálogo, preparação do episódio seguinte, HEAD e pedidos identificados como pré-carregamento não acionam a análise. Ao voltar à ficha, o resultado das faixas tem prioridade sobre o anúncio.

A análise dá preferência aos itens registrados. Antes de qualquer novo cadastro, o servidor reserva uma vaga no arquivo privado `audio-quota.local.json`. A análise manual compartilha a cota quando esse controle está ativo. Uma tentativa sem confirmação também conta, para evitar repetições. Em cada janela móvel de 24 horas, a análise pode registrar até dois arquivos por filme ou episódio e até cinco no total por instalação, somando os dois addons. Uma nova configuração com conta própria inicia esse controle automaticamente. Na instalação original, a análise automática exige que o administrador inicialize uma única vez esse arquivo com uma lista JSON vazia e permissão 0600 no diretório de estado do serviço. Preserve o arquivo nas atualizações. Um controle ausente ou inválido impede a análise automática.

O diagnóstico `node scripts/check-options.mjs tt33043892:2:3` mostra as quantidades por idioma na instalação original da VPS. Ele sinaliza a consulta como pré-carregamento para não registrar vídeos. Não exibe dados da biblioteca nem links de reprodução. Na VPS, acrescente `--coverage` para conferir se o índice estava pronto e contar por origem os anúncios, os itens em cache, os arquivos aceitos e as análises já salvas. Esse diagnóstico exige a credencial local de administração e não gera links de vídeo.

Na administração, abra **Verificar faixas de áudio** e informe um ID IMDb, por exemplo tt33043892:2:3. A ação manual consulta até cinco opções em cache a 1080p e pode registrá-las na conta TorBox. A inspeção pede até 256 KiB no início e, para MP4 e M4V, até oito trechos adicionais de 32 KiB. O limite total é de 512 KiB, com prazo compartilhado de 15 segundos. Falhas de leitura são tratadas como indisponibilidade. Os dados persistidos em tracks.local.json incluem um identificador derivado do arquivo e episódio e as línguas encontradas. Português sem região não confirma dublagem brasileira.

IntroDB e SkipDB recebem o ID IMDb e os números de temporada e episódio para informar os tempos de resumo e abertura na descrição. Os marcadores são da comunidade, com atribuição a [IntroDB](https://api.introdb.app/open-data/) e [SkipDB](https://skipdb.tv/) sob ODbL 1.0. O addon não cria botões no player nativo.

## Teste direto no GitHub

Copie uma das URLs e cole na busca de addons do Stremio. Confirme a instalação, abra **Ideal • Teste de idiomas** no catálogo e selecione o trailer em um dos idiomas.

| Perfil | URL do manifesto |
| --- | --- |
| Ambos | https://raw.githubusercontent.com/gabrielpgava/ideal-stremio/main/manifest.json |
| Dublado | https://raw.githubusercontent.com/gabrielpgava/ideal-stremio/main/dub/manifest.json |
| Legendado | https://raw.githubusercontent.com/gabrielpgava/ideal-stremio/main/leg/manifest.json |

A demonstração é estática. Ela usa os links do canal Disney+ Brasil para o teaser [dublado](https://www.youtube.com/watch?v=TkmbIPyNSFQ) e [legendado](https://www.youtube.com/watch?v=QUTRrn8G_bc). Em clientes sem suporte ao YouTube, escolha **Navegador**. O **Teste MP4** é um vídeo próprio de oito segundos sem som que verifica a reprodução direta. Nenhuma URL de provedor pessoal faz parte da demonstração.

## Modo opcional com manifestos externos

Quando configurado nesse modo, o servidor consulta por ID do IMDb ou TMDB as fontes que você adicionar. O catálogo e a busca podem continuar com o Cinemeta. Apenas use provedores de confiança e material autorizado. O servidor repassa referências de reprodução ao player e não baixa nem armazena os vídeos. Resultados P2P estão identificados e dependem do suporte do cliente.

### No computador

Use Node.js 20.19 ou mais recente (preferencialmente 24). Não há pacotes npm externos.

```sh
git clone https://github.com/gabrielpgava/ideal-stremio.git
cd ideal-stremio
node scripts/setup.mjs
node src/server.mjs
```

Informe uma URL HTTPS de manifesto por linha e termine com Enter em branco. O assistente mostra um endereço local privado. Abra-o no mesmo computador e escolha a resolução máxima e a preferência de dual-audio. Use **Copiar link** para instalar. Para TVs e outros dispositivos use HTTPS com domínio acessível a eles.

- A chave no caminho dá acesso ao addon. Mantenha os links gerados e o arquivo `config.local.json` privados. Para trocar as fontes, edite a lista `providers` nesse arquivo e reinicie o serviço. Para revogar links, troque `key` por um valor aleatório novo e reinstale.
- O filtro usa nome, descrição e nome do arquivo. Identificações incorretas na origem podem aparecer nos resultados. A marcação “Legendado” não verifica as legendas nem força a faixa do player. O filtro oculta idiomas desconhecidos, mantém resoluções desconhecidas identificadas e exibe até cinco entradas diretas por grupo.
- Cada instalação consulta somente manifestos fixados no servidor. Não há proxy aberto nem cadastro de destinos pelo navegador. A chave do addon não deve ser enviada para terceiros. Desative ou filtre logs de caminhos completos no proxy.

### Em uma VPS Debian 13 com systemd

Confirme que a porta local 7000 está livre. Para configurar provedores externos, use uma cópia revisada deste projeto e execute `sudo sh deploy/install.sh`. O instalador verifica os testes antes de copiar os arquivos, solicita os provedores se necessário e preserva instalações existentes. A configuração fica em `/etc/ideal-stremio/config.local.json` e o serviço recebe uma cópia do systemd.

Aponte um domínio para a VPS e configure o proxy HTTPS existente para `127.0.0.1:7000`. O exemplo em `deploy/Caddyfile.example` mostra o bloco para o Caddy. Preserve as demais configurações do servidor. Troque somente a parte `http://127.0.0.1:7000` do endereço de configuração pelo domínio HTTPS e abra-o.

```sh
systemctl status ideal-stremio
curl -fsS http://127.0.0.1:7000/health
```

### Em Docker

Gere a configuração antes e monte-a somente para leitura com permissão para o usuário do container. O Dockerfile não inclui configurações privadas. Configure o proxy para a porta interna 7000.

```sh
docker build -t ideal-stremio .
docker run -d --name ideal-stremio --restart unless-stopped \
  --user "$(id -u):$(id -g)" -p 127.0.0.1:7000:7000 \
  -v "$PWD/config.local.json:/app/config.local.json:ro" ideal-stremio
```

## Verificação local

`node --test` verifica a separação, os perfis estáticos, os IDs de episódios, o isolamento de falhas, as consultas simultâneas e as rotas reais com provedores simulados. `node scripts/demo.mjs` regenera os JSON públicos de forma determinística. Protocolo de referência em [Stremio Addon SDK](https://stremio.github.io/stremio-addon-sdk/protocol.html).

A versão inicial usa um único destino de reprodução por resultado e ignora entradas com cabeçalhos de proxy privados. O controle de idioma classifica as versões sinalizadas pelo provedor. Ele não substitui a seleção de faixa em um arquivo com múltiplos áudios.

### Carregamento das fichas

Na VPS, o Ideal confere as capas dos próprios catálogos em lotes de até 24 arquivos. Reutiliza essa consulta por dois minutos e confere o arquivo de novo ao abrir a ficha. A pesquisa detalhada começa pelos dois primeiros filmes de cada catálogo ou pelos quatro primeiros de cada busca. Uma fila de até oito títulos dá prioridade ao próximo episódio da mesma temporada quando há uma primeira resposta de vídeo. A antecipação consulta apenas metadados públicos. Não registra itens no TorBox nem lê o histórico da família.

Os dois addons compartilham o índice em memória. Os resultados duram dez minutos. Ao renovar, o Ideal pode usar a lista anterior por até uma hora, sujeita a uma nova consulta de disponibilidade. Uma resposta sem opções permite nova pesquisa após 30 segundos, no próximo pedido. Credenciais, tickets e vídeos ficam fora desse índice. Os pedidos de catálogo não trazem a lista Continuar assistindo ou a ordem das buscas de outros addons.
