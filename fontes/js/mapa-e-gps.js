/* MAPA E GPS */

    const firebaseConfig = {
      apiKey: "AIzaSyAg93-CpIcuQ3KdEg4tweJIlf3mH8eyne0",
      authDomain: "gps-caminhoneiro-seguro.firebaseapp.com",
      projectId: "gps-caminhoneiro-seguro",
      appId: "1:425939961210:web:4e1d308fe3e7b0990e82c3"
    };
    let db;
    let map;
    let routeLayer = null;
    let lastRouteTraceUpdateAt = 0;
    let lastRouteTracePosition = null;
    let alternativePreviewLayer = null;
    let clearanceLayer = null;
    let tollLayer = null;
    let policeLayer = null;
    let dirtRoadLayer = null;
    let dirtRoadReferenceMtLayer = null;
    let dirtRoadReferenceRsLayer = null;
    let dirtRoadReferencePrLayer = null;
    let dirtRoadReferenceScLayer = null;
    let areasDeEscapeLayer = null;
    let restrictionLayer = null;
    let roadAlertLayer = null;
    let stopsLayer = null;
    let fuelStationLayer = null;
    let roadsidePlaceLayer = null;
    let fuelStations = [];
    let fuelNameMarkers = [];
    let selectedFuelStationId = null;
    let fuelStationEditManualPoint = null;
    let currentRoute = null;
    let selectedFixedRouteDestination = null;
    let routeAlternatives = [];
    let selectedRouteIndex = 0;
    let currentUser = null;
    let navigationWatchId = null;
    let navigationStartedAt = null;
    let sessaoNavegacaoRestaurada = null;
    let mapWatchId = null;
    let mapFollowEnabled = false;
    let navigationMarker = null;
    let ultimaPosicaoGps = null;
    let ancoraGpsNavegacao = null;
    let candidatoGpsNavegacao = null;
    let confirmacoesCandidatoGps = 0;
    let deferredInstallPrompt = null;
    let browserScreenWakeLock = null;
    let suggestionTimer = null;
    let suggestionController = null;
    const selectedRoutePointCoordinates = new Map();
    const stopSuggestionTimers = new Map();
    const stopSuggestionControllers = new Map();
    let mapOverlayController = null;
    let mapOverlayTimer = null;
    let mapOverlayLastQuery = 0;
    let navigationMapLayersBeforeStart = null;
    let currentAdminRole = null;
    let adminRecordEdit = null;
    const pontosEditaveisMapa = new WeakMap();
    let currentAdminIsPrimary = false;
    let adminPinTarget = null;
    let adminMapPointDraft = null;
    let suppressMapReportClick = false;
    let restrictionRows = [];
    let roadSegmentRows = [];
    let fixedRoadAlertRows = [];
    let currentAdminUid = null;
    let adminAuditCategories = [];
    let adminRecordsPageIndex = 0;
    let adminRecordsRows = [];
    let adminRecordsPageCache = [];
    let adminRecordsSources = [];
    let adminRecordsLoading = false;
    const opcoesGps = {enableHighAccuracy:true, maximumAge:0, timeout:15000};
    const MIN_ZOOM_PONTOS_MAPA = 13;
    const UID_MASTER_PRINCIPAL = 'r6RsZGKRB0gEbX3loOEyTaxgpZZ2';

    /** mapa e gps — rumo da rota. */
    function rumoDaRota(coords) {
      const linha = currentRoute?.geometry?.coordinates;
      if (!linha || linha.length < 2) return null;

      const escalaLongitude = Math.cos(coords.latitude * Math.PI / 180) * 111320;
      /** mapa e gps — ponto local. */
      const pontoLocal = ([lng, lat]) => [
        (((lng - coords.longitude + 540) % 360) - 180) * escalaLongitude,
        (lat - coords.latitude) * 111320
      ];
      const tolerancia = Math.max(40, Math.min(coords.accuracy || 0, 80));
      let menorDistancia = tolerancia;
      let trecho = null;
      let [ax, ay] = pontoLocal(linha[0]);

      for (let i = 1; i < linha.length; i++) {
        const [bx, by] = pontoLocal(linha[i]);
        const dx = bx - ax;
        const dy = by - ay;
        const comprimento = Math.hypot(dx, dy);
        if (comprimento > 0) {
          const fracao = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (comprimento ** 2)));
          const distancia = Math.hypot(ax + fracao * dx, ay + fracao * dy);
          if (distancia < menorDistancia) {
            menorDistancia = distancia;
            trecho = {i, fracao, dx, dy, comprimento};
          }
        }
        ax = bx;
        ay = by;
      }
      if (!trecho) return null;

      let {i, fracao, dx, dy, comprimento} = trecho;
      // Na saída de um trecho curto, use o sentido do próximo segmento.
      while ((1 - fracao) * comprimento < 8 && i + 1 < linha.length) {
        const [x, y] = pontoLocal(linha[i]);
        const [proximoX, proximoY] = pontoLocal(linha[++i]);
        const proximoComprimento = Math.hypot(proximoX - x, proximoY - y);
        if (!proximoComprimento) continue;
        dx = proximoX - x;
        dy = proximoY - y;
        comprimento = proximoComprimento;
        fracao = 0;
      }
      return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
    }

    /** mapa e gps — rumo inicial da rota. */
    function rumoInicialDaRota(rota = currentRoute) {
      const geometry = rota?.geometry;
      const linha = geometry?.type === 'LineString' ? geometry.coordinates : geometry?.type === 'MultiLineString' ? geometry.coordinates.flat() : [];
      if (linha.length < 2) return null;
      const [lon1, lat1] = linha[0].map(Number);
      const proximo = linha.slice(1).find(ponto => Number.isFinite(Number(ponto?.[0])) && Number.isFinite(Number(ponto?.[1])) && (Number(ponto[0]) !== lon1 || Number(ponto[1]) !== lat1));
      if (!proximo || !Number.isFinite(lon1) || !Number.isFinite(lat1)) return null;
      const phi1 = lat1 * Math.PI / 180;
      const phi2 = Number(proximo[1]) * Math.PI / 180;
      const deltaLambda = (Number(proximo[0]) - lon1) * Math.PI / 180;
      const y = Math.sin(deltaLambda) * Math.cos(phi2);
      const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(deltaLambda);
      return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    }

    /** mapa e gps — atualizar orientacao mapa. */
    function atualizarOrientacaoMapa(coords = null) {
      if (typeof map?.setBearing !== 'function') return;
      const navegando = document.body.classList.contains('navigation-mode');
      if (!navegando && !mapFollowEnabled) return;
      const pitchAlvo = navegando ? 48 : 0;
      if (typeof map.setPitch === 'function' && Math.abs((map.getPitch?.() || 0) - pitchAlvo) > 1) {
        map.setPitch(pitchAlvo, {animate:true, duration:0.6});
      }
      const rumo = navegando
        ? (coords ? rumoDaRota(coords) ?? (Number.isFinite(coords.heading) ? coords.heading : null) : null) ?? rumoInicialDaRota()
        : (coords && Number.isFinite(coords.heading) ? coords.heading : rumoMonitoramento);
      if (!Number.isFinite(rumo)) return;
      const bearingAlvo = (360 - rumo + 360) % 360;
      const bearingAtual = map.getBearing?.() || 0;
      const diferenca = Math.abs(((bearingAlvo - bearingAtual + 540) % 360) - 180);
      if (diferenca > 4) map.setBearing(bearingAlvo, {animate:true, duration:0.55});
    }

    /** mapa e gps — reiniciar filtro gps navegacao. */
    function reiniciarFiltroGpsNavegacao(posicao = null) {
      const coords = posicao?.coords;
      ancoraGpsNavegacao = coords && Number.isFinite(Number(coords.latitude)) && Number.isFinite(Number(coords.longitude))
        ? {latitude:Number(coords.latitude), longitude:Number(coords.longitude), accuracy:Number(coords.accuracy)}
        : null;
      candidatoGpsNavegacao = null;
      confirmacoesCandidatoGps = 0;
    }

    /** mapa e gps — aceitar posicao gps navegacao. */
    function aceitarPosicaoGpsNavegacao(posicao) {
      const coords = posicao?.coords;
      const latitude = Number(coords?.latitude);
      const longitude = Number(coords?.longitude);
      const accuracy = Number(coords?.accuracy);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
      if (!ancoraGpsNavegacao) {
        reiniciarFiltroGpsNavegacao(posicao);
        return true;
      }

      const ponto = [latitude, longitude];
      const ancora = [ancoraGpsNavegacao.latitude, ancoraGpsNavegacao.longitude];
      const distancia = distanciaEntrePontos(ancora[0], ancora[1], ponto[0], ponto[1]);
      const precisaoAtual = Number.isFinite(accuracy) ? accuracy : 20;
      const precisaoAnterior = Number.isFinite(ancoraGpsNavegacao.accuracy) ? ancoraGpsNavegacao.accuracy : 20;
      const faixaDeRuido = Math.max(10, Math.min(30, (precisaoAtual + precisaoAnterior) * 0.35));
      const velocidade = Number(coords.speed);

      // Em velocidade de estrada, acompanha cada posição confiável. Parado ou
      // em baixa velocidade, exige deslocamento consistente para não seguir o drift do GPS.
      if (Number.isFinite(velocidade) && velocidade >= 3 && distancia >= Math.max(8, Math.min(16, precisaoAtual * 0.4))) {
        reiniciarFiltroGpsNavegacao(posicao);
        return true;
      }

      if (distancia <= faixaDeRuido) {
        candidatoGpsNavegacao = null;
        confirmacoesCandidatoGps = 0;
        return false;
      }

      const candidatoAnterior = candidatoGpsNavegacao;
      const distanciaCandidato = candidatoAnterior
        ? distanciaEntrePontos(candidatoAnterior.latitude, candidatoAnterior.longitude, latitude, longitude)
        : Infinity;
      const progressoAvancou = candidatoAnterior && distancia > candidatoAnterior.distanciaDaAncora + 2;
      if (candidatoAnterior && distanciaCandidato <= Math.max(15, Math.min(30, precisaoAtual * 0.75)) && progressoAvancou) {
        confirmacoesCandidatoGps += 1;
      } else {
        confirmacoesCandidatoGps = 1;
      }
      candidatoGpsNavegacao = {latitude, longitude, distanciaDaAncora:distancia};

      if (confirmacoesCandidatoGps < 2 || distancia < faixaDeRuido * 1.25) return false;
      reiniciarFiltroGpsNavegacao(posicao);
      return true;
    }

    const balancasAvisadas = new Map();
    let ultimoRumoBalanca = null;
    /** mapa e gps — atualizar rumo balanca. */
    function atualizarRumoBalanca(c, agora) {
      if (!ultimoRumoBalanca || agora-ultimoRumoBalanca.hora>60000) {
        ultimoRumoBalanca={lat:c.latitude,lng:c.longitude,hora:agora,rumo:null};
      }
      const anterior=ultimoRumoBalanca;
      const distancia=distanciaEntrePontos(anterior.lat,anterior.lng,c.latitude,c.longitude);
      if (distancia>=35) {
        const r=Math.PI/180, a=anterior.lat*r, b=c.latitude*r, dl=(c.longitude-anterior.lng)*r;
        const rumo=(Math.atan2(Math.sin(dl)*Math.cos(b),Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(dl))/r+360)%360;
        ultimoRumoBalanca={lat:c.latitude,lng:c.longitude,hora:agora,rumo};
      }
      if (Number.isFinite(c.heading) && c.heading>=0 && Number(c.speed)>2.2) {
        ultimoRumoBalanca.rumo=c.heading;
        ultimoRumoBalanca.hora=agora;
      }
      return ultimoRumoBalanca.rumo;
    }
    /** mapa e gps — verificar alertas balancas. */
    function verificarAlertasBalancas(posicao) {
      if (!alertaHabilitado('balanca') || !posicao?.coords) return;
      const c=posicao.coords;
      if (![c.latitude,c.longitude].every(Number.isFinite) || Number(c.accuracy)>200) return;
      const agora=Date.now(), rumo=atualizarRumoBalanca(c,agora);
      const nativo=usaAlertasNativos() && window.AndroidNavigation?.supportsWeighStationAlerts?.()===true;
      const pontos=document.body.classList.contains('navigation-mode') && currentRoute ? obterRotaComMedidas(currentRoute) : [];
      let posicaoNaRota;
      for (const [id,registro] of balancasAvisadas) if (agora-registro.hora>3600000) balancasAvisadas.delete(id);
      for (const row of GPSBalancas.ativos(communityRoadReports,agora)) {
        if (nativo && row.kind==='balanca_movel') continue;
        const direta=GPSBalancas.distancia({latitude:c.latitude,longitude:c.longitude},row.location);
        const movel=row.kind==='balanca_movel', limite=movel?10000:1500;
        if (direta>limite+1000) continue;
        let distancia=Infinity;
        if (pontos.length>1) {
          posicaoNaRota ??= medirPontoNaRota(c.latitude,c.longitude,pontos);
          const alvo=medirPontoNaRota(row.location.latitude,row.location.longitude,pontos);
          if (posicaoNaRota?.distanceMeters<=500 && alvo?.distanceMeters<=350) {
            distancia=alvo.alongMeters-posicaoNaRota.alongMeters;
          }
        } else if (Number.isFinite(rumo)) {
          const r=Math.PI/180, a=c.latitude*r, b=row.location.latitude*r, dl=(row.location.longitude-c.longitude)*r;
          const bearing=(Math.atan2(Math.sin(dl)*Math.cos(b),Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(dl))/r+360)%360;
          const angulo=Math.abs(((bearing-rumo+540)%360)-180);
          if (angulo<=35 && direta*Math.sin(angulo*r)<=1500) distancia=direta;
        }
        const anterior=balancasAvisadas.get(row.id)?.etapa ?? -1;
        const etapa=movel ? GPSBalancas.etapaMovel(distancia,anterior) : (distancia>=50 && distancia<=1500 && anterior<0 ? 0 : null);
        if (etapa===null) continue;
        balancasAvisadas.set(row.id,{etapa,hora:agora});
        const mensagem=(reportLabels[row.kind] || 'Balança informada')+' a '+GPSBalancas.textoDistancia(distancia)+
          '. Relato de '+GPSBalancas.idade(row,agora)+' minutos atrás. Confira a sinalização.';
        falar(mensagem);
        if (window.AndroidNavigation?.showRoadAlert && usaAlertasNativos()) {
          window.AndroidNavigation.showRoadAlert('Balança de pesagem à frente',mensagem,'gps-weigh-'+row.id,false);
        } else void notificarAlertaNavegacao('Balança de pesagem à frente',mensagem,'gps-weigh-'+row.id);
      }
    }
    /** mapa e gps — mostrar posicao gps. */
    function mostrarPosicaoGps(posicao) {
      const primeiraPosicao = !ultimaPosicaoGps;
      ultimaPosicaoGps = posicao;
      if (primeiraPosicao && db) void carregarPostosCombustivel(true);
      const coords = posicao.coords;
      verificarAlertasBalancas(posicao);
      const ponto = [coords.latitude, coords.longitude];
      if (!navigationMarker) {
        const icon = L.divIcon({
          className: 'gps-position',
          iconSize: [38, 38],
          iconAnchor: [19, 19],
          html: '<svg viewBox="0 0 38 38" aria-hidden="true"><path class="gps-position-arrow" d="M19 4 32 30 19 24 6 30Z"/><circle class="gps-position-dot" cx="19" cy="19" r="8"/></svg>'
        });
        navigationMarker = L.marker(ponto, {icon, title:'Sua localização', zIndexOffset:1000, rotateWithView:true})
          .bindPopup('Você está aqui').addTo(map);
      } else {
        navigationMarker.setLatLng(ponto);
      }

      atualizarOrientacaoMapa(coords);
      const rumo = rumoDaRota(coords) ?? (Number.isFinite(coords.heading) ? coords.heading : null);
      const icone = navigationMarker.getElement();
      const seta = icone.querySelector('.gps-position-arrow');
      const pontoAzul = icone.querySelector('.gps-position-dot');
      seta.toggleAttribute('hidden', rumo === null);
      pontoAzul.toggleAttribute('hidden', rumo !== null);
      seta.setAttribute('transform', `rotate(${rumo ?? 0} 19 19)`);
      return ponto;
    }

    /** mapa e gps — atualizar rastro percorrido. */
    function atualizarRastroPercorrido(posicao) {
      if (!routeLayer || !currentRoute?.geometry || !document.body.classList.contains('navigation-mode')) return;
      const now = Date.now();
      const current = L.latLng(posicao.coords.latitude, posicao.coords.longitude);
      if (lastRouteTracePosition && now - lastRouteTraceUpdateAt < 3000 && map.distance(current, lastRouteTracePosition) < 15) return;
      lastRouteTraceUpdateAt = now;
      lastRouteTracePosition = current;

      const geometry = currentRoute.geometry;
      const coordinates = geometry.type === 'LineString'
        ? geometry.coordinates
        : geometry.type === 'MultiLineString'
          ? geometry.coordinates.flat()
          : [];
      if (coordinates.length < 2) return;

      const zoom = Math.max(map.getZoom(), 15);
      const positionPoint = map.project(current, zoom);
      let nearest = {distance: Infinity, segment: 0, fraction: 0, point: null};
      for (let index = 0; index < coordinates.length - 1; index++) {
        const start = map.project([coordinates[index][1], coordinates[index][0]], zoom);
        const end = map.project([coordinates[index + 1][1], coordinates[index + 1][0]], zoom);
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const lengthSquared = dx * dx + dy * dy;
        const fraction = lengthSquared ? Math.max(0, Math.min(1, ((positionPoint.x - start.x) * dx + (positionPoint.y - start.y) * dy) / lengthSquared)) : 0;
        const point = L.point(start.x + fraction * dx, start.y + fraction * dy);
        const distance = positionPoint.distanceTo(point);
        if (distance < nearest.distance) nearest = {distance, segment: index, fraction, point};
      }

      const split = map.unproject(nearest.point, zoom);
      const splitCoordinate = [split.lng, split.lat];
      const passed = coordinates.slice(0, nearest.segment + 1).concat([splitCoordinate]);
      const remaining = [splitCoordinate].concat(coordinates.slice(nearest.segment + 1));
      const features = [];
      if (passed.length > 1) features.push({type:'Feature', properties:{segment:'passed'}, geometry:{type:'LineString', coordinates:passed}});
      if (remaining.length > 1) features.push({type:'Feature', properties:{segment:'remaining'}, geometry:{type:'LineString', coordinates:remaining}});
      routeLayer.clearLayers();
      routeLayer.addData({type:'FeatureCollection', features});
    }
    let acompanharPosicao = true;

    /** mapa e gps — iniciar acompanhamento mapa. */
    function iniciarAcompanhamentoMapa() {
      if (!navigator.geolocation || mapWatchId !== null) return;
      mapWatchId = navigator.geolocation.watchPosition(
        posicao => {
          if (document.body.classList.contains('navigation-mode')) return;
          const ponto = mostrarPosicaoGps(posicao);
          verificarMonitoramentoSeguranca(posicao);
          if (mapFollowEnabled) {
            centralizarPosicao(ponto, Math.max(map.getZoom(), 16));
          }
        },
        error => {
          mapWatchId = null;
          console.warn('Acompanhamento de localização no mapa indisponível:', error.code);
        },
        {enableHighAccuracy: true, maximumAge: 1000, timeout: 20000}
      );
    }

    /** mapa e gps — pausar acompanhamento mapa. */
    function pausarAcompanhamentoMapa() {
      if (mapWatchId === null || !navigator.geolocation) return;
      navigator.geolocation.clearWatch(mapWatchId);
      mapWatchId = null;
    }

    /** mapa e gps — pausar acompanhamento por gesto. */
    function pausarAcompanhamentoPorGesto() {
      // Durante a navegação, manter a âncora inferior do veículo sem bloquear gestos.
      if (document.body.classList.contains('navigation-mode')) {
        acompanharPosicao = true;
        return;
      }
      mapFollowEnabled = false;
    }

    /** mapa e gps — manter camadas visiveis na navegacao. */
    function manterCamadasVisiveisNaNavegacao() {
      if (!map) return;
      const camadasPontos = [routeDetailsLayer, fuelStationLayer, roadsidePlaceLayer, policeLayer,
        dirtRoadLayer, areasDeEscapeLayer, restrictionLayer, clearanceLayer, roadAlertLayer,
        stopsLayer, communityLayer, pendingReportsLayer];
      navigationMapLayersBeforeStart = new Map(camadasPontos.filter(Boolean).map(layer => [layer, map.hasLayer(layer)]));
      // Mantém todas as categorias de dados do mapa visíveis durante a navegação.
      for (const layer of camadasPontos) if (layer && !map.hasLayer(layer)) map.addLayer(layer);
    }

    /** mapa e gps — restaurar camadas do mapa apos navegacao. */
    function restaurarCamadasDoMapaAposNavegacao() {
      if (!map || !navigationMapLayersBeforeStart) return;
      for (const [layer, estavaVisivel] of navigationMapLayersBeforeStart) {
        if (estavaVisivel) map.addLayer(layer);
      }
      navigationMapLayersBeforeStart = null;
    }

    /** mapa e gps — mostrar percurso. Operações: ajusta a área visível do mapa. Elementos: #navigationHud. */
    function mostrarPercurso() {
      if (!routeLayer) return;
      acompanharPosicao = false;
      const hud = document.getElementById('navigationHud');
      map.fitBounds(routeLayer.getBounds(), {
        paddingTopLeft: [28, hud.getBoundingClientRect().bottom + 18],
        paddingBottomRight: [28, 75]
      });
    }

    /** Localiza o aparelho, tentando novamente com localização de rede se o GPS demorar. */
    /** mapa e gps — localizar minha posicao. Operações: pode exibir avisos. Elementos: #myLocationButton. */
    function localizarMinhaPosicao() {
      if (!navigator.geolocation) {
        aviso('Localização indisponível neste navegador. Confira o HTTPS e as permissões.', 'error');
        return;
      }
      const botao = document.getElementById('myLocationButton');
      if (botao.disabled) return;
      mapFollowEnabled = true;
      botao.disabled = true;
      botao.setAttribute('aria-busy', 'true');
      aviso('Buscando sua localização…', 'ok', 30000);
      /** mapa e gps — finalizar. */
      const finalizar = () => {
        botao.disabled = false;
        botao.removeAttribute('aria-busy');
      };
      /** mapa e gps — sucesso. Operações: pode exibir avisos. */
      const sucesso = posicao => {
        finalizar();
        const ponto = mostrarPosicaoGps(posicao);
        mapFollowEnabled = true;
        iniciarAcompanhamentoMapa();
        centralizarPosicao(ponto, Math.max(map.getZoom(), 16));
        aviso(posicao.coords.accuracy > 100 ? 'Localização aproximada encontrada. Aguardando maior precisão do GPS.' : 'Sua localização foi marcada no mapa.', 'ok');
      };
      /** mapa e gps — falha. */
      const falha = erro => {
        finalizar();
        avisoLocalizacaoComAcao(erro);
      };
      navigator.geolocation.getCurrentPosition(sucesso, erro => {
        if (erro.code === 1) return falha(erro);
        aviso('GPS demorando. Tentando localização pela rede…', 'ok', 20000);
        navigator.geolocation.getCurrentPosition(sucesso, falha,
          {enableHighAccuracy:false, maximumAge:0, timeout:15000});
      }, {enableHighAccuracy:true, maximumAge:0, timeout:15000});
    }

    /** mapa e gps — recentralizar mapa. */
    function recentralizarMapa() {
      acompanharPosicao = true;
      mapFollowEnabled = true;
      iniciarAcompanhamentoMapa();
      if (navigationMarker) {
        centralizarPosicao(navigationMarker.getLatLng(), 17);
      } else {
        localizarMinhaPosicao();
      }
    }
    