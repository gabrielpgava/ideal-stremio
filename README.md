# Ideal Stremio

Escolha entre **🎙️ Dublado** e **💬 Legendado** na ficha do filme ou da série.

## [▶ Abrir configuração do Ideal](https://ideal.188-68-55-35.sslip.io/configure)

1. Abra o link acima. Cada acesso cria uma configuração nova, sem pedir chave. **Salve a página nos favoritos** para voltar à mesma instalação.
2. Escolha **Econômico** (720p e 5 GB), **Equilibrado** (1080p e 10 GB) ou **Cinema** (4K e 40 GB). Ajuste áudio, aparência e catálogos e clique em **Salvar preferências**. Os ajustes valem para os dois addons.
3. Clique em **Instalar Dublado** e confirme no Stremio Web. Volte à aba do Ideal e repita com **Instalar Legendado**.

| Para assistir | Escolha no Stremio |
| --- | --- |
| 🎙️ Com áudio em português | Ideal • Dublado |
| 💬 Com legendas em português | Ideal • Legendado |

Em **📺 Resoluções e tamanho**, toque na resolução para ativá-la ou desativá-la. Use **−** e **+** ou digite a quantidade por idioma. O padrão é três opções por resolução. **∞** remove o limite daquela linha. Em **Mais resoluções**, você pode incluir vídeos sem resolução informada. Eles podem ser 4K mesmo com o 4K desmarcado.

Depois da instalação, use o favorito para mudar a qualidade ou a aparência. As próximas buscas usam os ajustes salvos. Se mudar a ordem ou a seleção dos catálogos, reinstale os addons para atualizar as fileiras. Em **Segurança dos links**, você pode desativar os endereços de instalação e gerar novos.

Se o vídeo tiver duas faixas, escolha o áudio e a legenda no player.

**TorBox opcional** · Cada configuração começa sem conta. Para usar o TorBox, salve sua própria chave na página. Dublado e Legendado compartilham o limite dessa configuração.

**Guarde os links em privado.** Se um botão não funcionar, use **Copiar link** e cole na busca de complementos do [Stremio Web](https://web.stremio.com/#/addons).

## Hospede o Ideal no seu servidor

No Debian com systemd, use a mesma linha para **instalar ou atualizar**.

```sh
curl -qfsS https://raw.githubusercontent.com/gabrielpgava/ideal-stremio/main/install.sh | sudo sh
```

Se já estiver como root, troque `sudo sh` por `sh`. O [instalador](install.sh) executa a versão da `main` como administrador.

Antes de começar, aponte um domínio para o servidor e deixe as portas 80 e 443 disponíveis. Quando o instalador perguntar, digite só o domínio, por exemplo `ideal.seusite.com.br`.

O instalador configura o HTTPS pelo Caddy e testa o acesso. Abra o link exibido no final para instalar **Dublado** e **Legendado**. Salve a página nos favoritos.

O instalador ativa a atualização automática do aplicativo pela `main` a cada hora. O próprio atualizador e as unidades do Ideal recebem versões assinadas pelo mantenedor. Instalações anteriores à primeira geração assinada precisam repetir a linha uma vez para migrar. O domínio salvo e os links continuam os mesmos. Se preferir gerenciar o proxy por conta própria, pressione Enter sem digitar um domínio. [Consulte o guia de hospedagem](docs/servidor.md#hospedagem-própria).

[Configuração local](http://127.0.0.1:7000/configure) · [Servidor, TorBox e testes](docs/servidor.md) · [SDK](docs/README.md)

Abra `/status` no domínio do servidor para acompanhar a indexação pública. A página atualiza a cada minuto e conta arquivos em cache, sem exibir títulos ou dados da conta. A estimativa por mil fichas usa a última hora da fila geral.
