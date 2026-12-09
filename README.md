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

O arquivo [dados/radares-prf.json](dados/radares-prf.json) reúne equipamentos
ativos com coordenadas válidas, a partir do [mapa oficial de radares fixos da PRF](https://www.gov.br/prf/pt-br/assuntos/fiscalizacao-de-velocidade/radares-fixos).
O limite publicado para veículos pesados é opcional. Para atualizar o catálogo,
execute `node scripts/sincronizar-radares.mjs` com Node.js 22 ou superior.

No administrativo, **Usar dados da PRF** aparece ao editar um radar com uma
correspondência única na base oficial. Revise os campos preenchidos antes de
salvar. O fluxo atual de aprovação continua valendo.

## Áreas de escape

[dados/areas-de-escape-antt.json](dados/areas-de-escape-antt.json) contém os
pontos implantados publicados no [catálogo da ANTT](https://dados.antt.gov.br/dataset/area-escape),
com rodovia, km, sentido e coordenadas. O mapa mostra os pontos e o resumo da
rota indica as áreas próximas ao traçado, com o sentido de acesso publicado.
