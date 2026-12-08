# gps-caminhoneiro-seguro
## Catálogo de municípios

[dados/municipios.json](dados/municipios.json) é uma cópia da
[API de Localidades do IBGE](https://servicodados.ibge.gov.br/api/docs/localidades).
O autocomplete usa esse arquivo para sugerir municípios. A futura API pode
importar o mesmo JSON usando `codigo_ibge` como chave e atualizar `nome` e `uf`
quando o código já existir.

Para atualizar a cópia, execute `node scripts/sincronizar-municipios.mjs` com
Node.js 22 ou superior e versione o JSON gerado. O script só substitui a cópia
anterior depois de validar a resposta do IBGE.

## Catálogo de pedágios

O arquivo [dados/pedagios-antt.json](dados/pedagios-antt.json) contém os
registros ativos da base [Praça de Pedágio da ANTT](https://dados.antt.gov.br/dataset/praca-de-pedagio),
publicada sob licença Creative Commons Atribuição. Os dados foram filtrados e
normalizados para uso na busca, na rota e na futura API. Coordenadas e sentido
vêm da ANTT. O GPS indica pontos próximos ao traçado e estima o preço com as
tarifas cadastradas no aplicativo para a quantidade de eixos.

Para atualizar, execute `node scripts/sincronizar-pedagios.mjs` com Node.js 22
ou superior. Se necessário, passe o caminho do JSON oficial como argumento.

## Catálogo de radares fixos

O arquivo [dados/radares-prf.json](dados/radares-prf.json) reúne os equipamentos ativos com coordenadas válidas do [mapa oficial de radares fixos da PRF](https://www.gov.br/prf/pt-br/assuntos/fiscalizacao-de-velocidade/radares-fixos). O catálogo é uma entrada para testes de importação da futura API. O campo `limite_pesado_kmh` é nulo quando a fonte não informa um limite para veículos pesados.

Para atualizar o arquivo manualmente, execute `node scripts/sincronizar-radares.mjs` com Node.js 22 ou superior.
