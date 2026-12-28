# Ideal Stremio

Escolha **Dublado**, **Legendado** ou os dois grupos juntos. Você pode instalar os perfis separados na mesma conta do Stremio. O addon organiza somente as respostas dos provedores que você configura nele. Outros addons instalados continuam exibindo seus próprios resultados.

## Teste direto no GitHub

Copie uma das URLs e cole na busca de addons do Stremio. Confirme a instalação, abra **Ideal • Teste de idiomas** no catálogo e selecione o trailer em um dos idiomas.

| Perfil | URL do manifesto |
| --- | --- |
| Ambos | https://raw.githubusercontent.com/gabrielpgava/ideal-stremio/main/manifest.json |
| Dublado | https://raw.githubusercontent.com/gabrielpgava/ideal-stremio/main/dub/manifest.json |
| Legendado | https://raw.githubusercontent.com/gabrielpgava/ideal-stremio/main/leg/manifest.json |

A demonstração é estática. Ela usa os links do canal Disney+ Brasil para o teaser [dublado](https://www.youtube.com/watch?v=TkmbIPyNSFQ) e [legendado](https://www.youtube.com/watch?v=QUTRrn8G_bc). Em clientes sem suporte ao YouTube, escolha **Navegador**. O **Teste MP4** é um vídeo próprio de oito segundos sem som que verifica a reprodução direta. Nenhuma URL de provedor pessoal faz parte da demonstração.

## Usar com seus filmes e séries

O servidor consulta por ID do IMDb ou TMDB as fontes que você adicionar. O catálogo e a busca podem continuar com o Cinemeta. Apenas use provedores de confiança e material autorizado. O servidor repassa referências de reprodução ao player e não baixa nem armazena os vídeos. Resultados P2P estão identificados e dependem do suporte do cliente.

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
- O filtro usa nome, descrição e nome do arquivo. Identificações incorretas na origem podem aparecer nos resultados. A marcação “Legendado” não verifica as legendas nem força a faixa do player. O filtro oculta idiomas desconhecidos, mantém resoluções desconhecidas identificadas e exibe até cinco entradas por grupo.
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
