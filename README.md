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
