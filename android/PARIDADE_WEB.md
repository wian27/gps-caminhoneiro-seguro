# GPS Caminhoneiro Seguro no Android

O piloto usa telas em Kotlin e MapLibre Native. O pacote `com.gpscaminhoneiroseguro.nativepreview` pode coexistir com o aplicativo oficial. A comparação abaixo usa a web em `b0e2b49` e parte do piloto em `67922f0`. A branch mantém os arquivos da web e os catálogos da revisão de referência. Os dois clientes usam o projeto Firebase `gps-caminhoneiro-seguro`.

**Uso em teste controlado.** O cálculo online usa exclusivamente o modo de caminhão do Valhalla. A cobertura de limites físicos, horários, acessos e proibições é parcial. Não use o piloto para dirigir nem como autorização de circulação. Consulte o [guia de navegação de caminhão](ROTAS_CAMINHAO.md).

## Mapa inicial do piloto 1.10.0

A barra inferior tem **Explorar**, **Salvos**, **Postos** e **Polícia**. A tela **Explorar** usa o mapa nativo MapLibre. A barra de pesquisa, a engrenagem, o menu e os controles flutuam sobre o mapa. O botão de camadas filtra os pontos. A bússola alterna a perspectiva. O alvo azul ativa ou recentraliza o GPS. Um ponto azul indica posição sem rumo confiável. A seta azul acompanha o rumo do GPS em movimento. Na prévia, a seta laranja marca a partida e o pino vermelho marca a chegada. Na viagem, a próxima manobra e a distância aparecem no topo e a estimativa restante fica no rodapé. A primeira fala pode sair ainda na partida com GPS preciso. A janela flutuante mantém a seta centralizada e oculta a marca MapLibre enquanto minimizada.

- **Pesquisar destino** busca um município por nome ou UF. Toque no marcador ao lado de um resultado para guardá-lo em **Salvos** no aparelho, separado por conta. Toque no nome e depois em **Traçar rota** para começar um novo itinerário. Para retomar o último rascunho, use **⚙ → Planejar viagem**. A busca não resolve endereços de rua.
- **Postos** seleciona até 50 candidatos em um raio de 100 km, conforme a UF. Após confirmação, mostra os postos com distância rodoviária calculada de até 100 km, do mais próximo ao mais distante. A origem é o GPS recente com precisão de até 20 m. Sem ele, usa a origem da prévia ou, na ausência de prévia, o centro do mapa. Postos sem distância confirmada ficam em uma consulta separada. **Só listar** abre os nomes no raio geográfico, sem enviar posições ao roteador. Para incluir postos verificados, ative a camada, aproxime o mapa e atualize a lista. A cobertura é parcial.
- **Polícia** exibe até 50 bases por distância em linha reta a partir do centro do mapa, respeitando a UF selecionada.
- Na primeira entrada sem perfil completo, escolha **Configurar** ou **Agora não**. O app guarda essa escolha por conta no aparelho. Se adiar, você poderá explorar o mapa e completar os dados ao planejar uma viagem. Use **Menu ☰ → Configuração do caminhão** para editar depois. O planejamento só pede o perfil se faltarem dados ao tocar em **Traçar rotas**. Apenas **Configurar caminhão** abre o formulário nessa etapa.
- O botão de compartilhar mostra uma prévia com origem e destino, sem enviar o traçado ou as paradas. Escolha o aplicativo destinatário no Android.
- O sino vermelho inicia um relato com confirmação. Para escolher uma posição manualmente, toque e segure o mapa. **Comunidade** abre as conversas. O microfone na busca abre o assistente de pontos. O botão **+ Ponto** aparece com permissão administrativa confirmada.

Os ícones dos controles são do Google Material Design Icons, convertidos em vetores Android. Consulte a [licença Apache 2.0](MATERIAL-ICONS-LICENSE.txt).

## O que o motorista encontra

| Recurso da web | Acesso no piloto Android | Alcance e diferenças |
| --- | --- | --- |
| Conta e perfil | Menu → Meu perfil | A tela identifica a conta conectada e exibe a verificação do e-mail separadamente. Sem sessão, oferece login com e-mail ou Google, cadastro e recuperação de senha. O cliente Firebase e a assinatura do piloto precisam estar configurados. O envio automático por WhatsApp continua indisponível. |
| Caminhão | Menu → Configuração do caminhão → Carregar perfil da web | Entre na mesma conta usada na web para carregar e salvar. Ao voltar do login, confira os dados e toque em Salvar. Para publicar, use Salvar no aparelho e na web. Tipo, nome, altura, largura, comprimento, PBTC, eixos, margem e velocidade usam o mesmo documento. O app verifica mudanças antes do envio e compara o resultado com uma nova leitura do servidor. Reabra a página da web para ver os dados atualizados. |
| Viagem | Pesquisar destino → Traçar rota → Origem → Adicionar paradas (opcional) → Traçar rotas | Município ou GPS recente na origem, destino municipal, até dez paradas, inversão e reordenação. A prévia combina o cálculo padrão e o de menor distância, com ou sem paradas. Mostra as opções válidas por distância e pré-seleciona a mais curta. O Valhalla recebe as coordenadas e os parâmetros após confirmação. Pontos municipais são aproximados. |
| Orientação | Prévia → Iniciar viagem ou Cancelar | Teste com GPS, cartões para comparar as rotas, manobras em português, inglês ou espanhol conforme o aparelho, voz, janela flutuante em aparelhos compatíveis, serviço em segundo plano e recálculo com paradas pendentes. A viagem abre imediatamente. O GPS pode localizar o caminhão já no percurso, respeitando o sentido e as paradas pendentes. O mapa remove a parte percorrida e a primeira fala usa a distância atual até a próxima manobra. Restrições incompletas geram aviso. Conflitos conhecidos suspendem a orientação. |
| Prévia | Botão azul → Resumo, pedágios e restrições | Distância, duração do serviço, estimativa pela média cadastrada, estimativa de pedágios conforme os eixos, bases policiais fixas e possíveis conflitos de dimensões. O raio opcional do conjunto gera avisos de curvas sem retirar opções. Considera o horário estimado na ZMRC e nas vias municipais do catálogo de SP. |
| Traçado e histórico | Prévia → Salvar traçado offline ou Adicionar ao histórico da conta | Um traçado local por perfil. O histórico da conta guarda origem, destino, distância, duração e data. O menu consulta até 50 viagens. A tela de histórico da web atual ainda exibe o armazenamento do navegador. |
| Mapas por UF | Menu → Mapas offline por estado | Importa, abre, substitui ou remove PMTiles v3 vetorial com camadas roads e places. A UF é escolhida manualmente. O estilo local desenha vias sem rótulos. O GPS, o arquivo de mapa e a malha de rotas são independentes. |
| Malha local | Menu → Planejamento offline (teste) | Pacotes JSON por UF. A prévia do esquema 2 usa a sequência de trechos calculada com o perfil. Arquivos marcados como referência não autorizam cálculo. A simulação com voz e recálculo fica na tela de teste e ainda usa IDs de nós. |
| Pontos de estrada | Camadas, legenda e toque no marcador | PRF, DER-SP, pedágios federais e de SP, escape, ANP, postos verificados, bases, balanças, descanso, oficinas, serviços, lombadas, viadutos, restrições e referências de piso ou serra. Registros pendentes de revisão ficam fora do pacote. |
| Alertas | Menu → Alertas e sons | Os radares fixos, lombadas e restrições do catálogo alimentam o monitoramento. Há distância, voz, bipes e intensidade locais. Reinicie o monitoramento após alterar preferências. |
| Relatos | Toque longo no mapa ou Menu → Relatar condição na via | Exige conta e confirmação. Até 250 eventos recentes. A validade das balanças e o encerramento próximo seguem a lógica da web. O envio requer conexão. O ponto escolhido fica visível aos usuários autenticados. |
| Comunidade | Comunidade → Gravar áudio ou Enviar mensagem | Texto, gravação AAC/MP4 de até 20 segundos, prévia, descarte, reprodução, denúncia, raio e rodovia. Posição aproximada e validade de 24 horas. A reprodução depende dos codecs do aparelho. |
| Avaliações | Toque em posto verificado ou serviço → Avaliações | Consulta, criação e edição da própria nota e comentário. Os pontos ANP sem cadastro de posto verificado são referências. |
| Administração | + Ponto, Menu → Administração web, Meu perfil → Gerenciamento e auditoria | Administradores e masters podem criar pontos, consultar e abrir a administração web. O Master também pode segurar um marcador permanente para editar ou excluir. Aprovações e gestão de usuários continuam na web. |
| Assistente | Microfone ou Menu → Assistente de pontos | Texto ou voz, nome por conta e revisão do ponto. Interpretação local por padrão e Gemini opcional por pedido, após ativação no Firebase AI Logic. O perfil determina se é um cadastro rodoviário ou um relato comunitário. Consulte o [guia de uso e privacidade](ASSISTENTE_E_PONTOS.md). |

## Como os dados são compartilhados

Use o mesmo UID de Firebase Authentication nos dois clientes. Não é necessário importar o banco nem criar uma segunda base.

- `registered_users/{uid}` recebe o cadastro no diretório. `admin_users` define o acesso administrativo.
- `vehicle_profiles/{uid}` recebe somente os campos de veículo que o formulário publica. A escrita parcial preserva WhatsApp e preferências de áudio da web. Se o servidor negar o envio de uma conta com WhatsApp configurado, o app pode propor atualizar também a data da preferência para compatibilidade com regras antigas. Isso exige confirmação explícita e mantém a escolha e o número existentes. Comprimento em branco remove o valor anterior após confirmação. Bitrem e rodotrem usam a categoria articulada da web. O sincronismo do piloto aceita de dois a nove eixos. O campo de peso usa o PBTC. A indicação de carga perigosa fica no perfil local. Ao carregar o perfil da web, confira o tipo de carga novamente.
- `vehicle_profiles/{uid}/trip_history` recebe o resumo mediante ação explícita. As coordenadas do traçado ficam no aparelho se o usuário optar por salvar.
- `road_restrictions`, `road_clearances`, `road_segments` e `catalog_point_overrides` complementam os catálogos empacotados. Cada consulta tem limite de 500 documentos, com cache de dez minutos. O menu permite atualizar. O app informa quando a consulta é parcial ou está em cache. Os postos verificados usam `fuel_stations` por faixa de latitude a partir do zoom 11.
- `gps_road_reports`, `road_community_messages`, `road_community_audio`, `road_community_reports`, `roadside_place_reviews` e `fuel_station_reviews` mantêm os nomes e campos usados pela web. Um relato de tráfego é diferente de um relato privado de falha em `native_issue_reports`.
- Perfil, média de viagem, rascunho e traçado têm armazenamento separado por conta. Dados antigos do piloto sem identificação ficam no perfil local sem conta. Este piloto não atribui esses dados automaticamente a quem entrar.

## O que falta antes do uso em viagem

1. Validar uma malha de caminhões com cobertura suficiente, direção, bloqueios, acessos, horários e atualização. Homologar o servidor próprio e validar em testes controlados a orientação, o recálculo e a voz com tela apagada e conectividade instável.
2. Portar a busca livre por endereço, favoritos, roteamento direto a pontos, desvios em torno de bloqueios do cadastro, opções avançadas de rota e compartilhamento. A estimativa por proximidade pode contar vias paralelas, omitir passagens repetidas e não avaliar todos os horários. Confira a direção e as tarifas.
3. Completar rótulos no fundo PMTiles, modo de janela flutuante, seleção de toques, avisos de voz de relatos, fila de alertas sem rede, comunidade no corredor de rota e edição administrativa nativa. O histórico visível nos dois clientes depende também de uma alteração na web para ler o histórico remoto.
4. Validar o APK assinado no aparelho com contas de teste. O CI do piloto exige configuração e assinatura próprias para distribuir APK. O arquivo `google-services.json` fica fora do Git. Não implante regras ou publique esta branch como aplicativo oficial sem revisar os testes de campo.

## Verificação

- Em `android`, com JDK 17, SDK 36 e Gradle 8.14, execute `gradle :app:testDebugUnitTest :app:lintDebug`.
- Na raiz, execute `node --test tests/admin-regioes.test.cjs tests/balancas-rotas.test.cjs tests/restricoes-sp.test.cjs`. Para o Firestore, use o emulador e as dependências do workflow `firestore-rules-test.yml`.
- Em aparelho parado, use duas contas. Salve o caminhão na web, importe no Android, altere comprimento e margem, publique e confira a web após novo login. Verifique se o WhatsApp foi preservado e se a segunda conta não vê o histórico ou a rota da primeira.
- Compare uma viagem por municípios e outra com GPS, altere a ordem das paradas e inspecione o resumo. Confira a troca de estilo, rotação, mapa local sem internet e arquivo inválido. Verifique o serviço GPS com tela apagada e a pausa dos alertas sem localização confiável.
- Com contas de teste em ambiente autorizado, confira relato, áudio e avaliação em ambos os sentidos. Teste cancelamento do microfone, expiração, falha de rede e encerramento da sessão. Não publique incidentes fictícios em produção.

## Coordenadas municipais

Os 5.571 pontos aproximados em `app/src/main/assets/municipios-coordenadas.csv` foram extraídos da [base Municípios Brasileiros de Kelvin S. do Prado](https://github.com/kelvins/municipios-brasileiros/blob/main/csv/municipios.csv), sob [licença MIT](app/src/main/assets/municipios-LICENSE.txt). Foram selecionadas as colunas de código IBGE, latitude e longitude, na ordem de `dados/municipios.json`. O SHA-256 do CSV original é `22bd03d004361329f69ddfa3f6c99cd53012aa53972a172e10b141288ad0b1fe`. Os nomes e as UFs continuam vindo da base da web.
