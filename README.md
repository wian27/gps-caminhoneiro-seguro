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


## Tarifas de pedágio — integração nacional (cobertura parcial)

O módulo [tarifas-pedagios.js](js/tarifas-pedagios.js) combina os catálogos de
localização com [tarifas-pedagios-br.json](dados/tarifas-pedagios-br.json).
A revisão de 27/12/2026 adiciona 97 praças (60 em SP, 20 em MG, 7 em RO,
5 em RJ, 2 em GO, 2 em MT e 1 no PA), a partir de oito atos oficiais da ANTT
e da ARTESP. Das 97, 82 possuem preço para nove eixos. Somando as tarifas
anteriores, 140 dos 435 pontos tarifários do catálogo têm pelo menos uma
categoria cadastrada; 108 têm nove eixos. São contagens do cadastro local,
não um inventário completo do Brasil.

- Identidade exata: concessionária, nome da praça, rodovia, UF, município,
  sentido e km. Divergências na fonte exigem revisão; não vincular por proximidade.
- Valores em centavos de real, por categoria (2–9 eixos, rodagem dupla quando
  aplicável). Sem descontos, TAG ou eixos suspensos. Categoria ausente significa
  pendência, nunca tarifa zero. Nove eixos só quando publicados ou com regra
  oficial de cálculo comprovada.
- Cada revisão mantém fonte, ato, publicação, vigência e consulta. A revisão
  vigente substitui a tabela inteira, sem preencher categorias ausentes com
  preços antigos. Tarifas revogadas e novos atos exigem atualização documental.
- O serviço não é uma API comercial em tempo real. O resumo usa proximidade
  à geometria da rota; pode não distinguir todas as pistas, sentidos e praças
  manuais duplicadas. Não garante que todos os pontos de cobrança foram encontrados.
- O cache da web inclui o manifesto. A sincronização do catálogo federal
  bloqueia substituições ambíguas que poderiam eliminar metadados revisados.
  O APK nativo precisa de integração e validação próprias.

Verificação local: `node scripts/verificar-tarifas-pedagios.cjs 2026-12-27`
(detecção de vínculos, cobertura das 27 UFs e de cada categoria de eixos).
Teste: `node --test tests/tarifas-pedagios-br.test.cjs`. Estados sem pontos
no relatório não foram confirmados como livres de pedágio. Próximos lotes:
concessões restantes da ANTT e cadastros/tabelas oficiais estaduais, inclusive
pórticos de cobrança eletrônica com tarifa e sentido próprios.


## Bases policiais rodoviárias — expansão nacional

Revisão de 27/12/2026: o cadastro estático anterior cobria SP, MG, MT, PR, SC
e RS. [Bases PRF adicionais](dados/bases-policiais-br.json) acrescentam 22
unidades fixas (MS 15, GO 3, BA 3, DF 1). As coordenadas são documentais
(ANTT e EPE/SEGOV/SEILOG/AGEMS-MS), confrontadas com a relação pública
de endereços da PRF. Não representam a presença de agentes, horário
de funcionamento ou garantia de atendimento. Documentos que preveem obras
exigem nova verificação se o endereço mudar. Não foram incluídas novas
implantações ainda não comprovadas nem pontos de fiscalização móvel.

Para PM rodoviária, [Quixadá/CE](dados/bases-pmrv-ce-osm.json) e
[Barra do Jucu/ES](dados/bases-pmrv-es.json) têm endereço institucional
e localização cartográfica de fonte secundária, explicitamente classificados
como `mapped`, não como coordenadas oficiais. © OpenStreetMap contributors
([ODbL](https://www.openstreetmap.org/copyright)) para a camada CE.
Esses registros não entram no resumo de bases verificadas na rota.

A [fila de revisão](dados/revisao/bases-policiais-2026-12-27.json) contém
14 referências ainda não liberadas: divergências de localização,
planos de obras, fechamento possível ou coordenadas pendentes. Não é
carregada pelo app. A fonte nacional [ANTT – postos PRF](https://dados.antt.gov.br/dataset/prf)
foi identificada, mas seu arquivo não pôde ser baixado nesta revisão.
O catálogo permanece parcial; ausência de registros em uma UF não significa
ausência de atendimento policial. O carregador agora aceita as 27 UFs e
preserva a distinção dos status `official` e `mapped`.

Para verificar a cobertura estática execute `node scripts/verificar-bases-policiais.cjs`.
O APK nativo, dados do Firestore e funcionamento real das unidades ainda precisam
de verificação independente; a atualização web não altera o cadastro remoto.

### Lote 2 — Norte, Nordeste e Rio de Janeiro

[Catálogo complementar](dados/bases-policiais-br-lote2.json): 35 novos
registros em 12 UFs anteriormente sem pontos estáticos: AC (1), AL (5),
AM (2), MA (7), PA (3), PI (3), RJ (1), RN (2), RO (1), RR (1), SE (5) e TO (4).
São 33 referências da PRF de fonte documental oficial e 2 da PM Rodoviária
de referência cartográfica secundária (`mapped`): Marituba/PA e Tribobó/RJ.
Total estático bruto: 221 registros em 24 UFs; ainda faltam AP, PB e PE
no catálogo de pontos (há referências a revisar nessas UFs).
Os dados não presumem a existência de atendimento no momento da viagem.

Para coordenadas documentais do pátio público vinculado à unidade,
`coordinate_basis: "unit_yard"` indica a referência da área, **não** a
entrada do posto ou um serviço de pátio disponível. As demais coordenadas
documentais têm `official_facility`. O km do endereço institucional é
preferido quando divergente do pátio histórico; divergências aparecem
na descrição. Registros com conflito sem resolução permanecem na fila,
assim como pátios terceirizados, unidades de apoio e novas instalações
não confirmadas. Não se deduzem coordenadas de endereços ou centroides.
A classificação oficial é documental, não inspeção física.
O posto conhecido como Caicó é cadastrado no município indicado pelo
endereço oficial (São Fernando/RN). Para Marituba/PA e a corroboração de
Gurupi/TO: © OpenStreetMap contributors
([ODbL](https://www.openstreetmap.org/copyright)); as fontes secundárias
constam dos registros. A referência PMRJ não confirma operação atual.

A fila documental agora contém 37 itens (14 anteriores, 23 novos) e
continua fora do aplicativo. O cache web v108 inclui o lote novo;
a sincronização nativa e os registros Firestore não foram alterados.

### Cobertura inicial nacional e expansão PM Rodoviária — lote 3 (27/12/2026)

[Catálogo lote 3](dados/bases-policiais-br-lote3.json): 20 novos registros,
14 unidades públicas fixas da PRF nos estados anteriormente ausentes
(AP: 1, PB: 6, PE: 7) e 6 postos da Polícia Militar Rodoviária de Santa
Catarina (Gaspar, Lebon Régis, Aurora, Bom Jesus, São Lourenço do Oeste e
Chapecó). Total bruto: 241 registros estáticos em todas as 27 UFs, antes
da deduplicação dinâmica e sem contabilizar Firestore. Cobertura inicial
por UF **não significa** cadastro de todos os postos.

- PRF: coordenadas documentais de 2020 com endereços verificados no
  diretório institucional atualizado em 2026. O ano da referência
  (`coordinate_reference_year`) e diferenças de km constam dos registros.
  Macapá tem corroboração pelo edital de 2022; para Ouricuri, há nota
  de reforma e ampliação da unidade no mesmo endereço. Não constituem
  vistoria física nem confirmação de acesso ou atendimento.
- PMRV/SC: pontos cartográficos secundários (`mapped`) confrontados
  com o diretório oficial da PM catarinense. Fonte cartográfica:
  © OpenStreetMap contributors ([ODbL](https://www.openstreetmap.org/copyright)),
  via Mapcarta. Os documentos oficiais confirmam o endereço, não
  necessariamente a coordenada. Divergências de km são descritas.
- Fila documental: 48 pendências sem coordenadas e 4 itens resolvidos
  documentalmente e vinculados ao lote 3. Divergências substanciais de
  endereço, mudança de prédio e posições não verificáveis continuam fora
  do aplicativo. Não há dados sobre agentes, fiscalização móvel ou operações.
- Cache web v109, carregador e testes incluem o lote. Não altera Firestore,
  aplicativo Android nativo ou regras de navegação.

Próxima frente: completar os postos estaduais restantes (prioridade
a MS, GO, ES, AL e PE, além de SC), sempre com endereço público e
coordenada de fonte identificável.

### Ampliação PM Rodoviária — lote 4 (27/12/2026)

[Catálogo lote 4](dados/bases-pmrv-br-lote4.json): 7 unidades fixas
em seis UFs (AL: 1, ES: 1, GO: 1, MT: 1, PE: 2, SC: 1).
Total bruto: 248 registros estáticos em 27 UFs, sem Firestore e antes
da deduplicação em tempo de execução. Cada registro tem município, UF,
rodovia, km quando documentado, coordenada secundária, fonte e data de
revisão. Os sete registros têm qualidade `mapped`, não `official`;
não se supõe atendimento, posição de portão ou presença de agentes.
Nos registros com referência do OpenStreetMap, mantida a atribuição ODbL;
divergências de denominação ou município são registradas explicitamente.

Fila documental: 46 pendências sem coordenadas; 7 itens
resolvidos documentalmente (3 no lote 4). Confirmadas as inaugurações em
Maracaju/MS (2024) e Ipezal, Angélica/MS (2025), porém ainda sem posição
inequívoca. Paranaíba/MS permanece em revisão. Próxima prioridade:
validar essas unidades de MS e ampliar os demais estados com baixa
cobertura, sem publicar candidatos não reconciliados.

Cache web v110. O carregamento e a deduplicação do lote foram cobertos
por teste automatizado. Não altera Firestore, Android nativo nem tarifas.

### Mato Grosso do Sul e ampliação estadual — lote 5 (27/12/2026)

[Catálogo lote 5](dados/bases-pmrv-br-lote5.json): 6 referências fixas
(MS: 3, BA: 1, TO: 1 e SC: 1). Total bruto: 254 registros estáticos
em 27 UFs, sem Firestore e antes da deduplicação. As coordenadas do
lote são secundárias, com status `mapped`; não comprovam presença de
agentes, acesso ou atendimento. Divergência de limite municipal em
Chapadão do Sul e a origem jornalística do km 180 de Bonito são
explicitadas. A referência histórica da BA-052 não autoriza pressupor
atendimento atual. Mantida atribuição OpenStreetMap/ODbL quando usada.

Fila documental: 44 pendências sem coordenadas e 11
itens resolvidos documentalmente (4 no lote 5). Ipezal e Paranaíba
continuam aguardando posição inequívoca; Vista Alegre fica fora do
mapa até confirmar a situação após a transferência de sede, e Amambai
aguarda endereço e localização. Nenhum dado de operação móvel é incluído.

O relatório de cobertura agora inclui contagens por órgão, reconhecendo
também a sigla BPRv e a nomenclatura Polícia Rodoviária Militar; nomes
genéricos continuam sem classificação automática. Assim fica possível
priorizar as UFs sem referência PMRV, sem confundir cobertura conjunta
PRF/PMRV com cobertura especificamente estadual.

Cache web v111; mantém catálogos modulares, fila separada e testes.
Não altera Firestore, Android nativo, tarifas nem regras de rota.
