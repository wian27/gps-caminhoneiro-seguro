/* SESSAO E CAMERA */
/** sessao e camera — salvar sessao navegacao ativa. Operações: grava dados locais. Elementos: #originInput, #destinationInput. */
function salvarSessaoNavegacaoAtiva() {
      if (!document.body.classList.contains('navigation-mode') || !currentRoute) return;
      try {
        localStorage.setItem('gpsActiveNavigation', JSON.stringify({
          version:1,
          origin:document.getElementById('originInput').value.trim(),
          destination:document.getElementById('destinationInput').value.trim(),
          route:currentRoute,
          startedAt:navigationStartedAt || Date.now()
        }));
      } catch (error) {
        console.warn('Não foi possível guardar a sessão de navegação:', error);
      }
    }

    /** sessao e camera — restaurar sessao navegacao salva. Operações: lê dados locais, pode exibir avisos. Elementos: #originInput, #destinationInput. */
    async function restaurarSessaoNavegacaoSalva() {
      let sessao = null;
      try { sessao = JSON.parse(localStorage.getItem('gpsActiveNavigation') || 'null'); } catch {}
      if (!sessao?.route?.geometry?.coordinates?.length || document.body.classList.contains('navigation-mode')) return;
      sessaoNavegacaoRestaurada = sessao;
      document.getElementById('originInput').value = sessao.origin || '';
      document.getElementById('destinationInput').value = sessao.destination || '';
      sincronizarBotaoLimparCampo(document.getElementById('originInput'));
      sincronizarBotaoLimparDestino();
      routeAlternatives = [sessao.route];
      avaliarAlternativasRotas();
      selectedRouteIndex = 0;
      tripStartedForCurrentRoute = true;
      selecionarRota(0, true);
      await iniciarViagem(true);
      if (!document.body.classList.contains('navigation-mode')) {
        tripStartedForCurrentRoute = false;
        if (!document.getElementById('notice').classList.contains('show')) {
          aviso('A rota foi recuperada. Confira o trajeto antes de retomar.', 'warn', 8000);
        }
      }
    }

    /** sessao e camera — ancora vertical veiculo. */
    function ancoraVerticalVeiculo(altura, topo, base) {
      // Reserve the largest visible area ahead, without hiding the real position behind the ETA.
      const margem = Math.min(24, altura * 0.08);
      const inicio = Math.max(0, Math.min(altura, topo));
      const fim = Math.max(inicio, Math.min(altura, base));
      if (fim - inicio < margem * 2) return (inicio + fim) / 2;
      return Math.min(fim - margem, inicio + (fim - inicio) * 0.82);
    }

    /** sessao e camera — ponto ancora veiculo. Elementos: #navigationEta. */
    function pontoAncoraVeiculo() {
      const tamanho = map.getSize();
      const ret = map.getContainer().getBoundingClientRect();
      const x = tamanho.x / 2;
      const telaX = ret.left + x;
      const navegando = document.body.classList.contains('navigation-mode');
      let topo = 0, base = tamanho.y;
      /** sessao e camera — reservar. */
      function reservar(seletor, superior) {
        const elemento = document.querySelector(seletor);
        if (!elemento || !elemento.getClientRects().length || getComputedStyle(elemento).visibility === 'hidden') return;
        const r = elemento.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0 || telaX < r.left || telaX > r.right || r.bottom <= ret.top || r.top >= ret.bottom) return;
        if (superior) topo = Math.max(topo, r.bottom - ret.top);
        else base = Math.min(base, r.top - ret.top);
      }
      reservar(navegando ? '#navigationHud' : '.topbar', true);
      // ETA on small portrait screens is fixed near the bottom; in desktop/PiP it can be inside the HUD.
      const eta = document.getElementById('navigationEta');
      if (navegando && eta?.getClientRects().length && eta.getBoundingClientRect().top - ret.top > tamanho.y * 0.5) reservar('#navigationEta', false);
      reservar('.bottom-nav', false);
      if (!navegando) reservar('.route-box', true);
      return L.point(x, ancoraVerticalVeiculo(tamanho.y, topo, base));
    }

    /** sessao e camera — centralizar posicao. */
    function centralizarPosicao(posicao, zoomEscolhido = null) {
      if (!map) return;
      const zoom = Math.max(3, Math.min(zoomEscolhido ?? map.getZoom() ?? 17, 19));
      const alvo = pontoAncoraVeiculo();
      const centroTela = map.getSize().divideBy(2);
      if (!centroTela.x || !centroTela.y) return;
      if (map.getZoom() !== zoom) map.setView(posicao, zoom, {animate:false});
      // Container conversions account for Leaflet's rotation, unlike a fixed latitude offset.
      const pontoAtual = map.latLngToContainerPoint(posicao);
      const deslocamento = pontoAtual.subtract(alvo);
      if (Math.abs(deslocamento.x) < 1.5 && Math.abs(deslocamento.y) < 1.5) return;
      const novoCentro = map.containerPointToLatLng(centroTela.add(deslocamento));
      map.setView(novoCentro, zoom, {animate:false});
    }

    let ajusteAncoraAgendado = false;
    /** sessao e camera — agendar ajuste ancora veiculo. */
    function agendarAjusteAncoraVeiculo() {
      if (ajusteAncoraAgendado) return;
      ajusteAncoraAgendado = true;
      requestAnimationFrame(() => {
        ajusteAncoraAgendado = false;
        const body = document.body;
        const navegando = body.classList.contains('navigation-mode');
        if (!map || !navigationMarker || (navegando ? !acompanharPosicao : !mapFollowEnabled) ||
            body.classList.contains('route-preview-mode') || body.classList.contains('route-options-open') || adminPinTarget || reportPin) return;
        centralizarPosicao(navigationMarker.getLatLng());
      });
    }

    let restauracaoMapaAgendada = false;
    /** sessao e camera — restaurar mapa apos retorno. Operações: agenda uma ação. */
    function restaurarMapaAposRetorno() {
      if (!map || !document.body.classList.contains('navigation-mode')) return;
      if (restauracaoMapaAgendada) return;
      restauracaoMapaAgendada = true;
      [0, 120, 360, 800].forEach(atraso => setTimeout(() => {
        requestAnimationFrame(() => {
          if (atraso === 800) restauracaoMapaAgendada = false;
          if (!map || !document.body.classList.contains('navigation-mode')) return;
          try {
            map.invalidateSize({pan:false, debounceMoveend:true});
            map.eachLayer(camada => {
              if (camada instanceof L.TileLayer) camada.redraw();
            });
            const coords = ultimaPosicaoGps?.coords;
            const posicaoAtual = navigationMarker?.getLatLng() || (coords &&
              Number.isFinite(coords.latitude) && Number.isFinite(coords.longitude)
                ? L.latLng(coords.latitude, coords.longitude)
                : null);
            if (acompanharPosicao && posicaoAtual) centralizarPosicao(posicaoAtual);
          } catch (error) {
            console.warn('Não foi possível restaurar o mapa da navegação:', error);
          }
          if (atraso === 800) restauracaoMapaAgendada = false;
        });
      }, atraso));
    }

    let quantidadeParadas = 0;
    let tripStartedForCurrentRoute = false;

    /* Atualização exclusiva de voz */
    let vozAtiva = localStorage.getItem('voiceEnabled') !== 'false';
    let etapasFaladas = new Set();
    let ultimaMensagemVoz = '';
    let ultimoAvisoVozEm = 0;

    