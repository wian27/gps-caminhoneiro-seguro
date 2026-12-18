# Navegação de caminhão no Android 1.9.1

Piloto em Kotlin e MapLibre para teste controlado. A passagem de caminhão ou carreta depende da sinalização, das autorizações aplicáveis e das condições reais da via. Uma rota calculada não comprova que o veículo pode circular. Não use o piloto para dirigir.

## Teste com veículo parado ou posição simulada

1. Em **Menu → Configuração do caminhão**, escolha caminhão rígido, carreta, bitrem ou rodotrem. Confira altura total carregada, margem, largura, comprimento total, PBTC, número de eixos, carga do eixo mais pesado, carga perigosa, velocidade e preferência de pavimento. Use os valores reais do conjunto. O app aplica pelo menos 10 cm à altura. O limite do piloto é 100 t de PBTC, 40 t por eixo, 15 eixos, comprimento de 40 m e velocidade entre 10 e 140 km/h. Não reduza os valores para contornar uma recusa.
2. Em **Pesquisar destino** ou **Salvos**, escolha a cidade e toque em **Traçar rota**. Digite e selecione a cidade de origem ou toque em **Meu local** e aguarde precisão de até 20 m. Se necessário, use **Adicionar paradas** e **Editar ordem da viagem**. Destino e paradas são pontos centrais municipais aproximados. Os locais acessíveis podem ficar até 300 m do ponto solicitado.
3. Toque em **Traçar rotas**. Se faltarem dados, escolha **Configurar caminhão**, salve e volte ao cálculo. Confira os pontos e o servidor antes de autorizar o envio. No mapa, abra a prévia e revise **Resumo, pedágios e restrições** e **Manobras por trecho**. Quando houver alternativas, compare tempo, distância e rodovias. A rota escolhida aparece em azul e as outras em cinza. Para trocar, toque em **Ver opções**.
4. Na prévia, escolha **Cancelar** para remover o traçado ou **Iniciar viagem** para testar a navegação. Se necessário, permita o monitoramento e toque de novo quando o GPS estiver pronto. Inicie em até dez minutos e a até 60 m do início do traçado. A confirmação autoriza recálculos automáticos, inclusive em segundo plano. Se os dados estiverem indisponíveis, confira o Firebase e use **Menu → Atualizar catálogos**. No teste, valide a voz em **Alertas e sons** e a permissão de notificações.
5. Simule uma parada, o retorno ao percurso, um desvio e a perda de sinal. Confira a notificação com tela apagada. Para finalizar, toque na orientação e em **Encerrar navegação**. A notificação também permite parar o monitoramento inteiro. Uma viagem encerrada ou interrompida pelo fechamento do processo exige novo início.

## Tela de orientação

Ao iniciar, o piloto troca para o mapa escuro. O cabeçalho mostra a manobra e a distância. A seta segue o tipo de manobra do Valhalla. Sem direção conhecida, a posição aparece como um ponto laranja. O mapa volta ao estilo de planejamento ao encerrar.

O indicador de velocidade usa o GPS. A placa com a legenda Radar mostra o limite cadastrado para o radar detectado à frente. O limite pessoal do perfil pode reduzir a referência dos alertas. A placa some quando os dados são insuficientes. O painel e o resumo da rota ocultam o tipo, as medidas, o peso e o número de eixos do veículo. Para conferir esses dados antes da viagem, abra **Menu → Configuração do caminhão**. O perfil continua orientando o cálculo, o recálculo, os alertas e as estimativas de pedágio.

O rodapé estima tempo, distância restante e hora de chegada no fuso do aparelho. Toque no centro para consultar opções ou no X para encerrar. O botão de som silencia as manobras desta viagem e preserva os alertas rodoviários. O microfone abre o [assistente de pontos](ASSISTENTE_E_PONTOS.md).

## Pesagem por eixo

Em **Maior peso em um só eixo (t)**, use o maior valor individual indicado na balança, considerando todos os eixos do conjunto carregado. Se a maior leitura individual for 9.200 kg, o valor a digitar é 9,2. Esse exemplo não determina a carga real nem o limite legal do veículo. O PBTC e a soma de um grupo de eixos não permitem conhecer o maior peso individual. Se necessário, solicite a pesagem por eixo. O cadastro pode ser salvo como rascunho.

## Alternativas e postos

- Na prévia sem paradas, quando o cálculo padrão devolve um único traçado válido, uma segunda consulta prioriza distância com `shortest=true` no mesmo perfil de caminhão. A opção mais curta pode demorar mais. O app descarta traçados repetidos e mantém o primeiro se a segunda consulta falhar. No desvio ou com paradas, não há consulta extra.
- Após autorização em **Postos**, o app envia a origem, as posições de postos e os parâmetros de caminhão ao serviço `sources_to_targets` do mesmo servidor. A seleção geográfica de até 50 candidatos e o raio de 149 km para o lote limitam as consultas. A quilometragem exibida vem da rede viária. Destinos fora do lote ou sem estimativa válida podem ser consultados individualmente com `route`.
- O app descarta distâncias inválidas, ligações com restrição de acesso relaxada pelo servidor e pontos de chegada ou partida a mais de 300 m do local solicitado. A estimativa não garante acesso ao pátio ou passagem liberada para o veículo. Confirme as condições locais.

## Servidor e privacidade

- A variante debug usa por padrão o [Valhalla da FOSSGIS](https://valhalla1.openstreetmap.de/route) para testes pontuais. Respeite os [termos de uso](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/), a atribuição [© OpenStreetMap, ODbL](https://www.openstreetmap.org/copyright) e o [canal de correções](https://www.openstreetmap.org/fixthemap). Não distribua o app com esse servidor sem validar a autorização de uso. O limite local de uma solicitação por segundo não coordena aparelhos diferentes.
- Configure um serviço próprio compatível com Valhalla por `TRUCK_ROUTE_URL` ou pela propriedade Gradle `truckRouteUrl`. Informe uma URL HTTPS terminada em `/route`, sem credenciais, consulta ou fragmento. O endereço é incorporado ao aplicativo. A variante release desabilita o cálculo sem configuração e exclui o domínio da demonstração.
- O cálculo envia coordenadas ordenadas e parâmetros do veículo. No desvio, também envia o rumo e as paradas pendentes. Não envia nome do perfil, nomes dos municípios ou UID no pedido ao roteador. Os novos campos de carga por eixo e carga perigosa são locais por conta. Os campos compartilhados permanecem no Firebase da web. O traçado salvo localmente inclui coordenadas e serve somente para consulta visual. Arquivos de automóvel do piloto antigo são recusados.

## Critérios e limites

- O app pede `costing=truck` com dados físicos, carga, eixos, velocidade e preferência por vias de caminhão. Exige manobras em português com `travel_type=truck` em cada trecho, geometria contínua e resposta sem avisos. Não há alternativa de automóvel. O modo de caminhão depende das etiquetas disponíveis no mapa. Não simula raio de giro, arraste de carreta, licenças especiais ou todas as restrições brasileiras.
- A orientação exige consulta recente ao servidor dos quatro catálogos públicos do Firestore. Dados apenas em cache, falha, escrita pendente ou uma consulta que atinja o limite de 500 documentos impedem a confirmação para o piloto. O serviço tenta renovar os dados durante a viagem. Sem a configuração Firebase, fica disponível apenas a prévia online.
- O início e o recálculo conferem o catálogo e o horário municipal estimado em São Paulo. O app bloqueia conflitos de dimensões e limites cadastrados, proibições compatíveis com tipo, eixos e PBTC e pontos de terra quando a preferência está ativa. Horários de restrições rodoviárias compatíveis são tratados conservadoramente, pois a passagem pode atrasar. A verificação de proximidade usa 40 m em torno dos pontos cadastrados. Pode bloquear vias paralelas ou não detectar o meio de um trecho sem pontos. Os bloqueios locais filtram as opções recebidas. Não se comunicam automaticamente ao servidor de rotas.
- O serviço só anuncia manobras com movimento, direção e posição compatíveis. Os avisos de estrada têm prioridade. O recálculo exige três posições precisas consecutivas fora do percurso e conserva as paradas ainda não alcançadas. Respostas de recálculo com mais de 15 segundos são descartadas. Sem uma rota aceita, a orientação permanece suspensa fora do percurso. A previsão restante é proporcional à distância e não considera pausas.
- Antes de qualquer distribuição, valide em aparelho físico com o Firebase configurado, chamadas em segundo plano, troca de conta, permissões, geometrias conhecidas, acessos locais e dados atualizados. A [simulação offline](OFFLINE_GRAPH.md) exige malha revisada e é independente do cálculo online.
