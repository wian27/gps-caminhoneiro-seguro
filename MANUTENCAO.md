# GPS Caminhoneiro Seguro • manutenção da interface

## Empresas e portarias de carga

Abra o menu principal, selecione **Pesquisar empresa no Google Maps** e informe a empresa, a cidade e o estado. Só o envio do formulário abre uma pesquisa externa do Google Maps. O botão usa Maps URLs, sem chave ou chamada à API Places. A pesquisa pode ficar registrada na conta do Google.

Com o veículo parado, confirme a entrada de caminhões com a empresa. Toque em **Escolher portaria** e filtre por empresa, município ou UF. A escolha altera o destino e preserva a origem e as paradas. Confira o perfil do caminhão antes de traçar a rota.

### Cadastro por voz, GPS ou mapa

Administradores e Master podem tocar em **Gravar voz** para ditar um ponto. Para cadastrar um posto ou portaria, use **+ Ponto** e escolha a localização atual ou a marcação no mapa. Segurar o local diretamente no mapa também abre o cadastro com a posição preenchida. Ao mudar coordenadas pelo mapa, GPS ou teclado, os dados antigos de município e UF são descartados e uma nova sugestão é consultada (no teclado, ao concluir a edição). Respostas antigas não podem preencher outro ponto. O catálogo do IBGE valida nome e UF, mas não confirma limites territoriais. Se a consulta falhar, preencha manualmente e confira antes de publicar. O cadastro verificado fica visível aos usuários.

O módulo [portarias](fontes/js/portarias.js) usa os formulários administrativos existentes. O Android e a web gravam os postos em `fuel_stations` e as portarias como `record_type = truck_gate` no catálogo compartilhado de pontos `road_restrictions`. A separação em [catálogos](fontes/js/catalogos.js) mantém as portarias fora das restrições de tráfego.

### Inspeção de curvas

Na prévia, toque em **Ver curvas em laranja**. O mapa aproxima a conversão escolhida e informa o ângulo estimado e as distâncias quando disponíveis. A cor indica uma manobra a conferir, sem comprovar a largura livre da rua. O [módulo de curvas](fontes/js/curvas-no-mapa.js) usa as posições das manobras informadas pelo motor. Ao mudar a rota, a camada anterior é removida.

## Resumo de pedágios da viagem

A prévia lista todos os pontos de pedágio próximos ao trajeto, na ordem aproximada de passagem, com município, UF, rodovia, km, modalidade quando cadastrada, distância aproximada e tarifa para os eixos do perfil. Tarifa ausente não equivale a zero. O total é parcial quando faltar alguma tarifa. A proximidade geométrica não confirma o sentido de cobrança nem repetidas passagens; confira a tarifa vigente e a sinalização. A lista não exige um serviço externo adicional.

## Motor para caminhões

O [motor de caminhão](fontes/js/motor-caminhao.js) pede ao [Valhalla](https://valhalla.github.io/valhalla/api/route/api-reference/) o perfil `truck` no cálculo, nas paradas e nos desvios. A opção `format: 'osrm'` só padroniza a resposta. Se o serviço falhar ou retornar o perfil errado, o GPS não pede uma rota para carro. Rotas antigas salvas recebem um aviso antes de abrir a navegação.

1. Abra **Meu caminhão** e confira altura, margem, largura, comprimento, PBTC, eixos e velocidade. A altura enviada inclui a margem. O peso total usa o PBTC informado. A velocidade máxima é enviada a partir de 10 km/h.
2. Toque em **Traçar rotas para caminhão**. A prévia identifica o motor e os campos ausentes. O Valhalla usa padrões para esses campos, inclusive carga por eixo quando ausente. O GPS não estima a carga individual dividindo o PBTC. Recalcule após mudar de veículo.
3. Confira a portaria e os acessos finais. O motor favorece vias para caminhões e penaliza ruas residenciais. Ele depende da sinalização registrada no OpenStreetMap. Com paradas intermediárias pode retornar uma única opção. Sem os identificadores de nós, o resumo de pavimento ficará incompleto.

### Configuração do serviço

A constante `servidorRotasCaminhao` aponta para o [servidor público de demonstração](https://github.com/valhalla/valhalla#demo-server) da FOSSGIS. Para testes, a página identifica o aplicativo com X-Client-Id e espaça requisições em pelo menos 1,1 segundo. O servidor pode limitar o volume e a distância. Antes de distribuir, use uma instância própria ou contratada com dados brasileiros atualizados. Configure HTTPS, POST e CORS para Content-Type e X-Client-Id. Nunca inclua chaves privadas no JavaScript. Para publicar usando a demonstração, consulte as condições e comunique o uso aos responsáveis conforme solicitado pelo projeto Valhalla. Atualize a política de privacidade quando trocar de provedor.

Execute `node montar.cjs` e `node --test tests/motor-caminhao.test.cjs` depois de editar o motor.

 A [avaliação local](fontes/js/restricoes.js) compara o perfil com os limites verificados próximos da rota. O GPS impede iniciar ou trocar para uma alternativa com excesso detectado de altura, largura ou comprimento. A proximidade de 350 m pode incluir vias paralelas. A base pode ter lacunas. O sistema não calcula raio de giro nem certifica acesso. Verifique a sinalização e as condições locais.

## Viagem com dados incompletos

Se faltar o perfil completo, uma base estiver indisponível ou houver dúvidas sobre os limites, **Iniciar viagem** continua disponível. O aviso aparece na tela e é lido se a voz estiver ativa. A consulta de restrições estaduais aguarda até quatro segundos durante o cálculo. Uma restrição prevista continua exigindo confirmação e o excesso de dimensão detectado mantém o bloqueio. Para iniciar, o GPS ainda precisa da posição e de um trajeto válido.

## Como comparar conversões

[selecao-rotas.js](selecao-rotas.js) calcula a menor diferença entre os rumos de chegada e saída de cada conversão informada pelo Valhalla. De 350° para 110°, por exemplo, a mudança é de 120°. A prévia mostra a quantidade de manobras a conferir, o maior ângulo medido e o nome da via quando disponível.

A comparação dá prioridade às restrições. Entre opções com avaliação equivalente e ângulos disponíveis, considera trajetos até 15% mais demorados que o mais rápido do grupo. Conversões a partir de 90° ou marcadas como fechadas contam um ponto. Retornos e mudanças de pelo menos 135° contam dois. A opção com menos pontos tem preferência. Em empate, vence a mais rápida. São critérios de comparação ajustáveis e não limites legais ou físicos. O motorista pode selecionar outra opção na prévia.

A análise considera as manobras descritas pelo provedor, sem medir a largura útil do cruzamento, o efeito dos eixos da carreta ou o raio de giro. Uma curva ampla de 90° pode ser mais fácil do que uma conversão de 70° em rua estreita. Nenhum ângulo bloqueia a partida.

## Primeira alteração

Para mudar “Plano atual: gratuito”, abra [index.html](index.html), procure o texto com Ctrl+F e edite o conteúdo de strong dentro do card. Para mudar a aparência de um único card, atribua uma classe específica e procure a regra geral `.card` em fontes/css antes de ajustar. Preserve as classes usadas pelo tema e os identificadores dos campos.

Para mudar o aviso de rota incompleta, abra [calculo-de-rota.js](fontes/js/calculo-de-rota.js) e localize “Informe origem e destino.” dentro de calcularRota. Edite a mensagem, monte a interface e tente calcular sem preencher a origem. O campo destinationInput liga a página à busca. As sugestões ficam em [busca-de-destino.js](fontes/js/busca-de-destino.js).

O mapa usa Leaflet. O acesso e a sincronização usam Firebase. Consulte o [README](README.md) sobre a procedência dos catálogos. A classificação das alternativas fica em [selecao-rotas.js](selecao-rotas.js). As regiões offline ficam em [offline-maps.js](offline-maps.js). Preserve as permissões do Firestore e use dados de teste.

## Executar no repositório completo

Na raiz, rode `python3 -m http.server 8000 --bind 127.0.0.1` e abra http://127.0.0.1:8000. Para os testes de interface, instale Node.js e execute `npm install`, `npx playwright install chromium` e `npm run test:ui`. Confira o mapa, a busca, as alternativas, o perfil do caminhão e a prévia em tela pequena. Teste localização e áudio com o veículo parado. Confira também a reabertura offline depois de carregar o mapa.

## Como salvar uma mudança sem perder trabalho

1. Crie uma branch e confirme que a cópia inicial está sincronizada com `node montar.cjs --verificar`. Se houver divergência, compare os arquivos antes de montar.
2. Edite os arquivos indicados abaixo. Use Ctrl+Shift+F no editor para procurar um texto, nome de função ou ID em todo o projeto. Prefira os resultados em fontes/ aos arquivos gerados.
3. Depois de alterar fontes/, rode `node montar.cjs` na raiz. Ele reúne os trechos em um único script clássico e nas folhas de estilo referenciadas pelo HTML. Isso mantém as funções globais disponíveis inclusive para eventos onclick. Os trechos compartilham variáveis. Não os carregue separadamente.
4. Rode `node montar.cjs --verificar`. Esse comando confere a sintaxe do script reunido e a sincronização dos arquivos. Teste o comportamento no navegador também.
5. Revise `git status` e `git diff`. Inclua no mesmo commit os fontes e os arquivos gerados em js/modular/app-legado.js e css/modular/ dentro da pasta da interface. HTML e scripts fora da [lista de montagem](fontes/ordem.json) são editados diretamente.
6. Se a versão antiga continuar aparecendo, compare em janela privada e verifique o service worker no painel Aplicativo do navegador. Preserve dados locais pendentes de sincronização.

Para adicionar uma parte, crie o arquivo dentro de fontes/js ou fontes/css e inclua o caminho em fontes/ordem.json na posição de execução desejada. Separe instruções completas e mantenha as regras de mídia juntas. Documente o efeito da alteração, as entradas e o resultado esperado. Para desfazer uma alteração já publicada, reverta o commit inteiro com `git revert` seguido do identificador do commit.

## JavaScript em ordem de execução

- [mapa e gps](fontes/js/mapa-e-gps.js) — rumoDaRota, rumoInicialDaRota, atualizarOrientacaoMapa, reiniciarFiltroGpsNavegacao
- [sessao e camera](fontes/js/sessao-e-camera.js) — salvarSessaoNavegacaoAtiva, restaurarSessaoNavegacaoSalva, ancoraVerticalVeiculo, pontoAncoraVeiculo
- [avisos e tema](fontes/js/avisos-e-tema.js) — aviso, avisoLocalizacaoComAcao, solicitarLocalizacaoAoAbrir, isNativeAndroidApp
- [voz e notificacoes](fontes/js/voz-e-notificacoes.js) — atualizarBotaoVoz, alternarVoz, falar, preferenciasAlertas
- [radar e monitoramento](fontes/js/radar-e-monitoramento.js) — distanciaEntrePontos, prepararAudioRadar, tocarToqueRadar, testarToqueRadar
- [manobras e legenda](fontes/js/manobras-e-legenda.js) — criarTextoDaManobra, atualizarETAdeChegada, textoCurtoDaManobra, distanciaNaRotaAteManobra
- [relatos](fontes/js/relatos.js) — abrirAlertasRapidos, selecionarAlertaRapido, criarReconhecimentoVoz, iniciarRelatoVoz
- [progresso e bases](fontes/js/progresso-e-bases.js) — criarIndiceProgressoDaRota, pontosDeProgressoDaRota, progressoAtualNaRota, primeiraBasePolicialAdiante
- [detalhes e pedagios](fontes/js/detalhes-e-pedagios.js) — loadRouteDetails, carregarAreasDeEscape, descreverAreaDeEscape, areaDeEscapeVisivel
- [restricoes](fontes/js/restricoes.js) — restrictionCoordinates, criteriosRestricaoVeiculo, descricaoCriteriosRestricao, localizacoesRestricao
- [edicao e marcadores](fontes/js/edicao-e-marcadores.js) — tipoAlertaFixo, chavePontoCatalogo, aplicarCorrecaoCatalogo, carregarCorrecoesCatalogo
- [catalogos](fontes/js/catalogos.js) — carregarRadaresPrf, correspondenciasRadarPrf, combinarRadaresPrf, oferecerDadosRadarPrf
- [fila e acesso](fontes/js/fila-e-acesso.js) — registrarUsuarioNoDiretorio, chaveFilaPontosAdmin, lerFilaPontosAdmin, salvarFilaPontosAdmin
- [filtros admin](fontes/js/filtros-admin.js) — carregarSegmentosAdministrativos, ufsRegistroAdmin, correspondeFiltroLocalAdmin, aplicarFiltroLocalCategoriaAdmin
- [registros admin](fontes/js/registros-admin.js) — criarCartaoRegistroAdmin, renderizarRegistrosCategoriaAdmin, renderizarCategoriasRegistrosAdmin, carregarRegistrosCategoriaAdmin
- [auditoria](fontes/js/auditoria.js) — criarRegistroAuditoria, criarToolbarAuditoriaCategoria, criarCartaoAuditoriaPonto, renderizarAuditoriaCategoriaAdmin
- [usuarios e cadastro](fontes/js/usuarios-e-cadastro.js) — aplicarPontoLongPressAoFormularioAdmin, abrirMenuCadastroNoPonto, abrirSecaoAdmin, carregarListaUsuariosCadastrados
- [cadastro por voz](fontes/js/cadastro-por-voz.js) — iniciarAssistenteVozAdmin, iniciarPreenchimentoVozAdmin, extrairAlturaViadutoPorVoz, detectarPedagioPorVoz
- [rascunhos e envio](fontes/js/rascunhos-e-envio.js) — chaveRascunhoTrecho, obterRascunhoTrecho, atualizarAcoesRascunhoTrecho, salvarRascunhoTrecho
- [estradas e camadas](fontes/js/estradas-e-camadas.js) — atualizarEstradasTerraMt, atualizarEstradasTerraRs, atualizarEstradasTerraPr, atualizarEstradasTerraSc
- [inicio do mapa](fontes/js/inicio-do-mapa.js) — iniciarMapa
- [postos](fontes/js/postos.js) — marcarPontoPostoAdmin, distanciaMetrosPostos, metadadosPostoOSM, buscarPostosOSMProximos
- [avaliacoes e associacoes](fontes/js/avaliacoes-e-associacoes.js) — abrirDetalhesPosto, salvarAvaliacaoPosto, voltarListaPostos, editarAssociacaoPosto
- [paineis e lugares](fontes/js/paineis-e-lugares.js) — salvarPainelAtivo, restaurarPainelAtivo, temAcessoAoPainelAdmin, abrirPainel
- [busca de destino](fontes/js/busca-de-destino.js) — normalizarTextoDeBusca, normalizarTermoDePonto, termoDeBuscaAproximado, prioridadeDaSugestao
- [caminhao e conta](fontes/js/caminhao-e-conta.js) — obterPerfilCaminhao, carregarPerfilCaminhao, salvarCaminhao, entrar
- [viadutos e paradas](fontes/js/viadutos-e-paradas.js) — textoSeguro, iconeViaduto, carregarViadutosOficiais, renderizarViadutosOficiais
- [motor para caminhões](fontes/js/motor-caminhao.js) — parametrosDoCaminhao, consultarCaminhao, validarRotasCaminhao
- [calculo de rota](fontes/js/calculo-de-rota.js) — buscarEndereco, lerCoordenadas, usarLocalizacaoAtual, calcularRota
- [viagem e historico](fontes/js/viagem-e-historico.js) — salvarRotaOffline, carregarRotaOffline, obterPosicaoAtualParaInicio, iniciarViagem
- [previa e eventos](fontes/js/previa-e-eventos.js) — dismissMainMenu, sincronizarDetalhesPrevia, abrirPreviaDeRotas, editarRota

## CSS em ordem de aplicação

- [estrutura e menu](fontes/css/estrutura-e-menu.css)
- [rotas e conta](fontes/css/rotas-e-conta.css)
- [navegacao](fontes/css/navegacao.css)
- [voz e busca](fontes/css/voz-e-busca.css)
- [offline e marcadores](fontes/css/offline-e-marcadores.css)
- [temas](fontes/css/temas.css)
- [previa e telas pequenas](fontes/css/previa-e-telas-pequenas.css)
- [paineis](fontes/css/paineis.css)
- [mapa compacto](fontes/css/mapa-compacto.css)
- [edicao admin](fontes/css/edicao-admin.css)
