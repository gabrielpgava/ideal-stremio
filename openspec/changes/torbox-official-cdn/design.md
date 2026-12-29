## Context
O [suporte do TorBox](https://support.torbox.app/en/articles/13181686-accessing-torbox-with-nextdns) documenta os domínios de distribuição. O destino de produção para o episódio usou o sufixo tb-cdn.earth.

## Decisions
Aplicar uma única lista restrita à URL HTTPS devolvida pela API oficial. Continuar recusando redirecionamentos e validar vídeo, tamanho e intervalos antes da entrega. Nenhuma configuração de rede será modificada.

## Risks
Alterações futuras no domínio exigem nova verificação documental. Em caso de falha, omitir a entrega.
