# Navegação de caminhão no Android 1.12.0

Piloto em Kotlin e MapLibre para teste controlado. A passagem de caminhão ou carreta depende da sinalização, das autorizações aplicáveis e das condições reais da via. Uma rota calculada não comprova que o veículo pode circular. Não use o piloto para dirigir.

## Cadastro direto no mapa

Com o veículo parado, toque em **Gravar voz** ao lado de **+ Ponto** para ditar o registro. Administradores e Master podem segurar o mapa na posição desejada e escolher o cadastro de posto de combustível ou portaria. Pelo botão **+ Ponto**, escolha a categoria e use a posição atual ou segure no mapa. Confira os dados antes de publicar. O cadastro verificado é público.

Em **Traçar rota**, selecione uma portaria cadastrada no município de destino. Para publicar uma nova como administrador ou Master, toque em **Cadastrar portaria • GPS ou mapa** e marque a entrada de caminhões. Confirme o ponto vermelho, o município, a UF e o nome da empresa. A tela de seleção usa mapa online. A digitação de coordenadas continua opcional.

## Curvas na prévia

O traçado selecionado mostra em laranja os trechos que merecem atenção. Toque em **Curvas** e escolha o aviso para aproximar o mapa. O aviso indica a distância desde a origem e até o destino. Um ângulo estimado não garante o espaço para a manobra.

## Empresa e portaria de carga

Em **Pesquisar destino**, escreva a cidade, a empresa ou o endereço. Toque em **Pesquisar**. Primeiro o GPS procura municípios e pontos carregados no aparelho. Se a busca terminar sem resultado e o Places UI Kit estiver configurado, o GPS envia o texto ao Google Maps e exibe até cinco resultados no próprio aplicativo. A consulta automática requer de 3 a 200 caracteres. Digitar, filtrar favoritos ou buscar uma parada não dispara cobrança. A consulta pelo botão de empresa no planejamento é manual. Na ausência de chave, esse botão abre o Google Maps externamente após confirmação.

Consulte a empresa para identificar o portão de caminhões. Volte ao GPS Seguro, escolha o município e cole a latitude e a longitude da entrada na tela de planejamento. Use graus decimais, com ponto decimal e vírgula entre os números. Confira os sinais e o município antes de autorizar o cálculo.

O campo opcional vale para o planejamento atual e pode ser apagado ao mudar a ordem ou o destino. Confira novamente antes de calcular. Sem portaria, o destino é o ponto de referência do município. Com portaria, só o ponto final muda. O Valhalla pode ajustar o destino à via próxima. Uma diferença maior que 50 m gera aviso. Os locais retornados pelo Google servem para consulta. O aplicativo não copia a lista para o cadastro nem envia os resultados ao roteador.

### Ativação no APK de teste

1. No [Google Cloud](https://console.cloud.google.com/apis/library/placewidgets.googleapis.com?project=gps-caminhoneiro-seguro), confira o faturamento e ative Places UI Kit API. Configure cotas e alertas de custo. A pesquisa pode gerar cobrança por consulta.
2. Em [Credenciais](https://console.cloud.google.com/apis/credentials?project=gps-caminhoneiro-seguro), crie uma chave exclusiva para Android. Restrinja à Places UI Kit API, ao pacote com.gpscaminhoneiroseguro.nativepreview e ao SHA-1 71:74:1A:6D:2B:98:32:40:03:63:5F:40:F3:9E:CE:7C:7F:A9:A8:66. A chave de cliente pode ser extraída do APK. As restrições são indispensáveis.
3. Salve como segredo NATIVE_PLACES_UI_KEY no GitHub Actions. Gere uma nova compilação assinada da branch nativa. Nunca publique a chave no código ou no chat.
4. Em teste parado, pesquise um município cadastrado e depois uma empresa ausente. Confira que somente a segunda busca usa a cota, mantém a identificação Google Maps e permite voltar ao GPS. Desconecte a internet e confirme que a pesquisa municipal segue disponível.

## Teste com veículo parado ou posição simulada

1. Entre em **Meu perfil** para salvar o veículo. Em **Menu → Configuração do caminhão**, escolha caminhão rígido, carreta, bitrem ou rodotrem. Confira altura total carregada, margem, largura, comprimento total, PBTC, número de eixos, carga perigosa, velocidade e preferência de pavimento. Use os valores reais do conjunto. O app aplica pelo menos 10 cm à altura. O limite do piloto é 100 t de PBTC, 15 eixos, comprimento de 40 m e velocidade entre 10 e 140 km/h. Não reduza os valores para contornar uma recusa.
2. Em **Pesquisar destino** ou **Salvos**, escolha a cidade e toque em **Traçar rota**. Digite e selecione a cidade de origem ou toque em **Meu local**. O cálculo usa a leitura mais recente na confirmação. Com baixa precisão, confirme **Usar posição** após conferir a idade e a precisão, aguarde uma leitura melhor ou escolha **Cidade**. O planejamento aceita leituras com até cinco minutos e erro estimado de até 2 km, apenas com confirmação se excederem 10 segundos ou 20 m. A posição aproximada pode indicar outra via. Se necessário, use **Adicionar paradas** e **Editar ordem da viagem**. Destino e paradas são pontos centrais municipais aproximados. Os locais acessíveis podem ficar até 300 m do ponto solicitado.
3. Toque em **Traçar rotas**. Se faltarem dados, escolha **Configurar caminhão**, salve e volte ao cálculo. Confira os pontos e o servidor antes de autorizar o envio. No mapa, abra a prévia e revise **Resumo, pedágios e restrições** e **Manobras por trecho**. Quando houver alternativas, toque no cartão **Rota 1**, **Rota 2** ou em outra opção para comparar tempo, distância e rodovias. O destaque verde indica a seleção. A etiqueta **Mais curta** identifica a primeira opção, mesmo depois de escolher outra. A rota escolhida aparece em azul e as outras em cinza. Para trocar, toque em **Ver opções**.
4. Na prévia, escolha **Cancelar** para remover o traçado ou **Iniciar viagem** para testar a navegação. Permita o monitoramento. O mapa abre imediatamente. Para receber manobras, use uma rota calculada há até dez minutos. O app procura a posição no trecho da origem até a primeira parada ou até o destino quando não há paradas. Você pode começar com o caminhão já nesse trecho. A primeira manobra confirmada aparece no topo e é anunciada por voz quando o áudio está ativo. A confirmação autoriza recálculos automáticos, inclusive em segundo plano. Se os dados estiverem indisponíveis, confira o Firebase e use **Menu → Atualizar catálogos**. No teste, valide a voz em **Alertas e sons → Testar voz** e confira a permissão de notificações. Para ouvir as manobras, ative **Aviso por voz**, confira o volume de mídia e desative os modos silencioso, vibrar e Não perturbe. Reinicie o monitoramento se alterar as preferências.
5. Simule uma parada, o retorno ao percurso, um desvio e a perda de sinal. Confira a notificação com tela apagada. Para finalizar, toque na orientação e em **Encerrar navegação**. A notificação também permite parar o monitoramento inteiro. Uma viagem encerrada ou interrompida pelo fechamento do processo exige novo início.

## Janela flutuante e idioma

Durante uma viagem iniciada, pressione **Início** (botão central) ou faça o gesto de ir à tela inicial. Outra opção é tocar na faixa de orientação e escolher **Abrir janela flutuante**. Em aparelhos compatíveis com Android 8 ou superior, a janela pequena acompanha a posição e exibe a distância e o tempo estimado até o destino no rodapé. A seta de posição fica centralizada. A janela oculta o logotipo MapLibre e conserva o botão de créditos. No topo aparecem a seta, a distância até a próxima manobra e uma instrução curta. Se a orientação estiver suspensa, a instrução desaparece. A faixa amarela **Restrições incompletas** só aparece enquanto houver dados pendentes. Toque nela e escolha expandir para voltar à tela completa. No mapa livre e na prévia, Início apenas minimiza o app.

Antes de localizar o caminhão na rota, o rodapé indica **Total da rota**. Se o GPS deixar de confirmar a posição, **Última estimativa** identifica os valores anteriores. Um triângulo amarelo indica um possível conflito de restrição. Expanda a janela para conferir o motivo. A distância e o tempo continuam sendo atualizados enquanto o GPS confirmar o avanço no traçado.

Se a janela não aparecer, procure **Picture-in-picture** ou **Imagem em imagem** nas configurações do Android e permita o recurso para **GPS Seguro Nativo (Teste)**. Os nomes variam conforme o fabricante. Para encerrar a viagem, use **Encerrar navegação** no app. Fechar a janela pode manter o serviço de localização ativo.

A escolha de rotas e as manobras usam o idioma do aparelho no momento do cálculo. O piloto reconhece português, inglês e espanhol e usa português nos demais casos. O recálculo mantém o idioma da viagem. A voz depende dos idiomas instalados no aparelho. Outras telas e avisos locais de segurança continuam em português.

## Tela de orientação

Na prévia, a seta laranja mostra o início do traçado escolhido e o pino vermelho marca a chegada no fim do traçado. Os círculos indicam as paradas intermediárias. Ao iniciar, o piloto troca para o mapa escuro. O cabeçalho mostra a próxima manobra e a distância pelo percurso. A seta do cabeçalho segue o tipo de manobra do Valhalla. A seta de posição aponta no sentido planejado na partida com o caminhão parado. Em movimento, acompanha o rumo informado pelo GPS. Ao parar, conserva o último rumo confirmado. A linha azul e a borda branca começam na posição confirmada no trajeto e diminuem conforme o caminhão avança, inclusive na janela flutuante. A perda do sinal mantém o último corte. A prévia conserva o traçado completo. O mapa volta ao estilo de planejamento ao encerrar.

No canto inferior direito do mapa, toque no alvo azul para **Recentralizar no caminhão**. Ele fica abaixo do microfone com o celular em pé e à direita do microfone com a tela deitada. A janela flutuante oculta os controles.

Os ícones das camadas ativas seguem os filtros de UF e o nível de zoom com ou sem rota. Depois da passagem, o radar continua visível na sua posição no mapa. O aviso sonoro e a placa de limite seguem os critérios de aproximação e sentido.

O indicador de velocidade usa o GPS. A placa com a legenda Radar mostra o limite cadastrado para o radar detectado à frente. O limite pessoal do perfil pode reduzir a referência dos alertas. A placa some quando os dados são insuficientes. O painel e o resumo da rota ocultam o tipo, as medidas, o peso e o número de eixos do veículo. Para conferir esses dados antes da viagem, abra **Menu → Configuração do caminhão**. O perfil continua orientando o cálculo, o recálculo, os alertas e as estimativas de pedágio.

O rodapé estima tempo, distância restante e hora de chegada no fuso do aparelho. Toque no centro para consultar opções ou no X para encerrar. O botão de som silencia as manobras desta viagem e preserva os alertas rodoviários. O microfone abre o [assistente de pontos](ASSISTENTE_E_PONTOS.md).

## Peso total

Informe o peso total do conjunto com a carga, em toneladas. O número de eixos continua sendo usado para tarifas e restrições. O app ignora o antigo peso individual por eixo, apaga esse valor ao salvar o perfil e omite `axle_load` nas consultas. O motor pode usar um valor padrão. O PBTC não permite determinar a distribuição real da carga. Se o catálogo local indicar um limite por eixo que não puder ser confirmado, a navegação nesse trecho permanece bloqueada.

## Alternativas e postos

- O planejamento compara o cálculo padrão com uma consulta de menor distância (`shortest=true`), usando o mesmo perfil de caminhão e a mesma sequência de paradas. Entre dois pontos, cada pedido também solicita duas alternativas ao servidor. A prévia reúne todos os traçados válidos distintos recebidos, ordenados por quilometragem. A etiqueta Mais curta indica a menor distância. Entre as opções sem aviso do roteador, a seleção inicial favorece menos curvas críticas dentro de 15% do tempo mais rápido desse grupo. Se todas tiverem aviso, compara todas. A escolha manual continua disponível. Se uma consulta falhar, a outra continua disponível quando válida. O servidor pode retornar um único caminho. No desvio, o recálculo mantém uma consulta com o rumo atual e prioriza os resultados das verificações locais e usa a sugestão de curvas para desempatar.
- Após autorização em **Postos**, o app envia a origem, as posições de até 50 postos em um raio de 100 km e os parâmetros do caminhão ao serviço `sources_to_targets` do mesmo servidor. A lista mostra só distâncias confirmadas pela malha viária até 100 km, inclusive. Postos sem distância podem ser consultados separadamente com `route`, com o mesmo limite de 100 km. **Só listar** usa apenas o raio geográfico sem consulta de rotas.
- O app descarta distâncias inválidas, ligações com restrição de acesso relaxada pelo servidor e pontos de chegada ou partida a mais de 300 m do local solicitado. A estimativa não garante acesso ao pátio ou passagem liberada para o veículo. Confirme as condições locais.

## Servidor e privacidade

- A variante debug usa por padrão o [Valhalla da FOSSGIS](https://valhalla1.openstreetmap.de/route) para testes pontuais. Respeite os [termos de uso](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/), a atribuição [© OpenStreetMap, ODbL](https://www.openstreetmap.org/copyright) e o [canal de correções](https://www.openstreetmap.org/fixthemap). Não distribua o app com esse servidor sem validar a autorização de uso. O limite local de uma solicitação por segundo não coordena aparelhos diferentes.
- Configure um serviço próprio compatível com Valhalla por `TRUCK_ROUTE_URL` ou pela propriedade Gradle `truckRouteUrl`. Informe uma URL HTTPS terminada em `/route`, sem credenciais, consulta ou fragmento. O endereço é incorporado ao aplicativo. A variante release desabilita o cálculo sem configuração e exclui o domínio da demonstração.
- O cálculo envia coordenadas ordenadas e parâmetros do veículo. No desvio, também envia o rumo e as paradas pendentes. Não envia nome do perfil, nomes dos municípios ou UID no pedido ao roteador. O tipo de carga fica salvo no aparelho por conta. Os campos compartilhados permanecem no Firebase da web. O traçado salvo localmente inclui coordenadas e serve somente para consulta visual. Arquivos de automóvel do piloto antigo são recusados.

## Mapa em movimento

Na navegação, a seta fica fixa sobre o mapa enquanto o GPS acompanha o veículo. A posição fica um pouco abaixo do centro na tela cheia e no centro da janela flutuante. Em 3D, o mapa gira conforme o rumo. Em 2D, o norte continua para cima e a seta gira na posição fixa. Arraste o mapa para explorar e toque no alvo azul para retomar. A animação liga leituras de GPS confirmadas, sem prever posições futuras. Alertas e manobras continuam usando as leituras originais.

## Curvas e raio de giro

Em **Configuração do caminhão**, o raio mínimo de giro é opcional e fica no aparelho. Toque em **Como calcular o raio de giro?**. Se a ficha do conjunto informar o diâmetro da trajetória do centro do eixo dianteiro, divida por dois. Um diâmetro de 26 m nessa referência corresponde a 13 m de raio. O exemplo não define o limite do seu veículo. Evite converter dados entre paredes ou de roda externa sem a referência correta. Em caso de dúvida, deixe o campo em branco.

Sem raio mínimo, o aplicativo avisa sobre retornos e mudanças bruscas de direção de 90° ou mais. O ângulo indica a mudança de direção entre segmentos do traçado. Retornos e mudanças de pelo menos 135° entre os pontos de atenção têm maior peso. Com um raio informado, compara três pontos consecutivos e sinaliza curvas abaixo do mínimo ou com detalhes insuficientes. As alternativas continuam disponíveis, inclusive quando todas têm avisos.

O traçado pode representar apenas o eixo da via. O cálculo pode sinalizar uma curva possível ou deixar passar uma incompatível. Não simula a área varrida pelo conjunto, a trajetória interna da carreta, obstáculos, acostamentos ou largura útil. Respeite a sinalização e verifique acessos com a frota.

## Bases policiais e pedágios

A confirmação da viagem e o resumo mostram as bases fixas identificadas até 120 m do traçado. A distância é medida pela rota até o ponto mais próximo da base. O aviso por voz usa as bases à frente e aguarda GPS válido, voz das manobras habilitada e uma janela sem instrução imediata. Ele identifica bases cadastradas e não informa se há fiscalização em andamento.

O valor estimado usa as tarifas cadastradas para o número de eixos do perfil e as passagens detectadas até 65 m do traçado. Quando falta preço, há dúvida quanto ao sentido ou nenhuma praça é identificada, aparece **Dados insuficientes para calcular pedágios**. A cobertura é parcial e pode incluir vias paralelas. Descontos, isenções e alterações de tarifa podem mudar o total.

## Critérios e limites

- O app pede `costing=truck` com dados físicos, carga, eixos, velocidade e preferência por vias de caminhão. Exige manobras no idioma solicitado com `travel_type=truck` em cada trecho, geometria contínua e resposta válida. Os avisos retornados acompanham o traçado. Não há alternativa de automóvel. O modo de caminhão depende das etiquetas disponíveis no mapa. Não simula raio de giro, arraste de carreta, licenças especiais ou todas as restrições brasileiras.
- Se a consulta de restrições atrasar ou falhar, a viagem começa com as manobras disponíveis e a faixa **Restrições incompletas**. O app verifica os dados disponíveis, mantém as restrições conhecidas, tenta atualizar os catálogos em segundo plano e confere de novo a rota ao receber dados. A faixa some após a confirmação dos dados. A ausência de alerta não garante a passagem.
- O início e o recálculo conferem o catálogo e o horário municipal estimado em São Paulo. O app avisa sobre conflitos de dimensões e limites cadastrados e proibições compatíveis com tipo, eixos e PBTC. A opção de evitar estradas sem pavimento continua ativa no cálculo quando selecionada. Uma via de terra cadastrada a até 40 m pode ser paralela ao percurso e gera um aviso sem interromper manobras. No recálculo, o app prefere alternativas sem alertas de restrição, curva e pavimento. Horários de restrições rodoviárias compatíveis são tratados conservadoramente, pois a passagem pode atrasar. A verificação de proximidade usa 40 m em torno dos pontos cadastrados. Pode sinalizar vias paralelas ou não detectar o meio de um trecho sem pontos. As restrições locais geram avisos na tela sem impedir a abertura. Uma rota disponível não autoriza passar por uma via proibida ou incompatível com o veículo.
- A primeira localização requer GPS de até 5 segundos, precisão de até 20 m e proximidade do trecho de até 12 m ou o raio de precisão, se maior. Em movimento, o sentido deve ser compatível com a via. Quando há duas posições possíveis no percurso ou o caminhão está parado em uma conversão, o aplicativo aguarda o GPS esclarecer o sentido. A primeira manobra pode ser anunciada ainda com o caminhão parado e a mais de 1,5 km. O app repete o aviso na aproximação a 1,5 km, 500 m e 100 m. Ao parar, mantém a instrução perto da última posição confirmada sem avançar por oscilação de GPS. Os avisos de estrada têm prioridade. O recálculo exige três posições precisas consecutivas fora do percurso e conserva as paradas ainda não alcançadas. Respostas de recálculo com mais de 15 segundos são descartadas. Sem uma rota aceita, a orientação permanece suspensa fora do percurso. A previsão restante é proporcional à distância e não considera pausas.
- Antes de qualquer distribuição, valide em aparelho físico com o Firebase configurado, chamadas em segundo plano, troca de conta, permissões, geometrias conhecidas, acessos locais e dados atualizados. A [simulação offline](OFFLINE_GRAPH.md) exige malha revisada e é independente do cálculo online.


## Alertas em segundo plano

Inicie o monitoramento com o app aberto e a localização precisa permitida. O serviço mantém um único aviso fixo e silencioso de GPS ativo, que o Android pode ocultar quando as notificações estão bloqueadas. A voz funciona sem a permissão para notificações. Confira o volume de mídia, a voz do Android, o modo silencioso e o modo Não perturbe.

Em **Menu → Alertas e sons**, escolha como receber avisos e toque em **Salvar alertas**. As mudanças entram em vigor na próxima leitura do GPS. A voz das manobras tem controle separado.

- **Só voz** é o padrão. Quem já tinha desligado a voz na versão anterior começa no sininho.
- **Voz e bipes** acrescenta o bip duplo até 500 m do radar, respeitando a distância configurada. O intervalo diminui de 2,5 s para 1,6 s a 300 m e para 1 s a 150 m. Use **Testar bip** com o veículo parado.
- **Só no sininho do app** guarda os últimos 20 pontos em **Menu → 🔔 Avisos da estrada**. Um novo aviso do mesmo ponto substitui o anterior. O histórico fica na memória até limpar, encerrar o monitoramento ou terminar o processo.
- **Voz e notificação do Android** mostra apenas o último aviso local, por até 30 segundos. Se o Android bloquear as notificações, a voz continua ativa.

Com a tela apagada ou o app minimizado, o serviço continua procurando radares e lombadas. Uma lombada mais próxima não impede o aviso do radar. Para radares, o GPS precisa informar direção de movimento e posição de até cinco segundos com precisão de até 20 m. Em viagem, o ponto precisa estar à frente no traçado e ter sentido compatível quando conhecido. Sem rota, o filtro usa a direção do deslocamento. Pistas muito próximas, curvas, imprecisão do GPS e cadastros sem sentido podem provocar falhas. Confira a sinalização.

O Android pode interromper o processo por restrições de energia. **Parar monitoramento** ou **Forçar parada** interrompe os alertas. A janela flutuante depende da tela ligada e de uma viagem ativa. Se o Android reiniciar apenas o serviço, retome a viagem no app.

## Continuidade do GPS

Ative o monitoramento com o aplicativo visível e a localização precisa ligada. Com a tela apagada, o serviço pode manter o processador ativo durante a viagem. Cada solicitação dura até 90 segundos e só se renova com leituras de movimento. O consumo de bateria pode aumentar. O aviso fixo e silencioso mostra quando o GPS está em recuperação.

Após cinco segundos sem leitura precisa, o serviço procura uma fonte auxiliar no Android 12 ou superior, quando disponível. Ela exige dados recentes de posição, velocidade e direção em movimento. O app também refaz a assinatura do GPS após perder o sinal. O alarme interrompe a repetição quando a leitura de velocidade completa três segundos. O app aguarda uma leitura válida para voltar a alertar.

Se o GPS parar ao minimizar, veja **Menu → Alertas e sons → Verificar GPS e bateria**. Confira a economia de energia e a opção de bateria do aplicativo. No Samsung, verifique também a lista de aplicativos em suspensão profunda. Se o sistema encerrar o serviço, abra o GPS e confira o monitoramento antes de seguir viagem.

## Som sobre a música

Em **Menu → Alertas e sons → Som sobre a música**, escolha separadamente as manobras, os avisos de estrada, os bipes e o alarme de velocidade. Desmarcado, o som acompanha o volume de mídia. Marque para pedir ao Android que abaixe a música durante cada aviso. Teste com música tocando e salve. O app mantém o volume geral do aparelho e respeita o modo silencioso e Não perturbe.

## Conversa da Comunidade

Com o veículo parado, entre na conta, ative o GPS e abra **Comunidade**. Use o filtro no topo para escolher a distância e a rodovia. Toque em atualizar ao mudar de região. A conversa usa dados de internet e exibe mensagens das últimas 24 horas. Ao enviar, você compartilha a posição aproximada com outros usuários autenticados. Segure a mensagem de outro motorista para denunciar.

Escreva até 280 caracteres ou toque no microfone para gravar até 20 segundos. Toque no quadrado para parar. Ouça ou descarte o áudio antes de enviar pela seta. O app baixa os áudios da conversa ao tocar em **Ouvir áudio**.

Tanto a gravação da Comunidade quanto o assistente pedem ao Android que pause a música tocada pelo celular e liberam o áudio ao terminar. Isso inclui mídia transmitida por Bluetooth. A pausa, a redução do volume e a retomada dependem do player e da central. O app não controla o rádio ou um pendrive da central.

## Aparência e tela acesa

Na engrenagem ou no menu do mapa, toque em **Aparência**, selecione **Modo claro** ou **Modo escuro** e salve. O modo claro é o padrão. A escolha fica no aparelho e vale para o mapa online e offline, navegação, janela flutuante e formulários nativos. A tela permanece acesa com o aplicativo em primeiro plano. Em segundo plano e na janela flutuante, o Android controla o tempo de bloqueio.

## Alarme de velocidade

Com o veículo parado, abra **Alertas e sons**. Informe o limite pessoal em km/h e toque em **Salvar alertas**. Para desativá-lo, deixe o campo em branco. A opção de excesso no radar é independente e vem ligada. Requer os radares fixos ativados e um limite conhecido para o radar à frente. O alarme usa o menor dos dois limites, inclusive em modo só voz. Os limites do perfil de roteamento continuam separados.

Para testar, use **Testar alarme de velocidade**. Com o monitoramento do GPS ativo, a velocidade exibida precisa superar o limite. Se o motorista configurou 88 e não há radar mais restritivo, o alarme começa em 89. Diante de um radar de 60, começa em 61. Quanto maior o excesso, mais intenso e frequente o som, limitado pelo controle de volume e pelo volume de mídia. O alarme para ao voltar ao limite ou após três segundos sem velocidade válida. Confira o modo silencioso e Não perturbe. Siga as placas e o velocímetro do veículo.
