# Ideal Stremio

[Documentação local do SDK do Stremio](docs/README.md)

Escolha **Dublado**, **Legendado** ou os dois grupos juntos. Você pode instalar os perfis separados na mesma conta do Stremio. O modo nativo faz a própria busca por título, ano ou episódio e dispensa a instalação de addons de fontes. Outros addons instalados continuam exibindo seus próprios resultados.

## Servidor nativo • 0.5.0

Na VPS Debian, use `sh deploy/install.sh --native` como administrador na primeira instalação. Localmente, use `node scripts/setup.mjs --native` e `node src/server.mjs`. O assistente cria uma chave aleatória privada. Abra o caminho mostrado no seu domínio HTTPS ou em `http://127.0.0.1:7000`. Escolha o perfil, copie o link e instale-o no Stremio. Mantenha esse endereço privado.

O perfil combinado usa uma instalação e dois catálogos de filmes, dublados e legendados. Ambos vêm de resultados com ID IMDb, indicador de idioma, formato de filme e seeds. O servidor guarda as listas por 30 minutos. Os filtros de resolução e áudio duplo valem também para as capas. Quem instalou uma versão com um catálogo só pode precisar reinstalar uma vez pelo mesmo endereço para atualizar o manifesto. A chave do TorBox é preservada.

Cada catálogo inclui **Sintel (2010)**, do projeto [Durian da Blender Foundation](https://durian.blender.org/download/). Há links para as versões em português no YouTube e uma opção de [MP4 no Internet Archive](https://archive.org/details/Sintel) com a legenda em português do estúdio. As versões no YouTube são identificadas pelos respectivos publicadores. A faixa de legenda do MP4 pode exigir seleção no player. Nenhum vídeo é copiado para o servidor.

O servidor recebe o ID IMDb, busca o título e tenta obter o nome em português no Wikidata. Consulta Knaben (incluindo a busca pelo nome brasileiro), The Pirate Bay via API Bay, YTS para filmes, EZTV para episódios e Nyaa via RSS. Uma falha em um índice não bloqueia os demais. O resultado precisa corresponder ao título e ano ou episódio e ter indicações de áudio ou legenda em português. A disponibilidade depende do índice, dos nomes de lançamento e da data de atualização dos seeds. No modo combinado, quando não existe opção identificada para um episódio, resultados individuais sem idioma confirmado podem aparecer com aviso explícito e ficam fora dos dois perfis filtrados. O cache não comprova o idioma. Pacotes só são oferecidos com o arquivo do episódio identificado no TorBox e conferido de novo na reprodução. A continuidade usa bingeGroup por idioma, resolução, áudio duplo e transporte, independente do indexador. O cliente decide o avanço para o próximo episódio. Não guardamos histórico de reprodução da família. O rótulo reflete os dados publicados. Não há análise das faixas por download.

Em cada grupo, os itens prontos no TorBox vêm primeiro. A ordenação considera também resolução, seeds e preferência por áudio simples nos empates. Os perfis permitem até cinco resultados diretos e cinco em cache por idioma. P2P sem seeds conhecidos como ativos só aparece se houver cache confirmado, como opção TorBox. O serviço guarda índices em memória por dez minutos e buscas vazias por um minuto. Execute `node scripts/check-sources.mjs` para diagnosticar as respostas de metadados. O teste sem chave do TorBox espera HTTP 401.

### TorBox opcional em instalação nativa com systemd

O administrador usa o link privado de configuração acrescido de `#torbox=SEGREDO`, substituindo SEGREDO pelo conteúdo de `/etc/ideal-stremio/owner`. Guarde o endereço completo em local seguro. O fragmento é uma credencial administrativa e não faz parte do manifesto. Para revogá-lo, substitua o arquivo por outro segredo aleatório com 40 dígitos hexadecimais, mantenha a permissão 0600 e reinicie o serviço. Use HTTPS. O TorBox requer uma [API key](https://torbox.app/settings) e um plano pago ativo. O campo só grava a chave, sem exibi-la novamente. A chave vale para todos os dispositivos e fica no arquivo privado `/var/lib/ideal-stremio/torbox.local.json`, com permissão 0600. A instalação padrão sem systemd funciona com os índices e sem gestão do TorBox.

A [API do TorBox](https://api-docs.torbox.app/docs/torrents) recebe os hashes elegíveis para verificar o cache. A reprodução usa um endereço temporário e só adiciona ao TorBox um item já em cache quando o player solicita o link ou quando o administrador pede a análise de áudio. A seleção permanece disponível em P2P se houver seeds. Em caso de falha ao iniciar, volte ao título e selecione outra opção. Nunca há troca silenciosa de HTTPS para P2P.

Se o plano expirar ou houver erro da API, suspendemos a integração. Nova verificação na primeira busca elegível após 30 minutos para plano ou chave, 10 para limites e 2 para erro temporário. O prazo do provedor prevalece se for maior. O botão **Verificar agora** permite antecipar o teste após a renovação, respeitando o prazo obrigatório do provedor. A retomada requer conta paga válida e resposta correta do cache. A falta de um arquivo isolado não suspende a conta.

### Atualização

Na instalação por systemd, execute `sudo sh deploy/update.sh` a partir da nova revisão. O script valida o código, preserva as chaves e o proxy, guarda uma cópia em /opt e restaura a versão anterior se a verificação falhar. O servidor não faz pull automático do GitHub. O perfil já instalado continua consultando o mesmo endereço da VPS.

### Faixas e player web

Na administração, abra **Verificar faixas de áudio** e informe um ID como tt33043892:2:3. A análise é manual. Até cinco versões em cache podem ser registradas na conta TorBox. A inspeção pede intervalos HTTP de até 256 KiB no início e, para MP4 com metadados no fim, até 256 KiB adicionais. Não há fallback para baixar o arquivo inteiro. O resultado depende das tags MKV/MP4 e pode não identificar a região da faixa. Os dados persistidos em tracks.local.json incluem um identificador derivado do arquivo e episódio e as línguas encontradas. O administrador pode remover esse arquivo com o serviço parado. A consulta de metadados é independente da reprodução.

Em episódios, IntroDB e SkipDB recebem apenas o ID IMDb, a temporada e o episódio. SkipDB também pode receber a duração em segundos no player web. Os horários são sugestões da comunidade, com atribuição a [IntroDB](https://api.introdb.app/open-data/) e [SkipDB](https://skipdb.tv/) sob ODbL 1.0. Não baixamos a base completa. O player nativo recebe os tempos na descrição. A opção **Ideal • Player web** abre a primeira versão em cache de cada grupo com botões de avanço nos intervalos disponíveis. A reprodução depende dos codecs do navegador. Não há transcodificação nem sincronização de progresso com o player nativo.

Somente o player inicia a reprodução. Selecione apenas material que você tem autorização para acessar. Um resultado P2P exige um cliente compatível e pode expor o IP do dispositivo aos demais participantes. O servidor não entra na rede P2P nem registra histórico de reprodução. Os serviços de pesquisa recebem o ID ou os termos da busca.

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

Informe uma URL HTTPS de manifesto por linha e termine com Enter em branco. O assistente mostra um endereço local privado. Abra-o no mesmo computador e escolha idioma, resolução máxima e áudio duplo. Use **Copiar link** para instalar. Para TVs e outros dispositivos use HTTPS com domínio acessível a eles.

- A chave no caminho dá acesso ao addon. Mantenha os links gerados e o arquivo `config.local.json` privados. Para trocar as fontes, edite a lista `providers` nesse arquivo e reinicie o serviço. Para revogar links, troque `key` por um valor aleatório novo e reinstale.
- O filtro usa nome, descrição e nome do arquivo. Identificações incorretas na origem podem aparecer nos resultados. A marcação “Legendado” não verifica as legendas nem força a faixa do player. O filtro oculta idiomas desconhecidos, mantém resoluções desconhecidas identificadas e exibe até cinco entradas diretas por grupo.
- Cada instalação consulta somente manifestos fixados no servidor. Não há proxy aberto nem cadastro de destinos pelo navegador. A chave do addon não deve ser enviada para terceiros. Desative ou filtre logs de caminhos completos no proxy.

### Em uma VPS Debian 13 com systemd

Confirme que a porta local 7000 está livre. Instale os pacotes `nodejs`, `curl` e `iproute2` do Debian se necessário. A partir de uma cópia revisada deste projeto, execute `sudo sh deploy/install.sh`. O instalador verifica os testes antes de copiar os arquivos, solicita os provedores se necessário e preserva instalações existentes. A configuração fica em `/etc/ideal-stremio/config.local.json` e o serviço recebe uma cópia do systemd.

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
