## ADDED Requirements
### Requirement: Seleção por resolução
O Ideal SHALL limitar cada resolução separadamente por idioma, com três opções por padrão.
#### Scenario: Vídeos de várias qualidades
- **WHEN** existem quatro vídeos 4K e três 720p em um idioma
- **THEN** mostrar três de cada qualidade habilitada, com ícones e texto
#### Scenario: Seleção personalizada
- **WHEN** a pessoa desliga 4K e liga resolução desconhecida
- **THEN** excluir 4K identificado inclusive na busca alternativa e respeitar a quantidade escolhida para vídeos sem resolução
