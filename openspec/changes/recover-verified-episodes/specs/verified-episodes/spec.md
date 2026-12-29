## ADDED Requirements
### Requirement: Recuperação de episódios
O Ideal SHALL conferir a conta, o cache, o arquivo e as faixas antes de recuperar uma edição ausente dos índices.
#### Scenario: Edição válida
- **WHEN** a conta contém o episódio analisado e o arquivo continua válido no cache
- **THEN** oferecer nos grupos correspondentes sem novo cadastro
#### Scenario: Arquivo inválido
- **WHEN** a validação falha ou o pacote contém um atalho
- **THEN** omitir a edição
