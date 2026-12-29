## Purpose
Aumentar as edições disponíveis por idioma sem expor links privados nem aceitar pacotes que falhem na triagem.

## ADDED Requirements

### Requirement: Mais opções compatíveis
O Ideal SHALL consultar índices de metadados diretamente, deduplicar as respostas e preservar os filtros de arquivo, idioma e qualidade.

#### Scenario: Candidatos além do primeiro lote
- **WHEN** a opção compatível está entre a 25ª e a 96ª posição após deduplicação
- **THEN** a consulta verifica lotes adicionais com a lista de arquivos, inclusive quando os dois addons pedem o mesmo título ao mesmo tempo
- **AND** uma interrupção da conta invalida a lista parcial e cancela os próximos lotes

#### Scenario: Identidade e arquivo
- **WHEN** a busca nacional ou internacional localiza um nome parecido, episódio diferente ou pacote contaminado
- **THEN** omitir o resultado e impedir análise e reprodução desse arquivo

### Requirement: Análise automática limitada
O Ideal SHALL identificar faixas usando apenas metadados autorizados, sem expor credenciais nem inferir português pelo país da fonte.

#### Scenario: Áudio duplo em cache
- **WHEN** um arquivo da ficha passa pelas verificações e a leitura está autorizada
- **THEN** ler até 256 KiB iniciais e outros 256 KiB se necessário, reaproveitar o resultado entre os addons e exigir correspondência do arquivo
- **AND** conservar dublagem e legenda separadas e revalidar a mídia ao tocar

#### Scenario: Prevenção de uso indevido
- **WHEN** a conta está suspensa ou a consulta é uma antecipação do catálogo
- **THEN** não registrar novos itens e não pedir links de vídeo em segundo plano

#### Scenario: Metadados de MP4 maiores que a janela de leitura
- **WHEN** moov excede os 256 KiB iniciais
- **THEN** o leitor SHALL validar ftyp, mdat, limites das caixas, vídeo, duração, dimensões e codec usando até mais 256 KiB
- **AND** sem prova suficiente a edição permanece indisponível
