# Pacote experimental de navegação offline, schema 2

Somente para simulação e validação técnica, não para dirigir. Não inclui dados rodoviários reais.
Cada pacote contém source (origem documental), schema=2, nodes (id, lat, lon), edges (id, from, to, meters, maxHeightM, maxWidthM, maxWeightT, truckVerified, paved, maxAxles, unrestrictedHours, maxLengthM, maxAxleLoadT, vehicleType, hazmatAllowed).
Para calcular ou recalcular, informe o comprimento do conjunto, o peso no eixo mais carregado e a condição de carga perigosa. O trecho precisa indicar limites suficientes de comprimento em metros e carga por eixo em toneladas. Use `vehicleType` igual a `rigid`, `articulated` ou `all`. Para carga perigosa também se exige `hazmatAllowed` igual a `true`. Os pacotes antigos sem esses limites não autorizam rotas. O esquema 1 não oferece orientação ou cálculo.

Cada trecho é dirigido e reto, de 2 a 1000 m, com comprimento coerente com coordenadas (tolerância 5%). Curvas devem ser subdivididas. Só trechos com acesso comprovado, limites explícitos e sem restrições horárias podem entrar no cálculo. Importação não certifica autenticidade: não distribuir pacotes não revisados.
Acompanhamento usa GNSS recente, rumo e velocidade; ambiguidades suspendem instruções. Recálculo após três posições distintas na mesma via fora da rota. Voz de teste em 5 km, 2 km, 1 km, 500 m e 200 m, conforme disponibilidade de geometria. Tela deve ficar aberta. Não substitui sinalização. Faltam mapas regionais, download, instruções de rotatórias/saídas, validação de campo e integração com serviço em segundo plano.

O mapa nativo desenha segmentos importados mesmo sem internet, como camada experimental separada; não exibe a rota ativa nem um mapa completo.

## Pacotes por UF e fontes
- Selecionar UF antes da importação; um pacote local de até 5 MB por UF, substituição atômica. Metadados schema 2: uf, source, license, reviewedAt (YYYY-MM-DD). Sem pacote, o app não calcula. LEGACY permite consultar pacotes anteriores. Não cruza grafos de estados nem valida autenticidade da fonte.
- Referências visuais não roteáveis de terra em MT, PR, RS e SC, provenientes dos catálogos já revisados em main. Não inferir pavimento atual, conectividade nem restrições de acesso. 
- Candidatos para construção futura de malha: https://download.geofabrik.de/south-america/brazil/ (OSM/ODbL, extratos por macrorregião) e https://www.gov.br/dnit/pt-br/assuntos/atlas-e-mapas/pnv-e-snv/capa-snv (SNV federal; verificar licença e versão de cada arquivo). Processar fora do celular, preservar topologia e sentido, revisar restrições por trecho e interseção; não transformar ausência de dados em permissão de tráfego.
- Próximas etapas: extrair grafo regional em formato escalável, validar limites e manobras, conectar fronteiras, assinar manifesto e publicar pacotes revisados. Não baixar tiles públicos em massa. Nenhum pacote nacional pronto nesta etapa.

## Piloto OSM — Paranaíba/MS
O workflow offline-road-pilot extrai um recorte limitado da malha real do Centro-Oeste (Geofabrik), publica somente artefato JSON de referência e não gera APK. Atribuição ODbL, hash do PBF e data de geração incluídos. O pacote é referenceOnly, todos os trechos têm truckVerified=false e limites zero; nenhum pode ser roteado. Direção de desenho não representa sentido legal. Sem revisão das restrições, sem cruzamento entre estados e sem cobertura completa. Selecionar MS, importar o JSON e abrir mapa offline. A malha é apenas referência visual, não rota. O limite de 5 MB e 20 mil trechos requer futura divisão em tiles ou banco regional.
