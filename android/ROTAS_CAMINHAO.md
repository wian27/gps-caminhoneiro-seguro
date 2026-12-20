# Navegação de caminhão no Android 1.9.8

Piloto em Kotlin e MapLibre para teste controlado. A passagem de caminhão ou carreta depende da sinalização, das autorizações aplicáveis e das condições reais da via. Uma rota calculada não comprova que o veículo pode circular. Não use o piloto para dirigir.

## Teste com veículo parado ou posição simulada

1. Em **Menu → Configuração do caminhão**, escolha caminhão rígido, carreta, bitrem ou rodotrem. Confira altura total carregada, margem, largura, comprimento total, PBTC, número de eixos, carga perigosa, velocidade e preferência de pavimento. Use os valores reais do conjunto. O app aplica pelo menos 10 cm à altura. O limite do piloto é 100 t de PBTC, 15 eixos, comprimento de 40 m e velocidade entre 10 e 140 km/h. Não reduza os valores para contornar uma recusa.
2. Em **Pesquisar destino** ou **Salvos**, escolha a cidade e toque em **Traçar rota**. Digite e selecione a cidade de origem ou toque em **Meu local** e aguarde precisão de até 20 m. Se necessário, use **Adicionar paradas** e **Editar ordem da viagem**. Destino e paradas são pontos centrais municipais aproximados. Os locais acessíveis podem ficar até 300 m do ponto solicitado.
3. Toque em **Traçar rotas**. Se faltarem dados, escolha **Configurar caminhão**, salve e volte ao cálculo. Confira os pontos e o servidor antes de autorizar o envio. No mapa, abra a prévia e revise **Resumo, pedágios e restrições** e **Manobras por trecho**. Quando houver alternativas, toque no cartão **Rota 1**, **Rota 2** ou em outra opção para comparar tempo, distância e rodovias. O destaque verde indica a seleção. A etiqueta **Mais curta** identifica a primeira opção, mesmo depois de escolher outra. A rota escolhida aparece em azul e as outras em cinza. Para trocar, toque em **Ver opções**.
4. Na prévia, escolha **Cancelar** para remover o traçado ou **Iniciar viagem** para testar a navegação. Permita o monitoramento. O mapa abre imediatamente. Para receber manobras, use uma rota calculada há até dez minutos e um GPS preciso a até 60 m do início do traçado. A confirmação autoriza recálculos automáticos, inclusive em segundo plano. Se os dados estiverem indisponíveis, confira o Firebase e use **Menu → Atualizar catálogos**. No teste, valide a voz em **Alertas e sons** e a permissão de notificações.
5. Simule uma parada, o retorno ao percurso, um desvio e a perda de sinal. Confira a notificação com tela apagada. Para finalizar, toque na orientação e em **Encerrar navegação**. A notificação também permite parar o monitoramento inteiro. Uma viagem encerrada ou interrompida pelo fechamento do processo exige novo início.

## Janela flutuante e idioma

Durante uma viagem iniciada, pressione **Início** (botão central) ou faça o gesto de ir à tela inicial. Outra opção é tocar na faixa de orientação e escolher **Abrir janela flutuante**. Em aparelhos compatíveis com Android 8 ou superior, a janela pequena acompanha a posição e exibe a distância e o tempo estimado até o destino no rodapé. No topo aparecem a seta, a distância até a próxima manobra e uma instrução curta. Se a orientação estiver suspensa, a instrução desaparece. A faixa amarela **Restrições incompletas** só aparece enquanto houver dados pendentes. Toque nela e escolha expandir para voltar à tela completa. No mapa livre e na prévia, Início apenas minimiza o app.

Antes de localizar o caminhão na rota, o rodapé indica **Total da rota**. Se o GPS deixar de confirmar a posição, **Última estimativa** identifica os valores anteriores. Um triângulo amarelo indica que as manobras estão suspensas. Expanda a janela para conferir o motivo. A distância e o tempo continuam sendo atualizados enquanto o GPS confirmar o avanço no traçado.

Se a janela não aparecer, procure **Picture-in-picture** ou **Imagem em imagem** nas configurações do Android e permita o recurso para **GPS Seguro Nativo (Teste)**. Os nomes variam conforme o fabricante. Para encerrar a viagem, use **Encerrar navegação** no app. Fechar a janela pode manter o serviço de localização ativo.

A escolha de rotas e as manobras usam o idioma do aparelho no momento do cálculo. O piloto reconhece português, inglês e espanhol e usa português nos demais casos. O recálculo mantém o idioma da viagem. A voz depende dos idiomas instalados no aparelho. Outras telas e avisos locais de segurança continuam em português.

## Tela de orientação

Ao iniciar, o piloto troca para o mapa escuro. O cabeçalho mostra a manobra e a distância. A seta segue o tipo de manobra do Valhalla. Sem direção conhecida, a posição aparece como um ponto laranja. O mapa volta ao estilo de planejamento ao encerrar.

O indicador de velocidade usa o GPS. A placa com a legenda Radar mostra o limite cadastrado para o radar detectado à frente. O limite pessoal do perfil pode reduzir a referência dos alertas. A placa some quando os dados são insuficientes. O painel e o resumo da rota ocultam o tipo, as medidas, o peso e o número de eixos do veículo. Para conferir esses dados antes da viagem, abra **Menu → Configuração do caminhão**. O perfil continua orientando o cálculo, o recálculo, os alertas e as estimativas de pedágio.

O rodapé estima tempo, distância restante e hora de chegada no fuso do aparelho. Toque no centro para consultar opções ou no X para encerrar. O botão de som silencia as manobras desta viagem e preserva os alertas rodoviários. O microfone abre o [assistente de pontos](ASSISTENTE_E_PONTOS.md).

## Peso total

Informe o peso total do conjunto com a carga, em toneladas. O número de eixos continua sendo usado para tarifas e restrições. O app ignora o antigo peso individual por eixo, apaga esse valor ao salvar o perfil e omite `axle_load` nas consultas. O motor pode usar um valor padrão. O PBTC não permite determinar a distribuição real da carga. Se o catálogo local indicar um limite por eixo que não puder ser confirmado, a navegação nesse trecho permanece bloqueada.

## Alternativas e postos

- O planejamento compara o cálculo padrão com uma consulta de menor distância (`shortest=true`), usando o mesmo perfil de caminhão e a mesma sequência de paradas. Entre dois pontos, cada pedido também solicita duas alternativas ao servidor. A prévia reúne todos os traçados válidos distintos recebidos, ordenados por quilometragem. A opção mais curta vem marcada e pode demorar mais. Se uma consulta falhar, a outra continua disponível quando válida. O servidor pode retornar um único caminho. No desvio, o recálculo mantém uma consulta com o rumo atual e escolhe o menor percurso que passar pelas verificações.
- Após autorização em **Postos**, o app envia a origem, as posições de até 50 postos em um raio de 100 km e os parâmetros do caminhão ao serviço `sources_to_targets` do mesmo servidor. A lista mostra só distâncias confirmadas pela malha viária até 100 km, inclusive. Postos sem distância podem ser consultados separadamente com `route`, com o mesmo limite de 100 km. **Só listar** usa apenas o raio geográfico sem consulta de rotas.
- O app descarta distâncias inválidas, ligações com restrição de acesso relaxada pelo servidor e pontos de chegada ou partida a mais de 300 m do local solicitado. A estimativa não garante acesso ao pátio ou passagem liberada para o veículo. Confirme as condições locais.

## Servidor e privacidade

- A variante debug usa por padrão o [Valhalla da FOSSGIS](https://valhalla1.openstreetmap.de/route) para testes pontuais. Respeite os [termos de uso](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/), a atribuição [© OpenStreetMap, ODbL](https://www.openstreetmap.org/copyright) e o [canal de correções](https://www.openstreetmap.org/fixthemap). Não distribua o app com esse servidor sem validar a autorização de uso. O limite local de uma solicitação por segundo não coordena aparelhos diferentes.
- Configure um serviço próprio compatível com Valhalla por `TRUCK_ROUTE_URL` ou pela propriedade Gradle `truckRouteUrl`. Informe uma URL HTTPS terminada em `/route`, sem credenciais, consulta ou fragmento. O endereço é incorporado ao aplicativo. A variante release desabilita o cálculo sem configuração e exclui o domínio da demonstração.
- O cálculo envia coordenadas ordenadas e parâmetros do veículo. No desvio, também envia o rumo e as paradas pendentes. Não envia nome do perfil, nomes dos municípios ou UID no pedido ao roteador. O tipo de carga fica salvo no aparelho por conta. Os campos compartilhados permanecem no Firebase da web. O traçado salvo localmente inclui coordenadas e serve somente para consulta visual. Arquivos de automóvel do piloto antigo são recusados.

## Critérios e limites

- O app pede `costing=truck` com dados físicos, carga, eixos, velocidade e preferência por vias de caminhão. Exige manobras no idioma solicitado com `travel_type=truck` em cada trecho, geometria contínua e resposta sem avisos. Não há alternativa de automóvel. O modo de caminhão depende das etiquetas disponíveis no mapa. Não simula raio de giro, arraste de carreta, licenças especiais ou todas as restrições brasileiras.
- Se a consulta de restrições atrasar ou falhar, a viagem começa com as manobras disponíveis e a faixa **Restrições incompletas**. O app verifica os dados disponíveis, mantém as restrições conhecidas, tenta atualizar os catálogos em segundo plano e confere de novo a rota ao receber dados. A faixa some após a confirmação dos dados. A ausência de alerta não garante a passagem.
- O início e o recálculo conferem o catálogo e o horário municipal estimado em São Paulo. O app bloqueia conflitos de dimensões e limites cadastrados, proibições compatíveis com tipo, eixos e PBTC e pontos de terra quando a preferência está ativa. Horários de restrições rodoviárias compatíveis são tratados conservadoramente, pois a passagem pode atrasar. A verificação de proximidade usa 40 m em torno dos pontos cadastrados. Pode bloquear vias paralelas ou não detectar o meio de um trecho sem pontos. Os bloqueios locais filtram as opções recebidas. Não se comunicam automaticamente ao servidor de rotas.
- O serviço só anuncia manobras com movimento, direção e posição compatíveis. Os avisos de estrada têm prioridade. O recálculo exige três posições precisas consecutivas fora do percurso e conserva as paradas ainda não alcançadas. Respostas de recálculo com mais de 15 segundos são descartadas. Sem uma rota aceita, a orientação permanece suspensa fora do percurso. A previsão restante é proporcional à distância e não considera pausas.
- Antes de qualquer distribuição, valide em aparelho físico com o Firebase configurado, chamadas em segundo plano, troca de conta, permissões, geometrias conhecidas, acessos locais e dados atualizados. A [simulação offline](OFFLINE_GRAPH.md) exige malha revisada e é independente do cálculo online.


## Alertas em segundo plano

Inicie o monitoramento enquanto o app estiver aberto, com localização precisa e notificações permitidas. Confira a notificação persistente. Com a tela apagada ou o app minimizado, o serviço continua procurando radares fixos e lombadas cadastrados no sentido do deslocamento. Uma lombada mais próxima não impede o aviso do radar. O bip duplo respeita a distância configurada e começa a no máximo 500 m do radar. O intervalo entre pares diminui de 2,5 s para 1,6 s a 300 m e para 1 s a 150 m. Use **Alertas e sons → Testar bip** com o caminhão parado para ouvir os três ritmos. Voz e som dependem das preferências e dos volumes do aparelho. Confira também o modo silencioso e Não perturbe.

O serviço aguarda uma posição recente com precisão de até 50 m e direção de movimento. O Android pode interromper o processo por restrições de energia. **Parar monitoramento** ou **Forçar parada** interrompe os alertas. A janela flutuante depende da tela ligada e de uma viagem ativa. Se o Android reiniciar apenas o serviço, retome a viagem no app.
