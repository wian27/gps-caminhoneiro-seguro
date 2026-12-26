/* INICIO DO MAPA */
/** Configura o mapa e os eventos de interação com as camadas. Operações: agenda uma ação, atualiza o conteúdo da tela, registra eventos. Elementos: #adminFuelLat, #adminFuelLng, #adminFuelStatus. */
function iniciarMapa() {
      map = L.map('map', {
        rotate: true,
        touchRotate: true,
        touchZoom: true,
        bounceAtZoomLimits: false,
        rotateClockwise: true,
        preventPageGestures: true,
        dragRotate: false,
        shiftKeyRotate: false,
        pitch: 0,
        pitchDrag: false,
        touchPitch: false
      }).setView([-14.235, -51.9253], 4);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);

      routeDetailsLayer = L.layerGroup().addTo(map);
      tollLayer = L.layerGroup().addTo(map);
      fuelStationLayer = L.layerGroup().addTo(map);
      roadsidePlaceLayer = L.layerGroup().addTo(map);
      policeLayer = L.layerGroup().addTo(map);
      dirtRoadLayer = L.layerGroup().addTo(map);
      dirtRoadReferenceMtLayer = L.layerGroup().addTo(map);
      dirtRoadReferenceRsLayer = L.layerGroup().addTo(map);
      dirtRoadReferencePrLayer = L.layerGroup().addTo(map);
      dirtRoadReferenceScLayer = L.layerGroup().addTo(map);
      areasDeEscapeLayer = L.layerGroup().addTo(map);
      restrictionLayer = L.layerGroup().addTo(map);
      clearanceLayer = L.layerGroup().addTo(map);
      roadAlertLayer = L.layerGroup().addTo(map);
      stopsLayer = L.layerGroup().addTo(map);
      communityLayer = L.layerGroup().addTo(map);
      pendingReportsLayer = L.layerGroup().addTo(map);
      L.control.layers(null, {
        'Bases policiais': policeLayer,
        'Trechos sem pavimento e de serra': dirtRoadLayer,
        'Estradas de terra MT (referência 2021)': dirtRoadReferenceMtLayer,
        'Estradas de terra RS (referência DAER)': dirtRoadReferenceRsLayer,
        'Estradas de terra PR (referência IAT/DER)': dirtRoadReferencePrLayer,
        'Estradas de terra SC (referência SIE)': dirtRoadReferenceScLayer,
        'Áreas de escape': areasDeEscapeLayer,
        'Viadutos': clearanceLayer,
        'Pedágios': tollLayer,
        'Restrições': restrictionLayer,
        'Postos de combustível': fuelStationLayer,
        'Serviços para caminhoneiros': roadsidePlaceLayer,
        'Radares e lombadas': roadAlertLayer
      }, {collapsed: true, position: 'topright'}).addTo(map);
      map.on('moveend', agendarCarregamentoCamadasMapa);
      map.on('moveend zoomend overlayadd overlayremove', atualizarEstradasTerraMt);
      atualizarEstradasTerraMt(); atualizarEstradasTerraRs(); atualizarEstradasTerraPr(); atualizarEstradasTerraSc();
      map.on('moveend', renderPostosAnp);
      void carregarPostosAnp();
      map.on('rotate zoomend resize', agendarAjusteAncoraVeiculo);
      if (window.ResizeObserver) {
        const observadorAncora = new ResizeObserver(agendarAjusteAncoraVeiculo);
        for (const seletor of ['#navigationHud','#navigationEta','.bottom-nav','.topbar']) {
          const elemento = document.querySelector(seletor);
          if (elemento) observadorAncora.observe(elemento);
        }
      }
      let timerPontosVisiveis;
      map.on('moveend', () => {
        clearTimeout(timerPontosVisiveis);
        timerPontosVisiveis = setTimeout(() => {
          renderFixedRoadAlerts(); renderTollMarkers(); renderRoadsidePlaceMarkers();
          renderAdminPoliceBaseMarkers(); renderFuelStationMarkers(); atualizarRotulosPostosCombustivel();
          renderizarViadutosOficiais();
          if (map.getZoom() >= 11) renderRestrictionMarkers();
          if (db && map.getZoom() >= MIN_ZOOM_PONTOS_MAPA) void carregarPostosCombustivel(true);
        }, 350);
      });
      map.on('zoomend', () => {
        renderizarAreasDeEscape();
        renderFuelStationMarkers();
        atualizarRotulosPostosCombustivel();
        renderRoadsidePlaceMarkers();
        renderFixedRoadAlerts();
        renderRestrictionMarkers();
        renderTollMarkers();
        renderAdminPoliceBaseMarkers();
        renderizarViadutosOficiais();
        renderizarAlertasPendentes();
        renderizarRelatosComunitarios();
        agendarCarregamentoCamadasMapa();
      });
      map.on('click', ({latlng}) => {
        if (suppressMapReportClick) return;
        if (!adminPinTarget) {
          if (recolherPainelDeRotasNoMapa()) suppressMapReportClick = true;
          return;
        }
        suppressMapReportClick = true;
        const target = adminPinTarget;
        adminPinTarget = null;
        if (target === 'fuel') {
          document.getElementById('adminFuelLat').value = latlng.lat.toFixed(6);
          document.getElementById('adminFuelLng').value = latlng.lng.toFixed(6);
          abrirPainel('adminPanel');
          const status = document.getElementById('adminFuelStatus');
          status.textContent = 'Localização do posto marcada. Identificando cidade e UF…';
          preencherCidadeUfPorCoordenadas(latlng.lat, latlng.lng, 'fuel').then(found => {
            if (found !== null) status.textContent = found
              ? 'Posto, cidade e UF preenchidos. Confira antes de salvar.'
              : 'Ponto marcado; confira cidade e UF no formulário.';
          });
          return;
        }
        if (target === 'fuel-edit') {
          fuelStationEditManualPoint = {
            stationId: selectedFuelStationId,
            lat: latlng.lat,
            lng: latlng.lng
          };
          abrirPainel('fuelPanel');
          document.getElementById('fuelStationList').hidden = true;
          document.getElementById('fuelStationDetail').hidden = false;
          const mode = document.getElementById('fuelAdminEditMode');
          const preview = document.getElementById('fuelAdminEditPreview');
          const candidateSelect = document.getElementById('fuelAdminEditOsm');
          if (mode) mode.value = 'merge';
          if (candidateSelect) {
            candidateSelect.value = '';
            candidateSelect.disabled = candidateSelect.options.length <= 1;
          }
          if (preview) preview.textContent = 'Ponto real marcado no mapa. Ao salvar, o marcador atual será movido para esta posição.';
          return;
        }
        const prefix = target === 'end' ? 'adminEnd' : 'admin';
        document.getElementById(prefix + 'Lat').value = latlng.lat.toFixed(6);
        document.getElementById(prefix + 'Lng').value = latlng.lng.toFixed(6);
        abrirPainel('adminPanel');
        abrirSecaoAdmin('road');
        const status = document.getElementById('adminFormStatus');
        const geocodeTarget = target === 'end' ? 'end' : 'road';
        status.textContent = target === 'end'
          ? 'Ponto final marcado. Identificando cidade e UF…'
          : 'Ponto marcado. Identificando cidade e UF…';
        preencherCidadeUfPorCoordenadas(latlng.lat, latlng.lng, geocodeTarget).then(localEncontrado => {
          if (localEncontrado === null) return;
          status.textContent = localEncontrado
            ? 'Ponto, cidade e UF preenchidos automaticamente.'
            : 'Ponto marcado; confira cidade e UF no formulário.';
        });
      });
      const mapContainer = map.getContainer();
      let longPressTimer = null;
       let longPressStart = null;
       let suppressLongPressClick = false;
       /** inicio do mapa — cancelar toque longo. */
       const cancelarToqueLongo = () => {
         if (longPressTimer) clearTimeout(longPressTimer);
         longPressTimer = null;
         longPressStart = null;
       };
       document.addEventListener('pointerdown', () => { suppressLongPressClick = false; }, true);
       document.addEventListener('click', event => {
         if (!suppressLongPressClick || event.detail === 0) return;
         suppressLongPressClick = false;
         event.preventDefault();
         event.stopImmediatePropagation();
       }, true);
       mapContainer.addEventListener('pointerdown', event => {
         cancelarToqueLongo();
         if (!event.isPrimary || event.button !== 0 || adminPinTarget || reportPin
             || event.target.closest('.leaflet-control, .leaflet-popup, button, a, input, select, textarea')) return;
         const marker = event.target.closest('.leaflet-marker-icon, .leaflet-interactive');
         const selected = pontoEditavelDoEvento(event);
         if (marker ? (!selected || !masterPodeEditarMapa()) : (!temAcessoAoPainelAdmin() || !['touch','pen'].includes(event.pointerType))) return;
         const point = map.mouseEventToLatLng(event);
         longPressStart = {x:event.clientX, y:event.clientY, latlng:point, selected};
         longPressTimer = setTimeout(() => {
           if (!longPressStart) return;
           const {selected,latlng} = longPressStart;
           cancelarToqueLongo();
           if (selected && !masterPodeEditarMapa()) return;
           suppressLongPressClick = true;
           if (selected) void abrirEdicaoPontoMapa(selected);
           else abrirMenuCadastroNoPonto(latlng);
         }, 700);
       }, {passive:true, capture:true});
       window.addEventListener('pointermove', event => {
         if (!longPressStart) return;
         if (Math.hypot(event.clientX - longPressStart.x, event.clientY - longPressStart.y) > 12) cancelarToqueLongo();
       }, {passive:true});
       window.addEventListener('pointerup', cancelarToqueLongo, {passive:true});
       window.addEventListener('pointercancel', cancelarToqueLongo, {passive:true});
       mapContainer.addEventListener('contextmenu', event => {
         if (adminPinTarget || reportPin || !temAcessoAoPainelAdmin()) return;
         const marker = event.target.closest('.leaflet-marker-icon, .leaflet-interactive');
         if (marker) {
           const selected=pontoEditavelDoEvento(event);
           if (masterPodeEditarMapa() && selected) {
             event.preventDefault();
             if (!suppressLongPressClick && event.button===2) { cancelarToqueLongo(); void abrirEdicaoPontoMapa(selected); }
           }
           return;
         }
         event.preventDefault();
         if (suppressLongPressClick) return;
         cancelarToqueLongo();
         abrirMenuCadastroNoPonto(map.mouseEventToLatLng(event));
       });
       map.on('dragstart', () => {
        cancelarToqueLongo();
        pausarAcompanhamentoPorGesto();
      });
      map.getContainer().addEventListener('touchstart', event => {
        if (event.touches?.length > 1) pausarAcompanhamentoPorGesto();
      }, {passive:true});
      map.on('rotatestart', pausarAcompanhamentoPorGesto);
      // O zoom manual não interrompe o acompanhamento; o motorista ainda pode arrastar o mapa para pausá-lo.
      map.on("click", event => {
        if (suppressMapReportClick) {
          suppressMapReportClick = false;
          return;
        }
        if (!adminPinTarget) reportMapClick(event);
      });
      if (navigator.permissions?.query) {
        navigator.permissions.query({name: 'geolocation'}).then(permission => {
          if (permission.state === 'granted') {
            mapFollowEnabled = true;
            iniciarAcompanhamentoMapa();
          }
          permission.onchange = () => {
            if (permission.state === 'granted') {
              mapFollowEnabled = true;
              iniciarAcompanhamentoMapa();
            } else if (permission.state === 'denied') {
              pausarAcompanhamentoMapa();
            }
          };
        }).catch(() => {});
      }
    }

    