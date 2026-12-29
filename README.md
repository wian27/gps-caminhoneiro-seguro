# gps-caminhoneiro-seguro

[Guia de manutenção da interface](MANUTENCAO.md) • arquivos, exemplos e testes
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

## Catálogos de São Paulo

- [Bases PRF](dados/bases-policiais-sp.json) usam os registros ativos com identificação explícita da [ANTT](https://dados.antt.gov.br/dataset/prf). O cadastro não confirma funcionamento em campo.
- [Unidades da Polícia Rodoviária Estadual](dados/bases-pmrv-sp-atlas.json) são localizações mapeadas a partir do [Correctional Atlas](https://correctionalatlas.com/brazil/sao-paulo/), que indica OpenStreetMap e Overture Maps como fontes. © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright). Cada ponto conserva o link de origem. Funcionamento e acesso não foram verificados em campo.
- [Radares DER-SP](dados/radares-der-sp.json) incluem controladores e redutores de velocidade com coordenadas válidas do [cadastro DER-SP](https://dadosabertos.sp.gov.br/dataset/radar), CC BY 4.0. O cadastro não informa o limite de velocidade.
- [Pedágios estaduais](dados/pedagios-sp.json) vêm da consolidação [Sem Parar](https://github.com/Sem-Parar/SEM-PARAR-PEDAGIOS), CC BY 4.0, baseada no cadastro da ARTESP. Tarifas devem ser consultadas nas tabelas oficiais.
- [Postos ANP](dados/postos-anp-sp.json) são filtrados por endereço rodoviário, diesel e coordenadas disponíveis. Endereços explicitamente urbanos são excluídos. A ANP não confirma espaço de manobra ou facilidade de acesso para carretas; confira a entrada antes de sair da rota.

O script `scripts/atualizar-catalogos-sp.py` consulta a ANP e tenta atualizar o catálogo complementar do OpenStreetMap. Em caso de falha, preserva o catálogo anterior.


### Locais de parada e descanso em São Paulo

O catálogo [locais-descanso-sp.json](dados/locais-descanso-sp.json) reúne 15 pontos da [relação do Ministério dos Transportes](https://www.gov.br/transportes/pt-br/assuntos/rodovias/locais-adequados-a-espera-repouso-e-descanso-dos-motoristas-profissionais), consultada em 15/12/2026. São 2 PPA e 1 PPD certificados e 12 LRD identificados pela PRF, sem certificação SNTR. O registro Brasil Petro, com município Campo Grande e UF SP na planilha, foi excluído por inconsistência. As coordenadas e vagas são as informadas na fonte; confirme o acesso para carretas e a disponibilidade no local.

### Restrições de caminhões na capital paulista

[Catálogo](dados/restricoes-caminhoes-sp.json) com o perímetro da ZMRC do [GeoSampa](https://wfs.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wfs) e eixos viários de 14 vias selecionadas, conforme a [Portaria 137/2018](https://legislacao.prefeitura.sp.gov.br/portaria-secretaria-municipal-de-mobilidade-e-transportes-smt-137-de-3-de-agosto-de-2018/consolidado) e os [mapas da CET](https://ssl.cetsp.com.br/consultas/caminhoes/mapa.aspx). Os recortes de trechos são aproximados a partir dos cruzamentos no GeoSampa. A verificação de rota usa horário estimado de passagem em `America/Sao_Paulo`, com feriados nacionais, estaduais e municipais usuais. Confira sinalização, autorizações e alterações temporárias. A cobertura inclui a capital e é parcial. As regras específicas da Marginal Tietê, rodízio por placa e outros municípios ainda não estão automatizadas.

Execute `node --test tests/restricoes-sp.test.cjs` para verificar os horários, a geometria e a detecção na rota.

## Monitoramento de pontos rodoviários — revisão documental

[Revisão de 22/12/2026](dados/revisao/monitoramento-pontos-2026-12-22.json):
25 locais em revisão (19 de fiscalização de velocidade, 5 de pesagem HS-WIM
e 1 área de escape). Há 15 locais com início de operação/autuações informado
pelas fontes e 10 em planejamento, autorizados ou em obras. As datas, fontes,
status e pendências estão no arquivo. Município/UF, sentido, coordenadas e
vigência não confirmados permanecem nulos ou explicitamente pendentes.

**Atenção:** essa fila não alimenta o mapa nem os alertas. Todos os registros
estão bloqueados para navegação até a confirmação das coordenadas, sentidos,
status operacional quando aplicável e a comparação com os registros existentes
(incluindo Firestore). Não converter uma autorização de obra em ponto operacional,
e não criar duplicatas ao revisar um equipamento substituído ou remanejado.

## Ampliação nacional de catálogos — 29/12/2026

- O catálogo complementar `dados/postos-anp-br-adicionais.json` utiliza a [API oficial da ANP](https://revendedoresapi.anp.gov.br/v1/combustivel), com coordenadas cruzadas com as malhas estaduais do IBGE. Filtra endereço explicitamente rodoviário, diesel, registros com indícios de fechamento e possíveis duplicidades. Preserva os IDs anteriores, inclusive correções Master. A consulta de SP retornou limite de requisições; seus pontos anteriores foram mantidos. A autorização ANP não confirma acesso ou manobra de carreta.
- A atualização aditiva de `dados/radares-prf.json` inclui apenas novos identificadores ativos publicados pela PRF com posição válida, sem conflito próximo no mesmo sentido. Divergências, equipamentos ausentes da consulta recente e potenciais substituições permanecem em `dados/revisao/radares-prf-divergencias-2026-12-29.json` para revisão antes de alterar alertas existentes.
- Foram incluídos nove pórticos Free Flow da Ecovias das Gerais, na BR-116/251/MG, com coordenadas oficiais e cobrança a partir de 14/12/2026 (Deliberação ANTT 336/2026). As tarifas por número de eixos são informativas e não são usadas automaticamente até a validação do sentido. O download nacional da ANTT retornou HTTP 503; mantido o catálogo anterior.
- O relatório `dados/revisao/importacao-nacional-2026-12-29.json` contabiliza a coleta, inclusões e filtros. Os catálogos estáticos são distribuídos na Web/PWA, evitando milhares de leituras repetidas no Firestore. O APK nativo instalado usa catálogos empacotados e necessita atualização própria para receber os dados.
