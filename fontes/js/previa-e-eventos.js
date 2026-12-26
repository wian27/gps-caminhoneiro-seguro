/* PREVIA E EVENTOS */
/** Recolhe o menu principal. */
function dismissMainMenu() {
      if (!mainMenu.classList.contains('open')) return;
      mainMenu.classList.remove('open');
      if (history.state?.gpsView === 'menu') {
        menuDismissPending = true;
        history.back();
      }
    }

    mainMenuButton.addEventListener('click', () => {
      if (menuDismissPending) return;
      if (mainMenu.classList.contains('open')) {
        dismissMainMenu();
        return;
      }
      history.pushState({...(history.state || {}), gpsApp:true, gpsView:'menu'}, '', location.href);
      mainMenu.classList.add('open');
    });

    // A tap outside dismisses the menu only; do not activate a map pin or another control underneath.
    document.addEventListener('click', event => {
      if (!mainMenu.classList.contains('open') || mainMenu.contains(event.target) || mainMenuButton.contains(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismissMainMenu();
    }, true);

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && mainMenu.classList.contains('open')) {
        event.preventDefault();
        dismissMainMenu();
        mainMenuButton.focus();
      }
    });
    new MutationObserver(() => {
      mainMenuButton.setAttribute('aria-expanded', String(mainMenu.classList.contains('open')));
    }).observe(mainMenu, {attributes:true, attributeFilter:['class']});

    window.addEventListener('beforeinstallprompt', evento => {
      evento.preventDefault();
      deferredInstallPrompt = evento;
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      aviso('GPS Caminhoneiro Seguro instalado.');
    });

    /** previa e eventos — sincronizar detalhes previa. Elementos: #routeDetails, #routePreviewDetails. */
    function sincronizarDetalhesPrevia() {
      const origem = document.getElementById('routeDetails');
      const destino = document.getElementById('routePreviewDetails');
      if (!origem || !destino) return;
      destino.replaceChildren(...Array.from(origem.childNodes, node => node.cloneNode(true)));
    }

    const routeDetailsObserver = new MutationObserver(sincronizarDetalhesPrevia);
    routeDetailsObserver.observe(document.getElementById('routeDetails'), {
      childList:true, subtree:true, characterData:true
    });

    /** previa e eventos — abrir previa de rotas. Elementos: #routePreviewDock. */
    function abrirPreviaDeRotas(registrarHistorico = true) {
      if (!routeAlternatives.length) return;
      if (registrarHistorico && history.state?.gpsView !== 'routePreview') {
        history.pushState({...(history.state || {}), gpsApp:true, gpsView:'routePreview'}, '', location.href);
      }
      sincronizarDetalhesPrevia();
      const routeBox = document.querySelector('.route-box');
      routeBox.hidden = true;
      routeBox.classList.remove('mobile-expanded');
      document.body.classList.add('route-preview-mode');
      document.body.classList.remove('route-edit-open', 'mobile-route-expanded');
      document.getElementById('routePreviewDock').hidden = false;
      sincronizarBotaoReabrirPrevia();
      map.invalidateSize({pan:false});
    }

    /** previa e eventos — editar rota. Elementos: #routePreviewDock. */
    function editarRota(registrarHistorico = true) {
      if (registrarHistorico && history.state?.gpsView !== 'routeEdit') {
        history.pushState({...(history.state || {}), gpsApp:true, gpsView:'routeEdit'}, '', location.href);
      }
      document.body.classList.remove('route-preview-mode');
      document.body.classList.add('route-edit-open');
      document.getElementById('routePreviewDock').hidden = true;
      const routeBox = document.querySelector('.route-box');
      routeBox.hidden = false;
      sincronizarBotaoReabrirPrevia();
      if (!window.matchMedia('(max-width: 600px)').matches) return;
      routeBox.classList.add('mobile-expanded');
      document.body.classList.add('mobile-route-expanded');
    }

    const destinationSlot = document.querySelector('.topbar-search-slot');
    /** previa e eventos — sync compact route bounds. Elementos: #destinationInput. */
    function syncCompactRouteBounds() {
      const field = document.getElementById('destinationInput');
      if (!field || !window.matchMedia('(max-width: 600px)').matches) return;
      const r = field.getBoundingClientRect();
      if (r.width <= 0) return;
      const root = document.documentElement.style;
      root.setProperty('--compact-route-left', r.left + 'px');
      root.setProperty('--compact-route-width', r.width + 'px');
      root.setProperty('--compact-route-top', r.bottom + 'px');
    }
    if (destinationSlot && window.ResizeObserver) new ResizeObserver(syncCompactRouteBounds).observe(destinationSlot);
    window.addEventListener('resize', syncCompactRouteBounds);
    window.visualViewport?.addEventListener('resize', syncCompactRouteBounds);
    syncCompactRouteBounds();

    /** previa e eventos — expandir busca de rota. Elementos: #routePreviewDock. */
    function expandirBuscaDeRota() {
      document.body.classList.remove('route-preview-mode');
      if (routeAlternatives.length) document.body.classList.add('route-edit-open');
      document.getElementById('routePreviewDock').hidden = true;
      const caixa = document.querySelector('.route-box');
      sincronizarBotaoReabrirPrevia();
      caixa.hidden = false;
      caixa.classList.add('mobile-expanded');
      document.body.classList.add('mobile-route-expanded');
      syncCompactRouteBounds();
    }

    /** previa e eventos — sincronizar botao reabrir previa. Elementos: #restoreRoutePreviewButton, #routePreviewDock. */
    function sincronizarBotaoReabrirPrevia() {
      const botao = document.getElementById('restoreRoutePreviewButton');
      const routeBox = document.querySelector('.route-box');
      const dock = document.getElementById('routePreviewDock');
      if (!botao || !routeBox || !dock) return;
      const body = document.body;
      const emNavegacao = body.classList.contains('navigation-mode');
      const mostrandoPrevia = body.classList.contains('route-preview-mode') && !emNavegacao;
      const editandoRota = body.classList.contains('route-edit-open') && !emNavegacao;
      const opcoesNaNavegacao = emNavegacao && body.classList.contains('route-options-open');

      if (emNavegacao) {
        routeBox.hidden = true;
        dock.hidden = !opcoesNaNavegacao;
        botao.hidden = true;
        return;
      }
      if (routeAlternatives.length && mostrandoPrevia) {
        body.classList.remove('route-edit-open', 'mobile-route-expanded');
        routeBox.classList.remove('mobile-expanded');
        routeBox.hidden = true;
        dock.hidden = false;
        botao.hidden = true;
        return;
      }
      if (routeAlternatives.length && editandoRota) {
        body.classList.remove('route-preview-mode');
        routeBox.hidden = false;
        dock.hidden = true;
        botao.hidden = true;
        return;
      }
      if (routeAlternatives.length) {
        body.classList.remove('route-preview-mode', 'route-edit-open', 'mobile-route-expanded');
        routeBox.classList.remove('mobile-expanded');
        routeBox.hidden = true;
        dock.hidden = true;
        botao.hidden = false;
        return;
      }
      const buscaAberta = routeBox.classList.contains('mobile-expanded');
      body.classList.remove('route-preview-mode', 'route-edit-open');
      body.classList.toggle('mobile-route-expanded', buscaAberta);
      routeBox.hidden = !buscaAberta;
      dock.hidden = true;
      botao.hidden = true;
    }

    // Os campos geográficos nunca devem receber credenciais do navegador.
    /** previa e eventos — parece email em busca gps. */
    function pareceEmailEmBuscaGps(value) {
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(String(value || '').trim());
    }

    /** previa e eventos — limpar email de busca gps. */
    function limparEmailDeBuscaGps(campo, notificar = false) {
      if (!campo?.matches?.('input[data-gps-location-search]') || !pareceEmailEmBuscaGps(campo.value)) return false;
      campo.value = '';
      selectedRoutePointCoordinates.delete(campo.id);
      sincronizarBotaoLimparCampo(campo);
      if (notificar) campo.dispatchEvent(new Event('input',{bubbles:true}));
      return true;
    }

    /** previa e eventos — revisar preenchimento automatico gps. */
    function revisarPreenchimentoAutomaticoGps() {
      document.querySelectorAll('input[data-gps-location-search]').forEach(campo => limparEmailDeBuscaGps(campo,true));
    }

    document.getElementById('gpsLocationSearchForm').addEventListener('submit', evento => evento.preventDefault());
    document.getElementById('loginArea').addEventListener('submit', evento => { evento.preventDefault(); void entrar(); });
    document.addEventListener('input', evento => limparEmailDeBuscaGps(evento.target), true);
    document.addEventListener('focus', evento => limparEmailDeBuscaGps(evento.target,true), true);
    document.addEventListener('change', evento => limparEmailDeBuscaGps(evento.target,true), true);
    document.addEventListener('animationstart', evento => {
      if (evento.animationName === 'gpsLocationAutofillDetected') limparEmailDeBuscaGps(evento.target,true);
    }, true);
    window.addEventListener('pageshow', () => {
      revisarPreenchimentoAutomaticoGps();
      [150,600,1500].forEach(ms => setTimeout(revisarPreenchimentoAutomaticoGps,ms));
    });

    /** previa e eventos — sincronizar botao limpar destino. Elementos: #destinationInput. */
    function sincronizarBotaoLimparDestino() {
      sincronizarBotaoLimparCampo(document.getElementById('destinationInput'));
    }

    /** previa e eventos — sincronizar botao limpar campo. */
    function sincronizarBotaoLimparCampo(campo) {
      const botao = campo?.closest('.route-field-with-clear')?.querySelector('.route-field-clear');
      if (botao) botao.hidden = !campo.value;
    }

    /** previa e eventos — limpar campo rota. */
    function limparCampoRota(inputId) {
      const campo = document.getElementById(inputId);
      if (!campo) return;
      campo.value = '';
      selectedRoutePointCoordinates.delete(inputId);
      campo.closest('.route-field-with-clear')?.querySelector('.suggestion-list')?.classList.remove('open');
      if (inputId === 'destinationInput' || inputId === 'originInput') {
        clearTimeout(suggestionTimer);
        suggestionController?.abort();
        if (inputId === 'destinationInput') selectedFixedRouteDestination = null;
      } else if (inputId.startsWith('stopInput')) {
        clearTimeout(stopSuggestionTimers.get(inputId));
        stopSuggestionTimers.delete(inputId);
        stopSuggestionControllers.get(inputId)?.abort();
      }
      sincronizarBotaoLimparCampo(campo);
      if (inputId === 'destinationInput') campo.dispatchEvent(new Event('input', {bubbles:true}));
      campo.focus();
    }

    document.getElementById('originInput').addEventListener('input', evento => {
      selectedRoutePointCoordinates.delete(evento.target.id);
      sincronizarBotaoLimparCampo(evento.target);
      const consulta = evento.target.value.trim();
      clearTimeout(suggestionTimer);
      suggestionController?.abort();
      if (consulta.length < 3 || /^meu local$/i.test(consulta)) {
        document.getElementById('originSuggestions').classList.remove('open');
        return;
      }
      suggestionTimer = setTimeout(() => { void carregarSugestoesDestino(consulta, 'originInput', 'originSuggestions'); }, 700);
    });
    document.getElementById('originInput').addEventListener('focus', evento => {
      if (evento.target.value.trim().length >= 3 && !/^meu local$/i.test(evento.target.value.trim())) {
        clearTimeout(suggestionTimer);
        suggestionTimer = setTimeout(() => { void carregarSugestoesDestino(evento.target.value.trim(), 'originInput', 'originSuggestions'); }, 250);
      }
    });
    document.getElementById('destinationInput').addEventListener('focus', evento => {
      if (evento.target.value.trim()) expandirBuscaDeRota();
    });
    document.getElementById('destinationInput').addEventListener('input', evento => {
      limparDestinoPesquisa();
      selectedRoutePointCoordinates.delete(evento.target.id);
      selectedFixedRouteDestination = null;
      sincronizarBotaoLimparDestino();
      const consulta = evento.target.value.trim();
      if (consulta) expandirBuscaDeRota();
      else if (!routeAlternatives.length) {
        const caixa = document.querySelector('.route-box');
        caixa.classList.remove('mobile-expanded');
        caixa.hidden = true;
        document.body.classList.remove('mobile-route-expanded');
      }
      clearTimeout(suggestionTimer);
      suggestionController?.abort();
      if (consulta.length < 3) {
        document.getElementById('destinationSuggestions').classList.remove('open');
        return;
      }
      suggestionTimer = setTimeout(() => { void carregarSugestoesDestino(consulta); }, 650);
    });
    document.getElementById('destinationInput').addEventListener('focus', evento => {
      if (evento.target.value.trim().length >= 3) {
        clearTimeout(suggestionTimer);
        suggestionTimer = setTimeout(() => { void carregarSugestoesDestino(evento.target.value.trim()); }, 250);
      }
    });
    document.getElementById('destinationInput').addEventListener('keydown', evento => {
      if (evento.key !== 'Enter' || evento.isComposing || document.body.classList.contains('navigation-mode')) return;
      evento.preventDefault();
      const campo = evento.target;
      if (limparEmailDeBuscaGps(campo,true)) return;
      const texto = campo.value.trim();
      if (!texto) return;
      const lista = document.getElementById('destinationSuggestions');
      const opcao = lista.classList.contains('open') ? lista.querySelector('.suggestion-item') : null;
      if (opcao) { opcao.click(); return; }
      clearTimeout(suggestionTimer); suggestionController?.abort();
      lista.classList.remove('open');
      expandirBuscaDeRota();
      void mostrarDestinoPesquisa({name:texto,coordinates:selectedRoutePointCoordinates.get(campo.id)},campo);
    });
    document.addEventListener('click', evento => {
      if (evento.target.closest('.origin-search, .destination-search, .stop-search')) return;
      document.querySelectorAll('.origin-search .suggestion-list.open, .destination-search .suggestion-list.open, .stop-search .suggestion-list.open')
        .forEach(lista => lista.classList.remove('open'));
    });

    document.getElementById('panelBackdrop').addEventListener('click', evento => {
      if (evento.target.id === 'panelBackdrop') {
        fecharPaineis();
      }
    });

    document.addEventListener('DOMContentLoaded', async () => {
      aplicarTema();
      void sincronizarBloqueioDeTela();
      iniciarMapa();
      void restaurarSessaoNavegacaoSalva();
      void carregarAreasDeEscape().then(renderizarAreasDeEscape);
      void solicitarLocalizacaoAoAbrir();
      atualizarIndicadorConexao();
      let savedOfflinePack = null;
      try { savedOfflinePack = JSON.parse(localStorage.getItem('gpsOfflineRoute') || 'null'); } catch {}
      document.getElementById('loadOfflineRouteButton').hidden = !savedOfflinePack;
      window.addEventListener('online', () => {
        atualizarIndicadorConexao();
        atualizarResumoPontosAdminPendentes();
        if (currentUser) {
          void sincronizarAlertasPendentes();
          void sincronizarPontosAdminPendentes();
          void refreshReports();
        }
        void carregarPostosCombustivel();
      });
      window.addEventListener('offline', () => {
        atualizarIndicadorConexao();
        atualizarResumoPontosAdminPendentes();
      });
      history.replaceState({...(history.state || {}), gpsApp:true, gpsHome:true}, '', location.href);
      window.addEventListener('popstate', evento => {
        if (menuDismissPending) {
          menuDismissPending = false;
          return;
        }
        if (destaqueRegistroAdmin) limparDestaqueRegistroAdmin();
        const estadoAnterior = evento.state || {};
        const menu = document.getElementById('menu');
        const painelAberto = document.getElementById('panelBackdrop').classList.contains('open');

        if (estadoAnterior.gpsView === 'panel' && estadoAnterior.panelId) {
          menu.classList.remove('open');
          abrirPainel(estadoAnterior.panelId, null, false);
          return;
        }
        if (estadoAnterior.gpsView === 'menu') {
          if (painelAberto) fecharPaineis(true);
          menu.classList.add('open');
          return;
        }
        if (painelAberto) { fecharPaineis(true); return; }
        if (menu.classList.contains('open')) { menu.classList.remove('open'); return; }

        const sugestoesAbertas = document.querySelector('.suggestion-list.open');
        if (sugestoesAbertas) { sugestoesAbertas.classList.remove('open'); return; }

        if (document.body.classList.contains('navigation-mode')) {
          if (!window.confirm('Deseja realmente sair da navegação?')) {
            history.pushState({gpsNavigation:true, gpsApp:true}, '', location.href);
            return;
          }
          encerrarViagem(true, true);
          if (estadoAnterior.gpsView === 'routeEdit' && routeAlternatives.length) editarRota(false);
          else if (estadoAnterior.gpsView === 'routePreview' && routeAlternatives.length) abrirPreviaDeRotas(false);
          return;
        }

        if (estadoAnterior.gpsView === 'routePreview' && routeAlternatives.length) {
          abrirPreviaDeRotas(false);
          return;
        }
        if (estadoAnterior.gpsView === 'routeEdit' && routeAlternatives.length) {
          editarRota(false);
          return;
        }

        if (document.body.classList.contains('route-preview-mode')) {
          document.getElementById('routePreviewDock').hidden = true;
          document.querySelector('.route-box').hidden = false;
          document.body.classList.remove('route-preview-mode');
          document.body.classList.add('route-edit-open');
          sincronizarBotaoReabrirPrevia();
          return;
        }
        if (document.body.classList.contains('route-edit-open')) {
          sairDasRotas();
          return;
        }
        history.pushState({gpsApp:true, gpsHome:true}, '', location.href);
      });
      window.__gpsHandleAndroidBack = () => {
        const menu = document.getElementById('menu');
        const panelOpen = document.getElementById('panelBackdrop').classList.contains('open');
        const menuOpen = menu.classList.contains('open');
        const suggestions = document.querySelector('.suggestion-list.open');
        const view = history.state?.gpsView;
        const routeViewOpen = document.body.classList.contains('navigation-mode')
          || document.body.classList.contains('route-preview-mode')
          || document.body.classList.contains('route-edit-open');
        if (['adminSubpage','panel','menu','routePreview','routeEdit'].includes(view) || routeViewOpen) {
          if (history.length > 1) {
            history.back();
            return true;
          }
        }
        if (suggestions) {
          suggestions.classList.remove('open');
          return true;
        }
        if (panelOpen) {
          fecharPaineis(true);
          return true;
        }
        if (menuOpen) {
          menu.classList.remove('open');
          return true;
        }
        return false;
      };
      window.addEventListener('beforeunload', event => {
        salvarPainelAtivo();
        salvarSessaoNavegacaoAtiva();
        if (!document.body.classList.contains('navigation-mode')) return;
        event.preventDefault();
        event.returnValue = '';
      });
      document.addEventListener('visibilitychange', () => {
        void sincronizarBloqueioDeTela();
        if (document.visibilityState === 'hidden') {
          // Alternar de aplicativo ou bloquear a tela não encerra a sessão nem a seção aberta.
          salvarPainelAtivo();
          salvarSessaoNavegacaoAtiva();
        } else {
          restaurarMapaAposRetorno();
          if (!document.body.classList.contains('navigation-mode') && preferenciasAlertas().enabled) {
            iniciarAcompanhamentoMapa(); sincronizarMonitoramentoNativo(true);
          }
        }
      });
      window.addEventListener('pageshow', restaurarMapaAposRetorno);
      window.addEventListener('focus', restaurarMapaAposRetorno);
      window.addEventListener('resize', restaurarMapaAposRetorno);
      new MutationObserver(() => restaurarMapaAposRetorno()).observe(document.body, {
        attributes:true, attributeFilter:['class']
      });
      window.addEventListener('pagehide', () => {
        salvarPainelAtivo();
        salvarSessaoNavegacaoAtiva();
      });
      renderizarAlertasPendentes();
      carregarPerfilCaminhao();
      carregarLugaresSalvos();
      registrarPwa();
      atualizarBotaoNotificacoesNavegacao();
      const parametros = new URLSearchParams(location.search);
      selectedRoutePointCoordinates.clear();
      if (parametros.has('origem')) document.getElementById('originInput').value = parametros.get('origem');
      sincronizarBotaoLimparCampo(document.getElementById('originInput'));
      if (parametros.has('destino')) document.getElementById('destinationInput').value = parametros.get('destino');
      selectedFixedRouteDestination = null;
      sincronizarBotaoLimparDestino();
      if (parametros.get('destino') && !document.body.classList.contains('navigation-mode')) expandirBuscaDeRota();
      if (parametros.get('action') === 'route') setTimeout(() => document.getElementById('destinationInput').focus(), 250);
      atualizarBotaoVoz();

      try {
        firebase.initializeApp(firebaseConfig);
        firebase.auth().useDeviceLanguage();
        db = firebase.firestore();
        const auth = firebase.auth();
        try {
          await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
        } catch (error) {
          console.warn('Não foi possível manter o login neste aparelho:', error.code || error.message);
        }
        auth.onAuthStateChanged(async user => {
          if (currentUser?.uid !== user?.uid) {
            encerrarEdicaoRegistroAdmin(); adminPinTarget = null; adminMapPointDraft = null;
            cacheAuditoriaRegionalAdmin = null;
            [...adminRecordCategories,...adminAuditCategories].forEach(state => { state.loaded = false; state.serverKey = null; state.serverPaged = false; state.hasMore = false; state.cursor = null; state.allRows = []; state.rows = []; state.page = 0; state.list.replaceChildren(); });
          }
          currentUser = user;
          cacheConsultaPostos = {uid:null,at:0}; consultaPostosEmCurso = null; proximaConsultaPostos = 0;
          selectedFuelStationId = null;
          document.getElementById('fuelStationDetail').replaceChildren();
          document.getElementById('fuelStationDetail').hidden = true;
          document.getElementById('fuelStationList').hidden = false;
          document.getElementById('whatsappBusinessNumber').value = '';
          document.getElementById('whatsappPoliceAlertsOptIn').checked = false;
          document.getElementById('whatsappPreferenceDetails').open = false;
          document.getElementById('whatsappPreferenceSummary').textContent = 'Configurar alertas pelo WhatsApp';
          document.getElementById('whatsappBusinessStatus').textContent = '';
          acompanharRelatosAoVivo(user);
          const acessoAdmin = carregarAcessoAdmin(user);
          atualizarResumoPontosAdminPendentes();
          if (user) {
            void registrarUsuarioNoDiretorio(user);
            if (navigator.onLine) void sincronizarPontosAdminPendentes();
          }
          communityRadarReports = [];
          communityRoadReports = [];
          radarAlertStates.clear();
          reportPin = false;
          reportSelectedLocation = null;
          if (reportSelectionMarker) { map.removeLayer(reportSelectionMarker); reportSelectionMarker = null; }
          communityLayer.clearLayers();
          atualizarConta();
          if (user && document.getElementById('accountPanel').classList.contains('is-active')) void carregarPreferenciaWhatsAppBusiness();
          renderizarAlertasPendentes();
          if (!user) {
            renderFuelStationList();
            void carregarPostosCombustivel(true);
            restaurarPainelAtivo(null);
            sincronizarMonitoramentoNativo(true);
            return;
          }
          void acessoAdmin.then(() => {
            if (currentUser?.uid === user.uid) restaurarPainelAtivo(user);
          });
          void carregarPostosCombustivel(true);
          // A assinatura em tempo real já faz a primeira leitura. A contingência permanece no temporizador.
          void sincronizarAlertasPendentes();
          try {
            const snapshot = await db.collection("vehicle_profiles").doc(user.uid).get();
            if (currentUser?.uid !== user.uid || !snapshot.exists) return;
            const profile = snapshot.data();
            const localProfile = obterPerfilCaminhao();
            /** previa e eventos — without whats app. */
            const withoutWhatsApp = obj => Object.fromEntries(Object.entries(obj).filter(([key]) => !key.startsWith('whatsapp_')));
            localStorage.setItem("truckProfile", JSON.stringify({
              ...withoutWhatsApp(localProfile),
              ...withoutWhatsApp(profile),
              margin_m: profile.safety_margin_m ?? localProfile.margin_m,
              speed_limit_kmh: profile.speed_limit_kmh !== undefined ? profile.speed_limit_kmh : localProfile.speed_limit_kmh,
              radar_warning_distance_m: profile.radar_warning_distance_m !== undefined ? profile.radar_warning_distance_m : localProfile.radar_warning_distance_m,
              radar_audio_enabled: profile.radar_audio_enabled !== undefined ? profile.radar_audio_enabled : localProfile.radar_audio_enabled
            }));
            carregarPerfilCaminhao();
            if (document.body.classList.contains('navigation-mode')) iniciarServicoNativoDeNavegacao();
            else sincronizarMonitoramentoNativo(true);
            renderizarViadutosOficiais();
          } catch (error) {
            console.warn("Perfil indisponível:", error.code);
          }
        });
        void carregarPedagiosAntt().then(atualizarSugestoesAbertas);
        void Promise.all([carregarViadutosOficiais(true), loadOfficialAlerts(true), carregarSegmentosAdministrativos(true)]);
        setInterval(() => { void refreshReports(); }, 60000);
      setInterval(() => { renderizarRelatosComunitarios(); if (ultimaPosicaoGps) verificarAlertasBalancas(ultimaPosicaoGps); }, 15000);
      } catch {
        aviso("Firebase indisponível. Confira a conexão.", "error");
      }
    });
  