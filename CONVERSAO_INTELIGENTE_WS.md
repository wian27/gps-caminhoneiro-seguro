# Conversão Inteligente WS — proposta Premium (em desenvolvimento)

## Decisão de produto
- Nome aprovado: Conversão Inteligente WS.
- Candidata a assinatura recorrente para motorista; preço, data de lançamento e provedor de cobrança **não definidos**.
- Não ativar cobrança ou bloquear alertas existentes. Mapa, navegação e alertas essenciais, inclusive avisos de incompatibilidade conhecida, permanecem gratuitos.
- Premium: análises geométricas detalhadas, simulação da faixa varrida pelo conjunto articulado, comparação de alternativas, planejamento por configurações de frota e relatórios.
- Benefícios pagos somente após testes, cobertura demonstrada e autorização de lançamento. Validar permissões no backend; não confiar na preferência local.

## Fases técnicas
1. Cartão de alerta temporário, sem cobrir a próxima manobra, a velocidade ou a previsão de chegada. Mostrar a origem, o horário aproximado do relato quando disponível, e texto que diferencie cálculo aproximado de confirmação oficial.
2. Perfil avançado opcional: comprimento de cada elemento do conjunto; distância entre eixos; balanços dianteiro/traseiro; posição de acoplamentos; limites de esterçamento e articulação fornecidos pelo fabricante; largura e tipo de implemento. Campos ausentes = desconhecido; não estimar como se fossem confirmados.
3. Identificar conversões candidatas à revisão a partir de geometria de rota e restrições de circulação (OSM e fontes oficiais). Ângulo de mudança de direção não é raio real da curva e não prova compatibilidade.
4. Obter geometria detalhada, restrições de giro, sentidos de circulação, largura utilizável, guias, ilhas e obstáculos; registrar fonte, data, precisão e validade. Modelar a faixa varrida por veículos rígidos e articulados com margem conservadora.
5. Comparar trajetos com restrições legais e físicas. Se não houver alternativa suficientemente validada, informar que não há rota confirmada; não sugerir manobra baseada apenas em inferência. Roteamento offline apenas sobre dados instalados e validados.
6. Validar com engenheiros, dados de referência e testes presenciais controlados com conjuntos distintos, sem orientar testes perigosos no trânsito.

## Estados de confiança
- **Incompatível:** evidência confiável de restrição legal ou geometria insuficiente.
- **Não validada / atenção:** informação ausente, imprecisa ou desatualizada; não é indicação de passagem segura.
- **Compatível nos dados disponíveis:** somente após verificação do conjunto, geometria e restrições; continua sujeito à sinalização e condições reais.
- Nenhuma classificação de compatibilidade será emitida pelo simples cálculo do ângulo.

## Critérios de aceite
- Não interromper navegação, voz ou alertas gratuitos se a conta não for Premium.
- Não marcar manobra como segura quando dados obrigatórios estiverem ausentes.
- Testar mudanças de sentido, acessos proibidos, cruzamentos largos/estreitos, veículos rígidos, carretas, bitrens e rodotrens; dados offline vencidos e ausência de conexão.
- Aplicar os mesmos estados de confiança na versão web e Android nativa. UI e motor de navegação do APK nativo são distintos do web.
- Antes de disponibilizar a assinatura, revisar termos, preço, cancelamento, regras aplicáveis da loja e infraestrutura de cobrança. Nenhum pagamento nesta fase.

## Referências técnicas
- FHWA, estudo de dimensões/peso e análise de faixa varrida: https://www.fhwa.dot.gov/reports/tswstudy/vol3-chapter7.pdf
- OpenStreetMap, restrições de conversão: https://wiki.openstreetmap.org/wiki/Relation:restriction
- OpenStreetMap, largura máxima legal: https://wiki.openstreetmap.org/wiki/Key:maxwidth
