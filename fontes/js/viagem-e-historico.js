/* VIAGEM E HISTORICO */
/** viagem e historico — salvar rota offline. Operações: pode exibir avisos, grava dados locais, atualiza o conteúdo da tela. Elementos: #originInput, #destinationInput, #loadOfflineRouteButton. */
function salvarRotaOffline() {
      if (!currentRoute) { aviso('Calcule e escolha uma rota antes de salvar.', 'warn'); return; }
      const pacote = {
        version: 1,
        downloadedAt: new Date().toISOString(),
        origin: document.getElementById('originInput').value.trim(),
        destination: document.getElementById('destinationInput').value.trim(),
        route: currentRoute
      };
      try {
        const serialized = JSON.stringify(pacote);
        if (serialized.length > 4 * 1024 * 1024) throw new Error('A rota é grande demais para guardar neste navegador.');
        localStorage.setItem('gpsOfflineRoute', serialized);
        document.getElementById('loadOfflineRouteButton').hidden = false;
        document.getElementById('offlineRouteNote').textContent = 'Rota salva neste aparelho. Ela pode ser aberta sem internet; os blocos do mapa não foram baixados.';
        aviso('Rota salva para uso offline. Baixe também uma área de mapa compatível para ver o fundo de ruas.', 'ok');
      } catch (error) {
        aviso(mensagemErroUsuario({code: 'storage-error'}, 'storage'), 'error');
      }
    }

    /** viagem e historico — carregar rota offline. Operações: lê dados locais, pode exibir avisos, atualiza o conteúdo da tela. Elementos: #originInput, #destinationInput, #startTripButton. */
    function carregarRotaOffline() {
      let pacote;
      try { pacote = JSON.parse(localStorage.getItem('gpsOfflineRoute') || 'null'); }
      catch { pacote = null; }
      if (!pacote?.route?.geometry?.coordinates?.length) {
        aviso('Nenhuma rota offline válida foi encontrada neste aparelho.', 'warn');
        return;
      }
      document.getElementById('originInput').value = pacote.origin || '';
      selectedRoutePointCoordinates.clear();
      selectedFixedRouteDestination = null;
      sincronizarBotaoLimparCampo(document.getElementById('originInput'));
      document.getElementById('destinationInput').value = pacote.destination || '';
      sincronizarBotaoLimparDestino();
      routeAlternatives = [pacote.route];
      avaliarAlternativasRotas();
      selectedRouteIndex = 0;
      etapasFaladas = new Set();
      document.getElementById('startTripButton').style.display = 'block';
      selecionarRota(0);
      document.getElementById('routeDetails').textContent = 'Rota salva no aparelho. Sem internet, o mapa de ruas e atualizações ao vivo não estão disponíveis.';
      aviso('Rota offline carregada. Confira as condições e a sinalização no local.', 'ok');
    }

    /** viagem e historico — obter posicao atual para inicio. */
    function obterPosicaoAtualParaInicio() {
      return new Promise(resolve => {
        if (!navigator.geolocation) { resolve({error:{code:2}}); return; }
        navigator.geolocation.getCurrentPosition(
          resolve,
          error => resolve({error}),
          {enableHighAccuracy:true, maximumAge:0, timeout:12000}
        );
      });
    }

    /** viagem e historico — iniciar viagem. Operações: pode exibir avisos, lê dados locais, grava dados locais, atualiza o conteúdo da tela. Elementos: #originInput, #navigationHud, #navigationTitle. */
    async function iniciarViagem(restaurandoSessao = false) {
      const rotaInicial = currentRoute;
      if (!currentRoute) {
        aviso('Primeiro escolha e calcule uma rota.', 'warn');
        return;
      }
      if (window.empresasGPS?.precisaRecalcular(currentRoute)) { aviso('Calcule a nova rota até a unidade antes de iniciar.', 'warn'); return; }
      if (impedirRotaIncompativel(avaliarRestricoesOpcao(currentRoute))) return;
      if (!currentRoute.perfilValhalla || currentRoute.weight_name !== 'truck') {
        if (!window.confirm('Esta rota antiga foi calculada para carro. Recalcule para caminhão assim que possível. Deseja abrir a navegação antiga mesmo assim?')) return;
      }
      if (!navigator.geolocation) {
        aviso('Este aparelho não disponibiliza a localização GPS.', 'error');
        return;
      }
      aviso('Confirmando sua localização atual…', 'ok', 15000);
      const posicaoDeInicio = await obterPosicaoAtualParaInicio();
      if (!posicaoDeInicio?.coords) {
        avisoLocalizacaoComAcao(posicaoDeInicio?.error);
        return;
      }
      if (currentRoute !== rotaInicial) return;
      const coordenadasAtuais = [posicaoDeInicio.coords.latitude, posicaoDeInicio.coords.longitude];
      mostrarPosicaoGps(posicaoDeInicio);
      reiniciarFiltroGpsNavegacao(posicaoDeInicio);
      const geometriaRota = currentRoute.geometry;
      const coordenadasGeometria = geometriaRota?.type === 'MultiLineString'
        ? geometriaRota.coordinates?.flat()
        : geometriaRota?.coordinates;
      const coordenadaInicioRota = coordenadasGeometria?.[0];
      const distanciaAteOrigem = coordenadaInicioRota?.length >= 2
        ? distanciaEntrePontos(coordenadasAtuais[0], coordenadasAtuais[1], Number(coordenadaInicioRota[1]), Number(coordenadaInicioRota[0]))
        : 0;
      const distanciaMaximaParaInicio = 10000;
      if (!restaurandoSessao && distanciaAteOrigem > distanciaMaximaParaInicio) {
        const confirmarRecalculo = window.confirm(
          'A origem escolhida fica a aproximadamente ' + formatarDistancia(distanciaAteOrigem) +
          ' da sua localização atual. A navegação passo a passo deve começar onde você está. Deseja trocar a origem para “Meu local” e recalcular a rota?'
        );
        if (!confirmarRecalculo) return;
        if (!navigator.onLine) {
          aviso('Conecte-se à internet para recalcular a rota desde sua localização atual. A rota distante continuará apenas como prévia.', 'warn', 8000);
          return;
        }
        const campoOrigem = document.getElementById('originInput');
        campoOrigem.value = 'Meu local';
        selectedRoutePointCoordinates.set('originInput', coordenadasAtuais);
        sincronizarBotaoLimparCampo(campoOrigem);
        const recalculada = await calcularRota();
        if (recalculada) aviso('Rota recalculada desde sua localização. Confira o trajeto e toque em “Iniciar viagem” para começar.', 'ok', 8000);
        return;
      }
      if (!restaurandoSessao && !navigator.onLine) {
        let pacote = null;
        try { pacote = JSON.parse(localStorage.getItem('gpsOfflineRoute') || 'null'); } catch {}
        if (!pacote?.route?.geometry?.coordinates?.length) {
          aviso('Sem internet, carregue primeiro uma rota salva neste aparelho.', 'warn');
          return;
        }
        if (!window.confirm('Você está sem internet. O traçado e o GPS funcionam, mas o fundo de ruas e atualizações ao vivo não estão disponíveis. Quer iniciar mesmo assim?')) return;
      }
      if (!restaurandoSessao && window.AndroidNavigation && localStorage.getItem('gpsMinimizedNavigationDisclosure') !== 'accepted') {
        const accepted = window.confirm(
          'Durante a viagem, o GPS e os avisos de radares e lombadas continuam ativos se você minimizar ou sair da tela do aplicativo. Você também pode manter a navegação em uma janela pequena. O Android mostrará uma notificação fixa; ao encerrar a viagem, o acompanhamento para. Ativar esse recurso?'
        );
        if (!accepted) return;
        localStorage.setItem('gpsMinimizedNavigationDisclosure', 'accepted');
      }

      // O GPS pode demorar a responder. Confira a escolha e o perfil imediatamente antes de navegar.
      if (currentRoute !== rotaInicial) return;
      const avaliacao = avaliarRestricoesOpcao(currentRoute);
      if (impedirRotaIncompativel(avaliacao)) return;
      if (avaliacao.bloqueios.length) {
        if (!window.confirm('Restrição prevista no percurso. Continue somente com autorização aplicável e após verificar a sinalização. Deseja continuar?')) return;
      }
      const alertaInicio = avisoDaViagem(avaliacao);
      limparCurvasDaRota();
      document.body.classList.add('navigation-mode');
      sincronizarBotaoReabrirPrevia();
      manterCamadasVisiveisNaNavegacao();
      policeApproachAlertStates = new Map();
      policeRouteMeasureCache = {route:null, points:[]};
      resumoFiscalizacaoPolicial = '';
      navigationStartedAt = restaurandoSessao && Number.isFinite(Number(sessaoNavegacaoRestaurada?.startedAt))
        ? Number(sessaoNavegacaoRestaurada.startedAt)
        : Date.now();
      atualizarETAdeChegada();
      pausarAcompanhamentoMapa();
      if (alternativePreviewLayer) {
        map.removeLayer(alternativePreviewLayer);
        alternativePreviewLayer = null;
      }
      history.pushState({gpsNavigation:true}, '', location.href);
      document.getElementById('navigationHud').style.display = 'flex';

      document.getElementById('navigationTitle').textContent =
        'Viagem em andamento';
      try { window.empresasGPS?.iniciarChegada(currentRoute); } catch (error) { console.warn('Confirmação de portaria indisponível:', error); }

      document.getElementById('navigationInfo').textContent =
        `Rota selecionada: ${formatarDistancia(currentRoute.distance)} · ${formatarDuracao(currentRoute.duration)}`;

      prepararAudioRadar();
      radarAlertStates.clear();
      lastRouteTraceUpdateAt = 0;
      lastRouteTracePosition = null;
      atualizarBotaoVoz();
      etapasFaladas = new Set();
      acompanharPosicao = true;
      avisoBasesFalado = false;
      falar('Viagem iniciada. ' + (alertaInicio || 'Respeite a sinalização da via.'), true);
      exibirBasesNaNavegacao();

      map.invalidateSize({pan:false});
      atualizarOrientacaoMapa(posicaoDeInicio.coords);
      const pontoInicial = L.latLng(coordenadasAtuais[0], coordenadasAtuais[1]);
      /** viagem e historico — centralizar inicio. */
      const centralizarInicio = () => {
        map.invalidateSize({pan:false});
        centralizarPosicao(pontoInicial, 17);
      };
      centralizarInicio();
      requestAnimationFrame(centralizarInicio);
      acompanharPosicao = true;

      if (!tripStartedForCurrentRoute) {
        const origem = document.getElementById('originInput').value.trim();
        const destino = document.getElementById('destinationInput').value.trim();

        salvarViagem(
          origem,
          destino,
          currentRoute.distance,
          currentRoute.duration
        );

        tripStartedForCurrentRoute = true;
      }
      salvarSessaoNavegacaoAtiva();

      if (!navigator.geolocation) {
        aviso('Seu navegador não oferece geolocalização.', 'error');
        return;
      }

      if (navigationWatchId !== null) {
        navigator.geolocation.clearWatch(navigationWatchId);
      }

      iniciarServicoNativoDeNavegacao();

      navigationWatchId = navigator.geolocation.watchPosition(
        posicao => {
          if (!document.body.classList.contains('navigation-mode')) return;

          try { window.empresasGPS?.observarChegada(posicao); } catch (error) { console.warn('Confirmação de portaria indisponível:', error); }
          const velocidadeMs = posicao.coords.speed;
          document.getElementById('currentSpeed').textContent =
            Number.isFinite(velocidadeMs)
              ? Math.round(velocidadeMs * 3.6)
              : '--';

          if (!aceitarPosicaoGpsNavegacao(posicao)) {
            document.getElementById('navigationInfo').textContent =
              Number.isFinite(velocidadeMs) && velocidadeMs < 0.8
                ? 'Parado · GPS estabilizado'
                : 'Confirmando posição do GPS…';
            return;
          }

          const ponto = mostrarPosicaoGps(posicao);
          atualizarRastroPercorrido(posicao);
          if (acompanharPosicao) centralizarPosicao(ponto);

          document.getElementById('navigationInfo').textContent = 'Localização atualizada';
          atualizarETAdeChegada();

          verificarAlertasRadar(posicao);
          verificarAlertasPoliciaisNaRota(posicao);
          verificarInstrucoesVoz(
            posicao.coords.latitude,
            posicao.coords.longitude
          );
        },
        erro => {
          console.error(erro);
          avisoLocalizacaoComAcao(erro);
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: 15000
        }
      );

      if (alertaInicio) aviso('Viagem iniciada. ' + alertaInicio, 'warn', 12000);
      else aviso('Viagem iniciada. Respeite a sinalização da via.', 'ok');
    }

    /** viagem e historico — encerrar viagem. Operações: pode exibir avisos. Elementos: #navigationHud. */
    function encerrarViagem(confirmado = false, peloHistorico = false) {
      if (!document.body.classList.contains('navigation-mode')) return;
      if (!confirmado && !window.confirm('Deseja realmente sair da navegação? A rota salva continuará neste aparelho, mas a navegação será encerrada.')) return;

      // Finaliza primeiro a navegação visível; chamadas nativas e camadas do mapa
      // não podem impedir que o botão encerre a viagem.
      document.body.classList.remove('navigation-mode');
      try { window.empresasGPS?.encerrarChegada(); } catch (error) { console.warn('Não foi possível limpar a confirmação de portaria:', error); }
      const navigationHud = document.getElementById('navigationHud');
      if (navigationHud) navigationHud.style.display = 'none';

      localStorage.removeItem('gpsActiveNavigation');
      sessaoNavegacaoRestaurada = null;
      if (navigationWatchId !== null) {
        try { navigator.geolocation?.clearWatch?.(navigationWatchId); }
        catch (error) { console.warn('Não foi possível parar o GPS do navegador:', error); }
        navigationWatchId = null;
      }
      try { window.AndroidNavigation?.stopNavigation?.(); monitoramentoNativoAtivo = false; }
      catch (error) { console.warn('Não foi possível encerrar o serviço de navegação do Android:', error); }

      if ('speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
      try { window.AndroidNavigation?.stopSpeech?.(); } catch {}

      navigationStartedAt = null;
      reiniciarFiltroGpsNavegacao();
      try { atualizarETAdeChegada(); } catch (error) {
        console.warn('Não foi possível atualizar o resumo da viagem:', error);
      }
      try { restaurarCamadasDoMapaAposNavegacao(); } catch (error) {
        console.warn('Não foi possível restaurar todas as camadas do mapa:', error);
      }
      try { if (mapFollowEnabled || preferenciasAlertas().enabled) iniciarAcompanhamentoMapa(); ultimoEnvioMonitoramento = null; sincronizarMonitoramentoNativo(true); } catch (error) {
        console.warn('Não foi possível retomar o acompanhamento do mapa:', error);
      }
      if (!peloHistorico && history.state?.gpsNavigation) {
        try { history.back(); } catch (error) {
          console.warn('Não foi possível retornar ao histórico anterior:', error);
        }
      }

      try { map.invalidateSize(); } catch (error) {
        console.warn('Não foi possível redimensionar o mapa após a viagem:', error);
      }
      try {
        if (routeAlternatives.length) selecionarRota(selectedRouteIndex, true);
      } catch (error) {
        console.warn('Não foi possível restaurar a rota selecionada:', error);
      }

      if (vozAtiva) {
        try { falar('Viagem encerrada.', true); } catch {}
      }
      aviso('Viagem encerrada.', 'ok');
    }

    /** viagem e historico — salvar viagem. Operações: lê dados locais, grava dados locais. */
    async function salvarViagem(origem, destino, distancia, duracao) {
      const viagem = {
        origin: origem,
        destination: destino,
        distance_km: Number(distancia / 1000).toFixed(1),
        duration_min: Math.round(duracao / 60),
        created_at: new Date().toISOString()
      };

      const historico =
        JSON.parse(localStorage.getItem('tripHistory') || '[]');

      historico.unshift(viagem);

      localStorage.setItem(
        'tripHistory',
        JSON.stringify(historico.slice(0, 50))
      );

      if (currentUser) {
        try {
          await db.collection("vehicle_profiles").doc(currentUser.uid).collection("trip_history").add({
            origin: origem, destination: destino, distance_m: distancia, duration_s: duracao,
            created_at: firebase.firestore.FieldValue.serverTimestamp()
          });
        } catch (error) {
          console.warn("Histórico salvo apenas neste aparelho:", error.code);
        }
      }
    }

    /** viagem e historico — mostrar historico. Operações: lê dados locais, atualiza o conteúdo da tela. Elementos: #historyList. */
    function mostrarHistorico() {
      const historico =
        JSON.parse(localStorage.getItem('tripHistory') || '[]');

      const box = document.getElementById('historyList');

      if (!historico.length) {
        box.innerHTML =
          '<p class="small">Nenhuma viagem registrada neste navegador.</p>';
        return;
      }

      box.innerHTML = historico.map(viagem => `
        <div class="card">
          <strong>${textoSeguro(viagem.origin)} → ${textoSeguro(viagem.destination)}</strong>
          <p class="small">${viagem.distance_km} km · ${viagem.duration_min} min</p>
          <p class="small">${new Date(viagem.created_at).toLocaleString('pt-BR')}</p>
        </div>
      `).join('');
    }

    /** viagem e historico — apagar historico. Operações: pode exibir avisos. */
    function apagarHistorico() {
      if (!confirm('Apagar o histórico salvo neste navegador?')) {
        return;
      }

      localStorage.removeItem('tripHistory');
      mostrarHistorico();
      aviso('Histórico local apagado.');
    }

    let menuDismissPending = false;
    const mainMenu = document.getElementById('menu');
    const mainMenuButton = document.getElementById('menuButton');

    