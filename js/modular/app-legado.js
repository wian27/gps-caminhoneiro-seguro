/* Gerado por montar.cjs. Edite fontes/ conforme MANUTENCAO.md. */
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

    /* AVISOS E TEMA */
/** Mostra uma mensagem na interface. Operações: atualiza o conteúdo da tela, agenda uma ação. Elementos: #notice. */
function aviso(texto, tipo = 'ok', duracaoMs = 5000) {
      const box = document.getElementById('notice');
      box.textContent = texto;
      box.className = `notice show ${tipo}`;

      clearTimeout(aviso.temporizador);
      aviso.temporizador = setTimeout(() => {
        box.classList.remove('show');
      }, duracaoMs);
    }

    /** avisos e tema — aviso localizacao com acao. Operações: pode exibir avisos, atualiza o conteúdo da tela, registra eventos, insere elementos na página. Elementos: #notice. */
    function avisoLocalizacaoComAcao(erro) {
      const semPermissao = erro?.code === 1;
      const bridge = window.AndroidNavigation;
      const metodo = semPermissao ? 'openAppLocationSettings' : 'openLocationSettings';
      const podeAbrirConfiguracao = bridge && typeof bridge[metodo] === 'function';
      const mensagem = semPermissao
        ? (podeAbrirConfiguracao
          ? 'O aplicativo precisa de permissão para acessar sua localização.'
          : 'O Chrome está bloqueando a localização deste site.')
        : erro?.code === 3
          ? 'O aparelho demorou para fornecer sua localização. Tente novamente em local aberto.'
          : 'Não foi possível obter sua posição. Confira o sinal e as permissões de localização.';
      aviso(mensagem, 'error', 30000);
      const notice = document.getElementById('notice');

      if (podeAbrirConfiguracao) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'notice-action';
        button.textContent = semPermissao ? 'Abrir permissões do app' : 'Ver configurações de localização';
        button.addEventListener('click', () => {
          try { bridge[metodo](); }
          catch (error) { console.warn('Não foi possível abrir as configurações de localização:', error); }
        }, {once:true});
        notice.appendChild(button);
        return;
      }

      if (semPermissao) {
        const instructions = document.createElement('p');
        instructions.textContent = 'No Chrome, clique no ícone à esquerda do endereço do site, abra Configurações do site, mude Localização para Permitir e recarregue a página. Confira também se a localização do notebook está ativada.';
        notice.appendChild(instructions);
      }
      {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'notice-action';
        button.textContent = 'Tentar novamente';
        button.addEventListener('click', localizarMinhaPosicao, {once:true});
        notice.appendChild(button);
      }
    }

    /** avisos e tema — solicitar localizacao ao abrir. Operações: pode exibir avisos. */
    async function solicitarLocalizacaoAoAbrir() {
      if (!navigator.geolocation) {
        aviso('Este navegador não disponibiliza localização. Ative o GPS e confira as permissões do site.', 'error', 15000);
        return;
      }

      if (navigator.permissions?.query) {
        try {
          const permissao = await navigator.permissions.query({name:'geolocation'});
          if (permissao.state === 'denied') {
            avisoLocalizacaoComAcao({code:1});
            return;
          }
        } catch (error) {
          console.debug('Não foi possível consultar a permissão de localização:', error.name || error.message);
        }
      }

      // No estado "prompt", esta chamada faz o navegador apresentar o pedido de permissão.
      localizarMinhaPosicao();
    }

    /** Verifica se a página está no aplicativo Android. */
    function isNativeAndroidApp() {
      try { return window.AndroidNavigation?.isNativeAndroidApp?.() === true; }
      catch { return false; }
    }

    /** avisos e tema — sincronizar bloqueio de tela. Operações: registra eventos. */
    async function sincronizarBloqueioDeTela() {
      if (isNativeAndroidApp()) return;
      if (document.visibilityState !== 'visible') {
        const bloqueio = browserScreenWakeLock;
        browserScreenWakeLock = null;
        try { await bloqueio?.release(); } catch {}
        return;
      }
      if (!navigator.wakeLock?.request || browserScreenWakeLock) return;
      try {
        const bloqueio = await navigator.wakeLock.request('screen');
        browserScreenWakeLock = bloqueio;
        bloqueio.addEventListener('release', () => {
          if (browserScreenWakeLock === bloqueio) browserScreenWakeLock = null;
        }, {once:true});
      } catch (error) {
        console.debug('O navegador não permitiu manter a tela acesa:', error.name || error.message);
      }
    }

    /** avisos e tema — idioma do telefone. */
    function idiomaDoTelefone() {
      const raw = navigator.languages?.[0] || navigator.language || 'pt-BR';
      const normalized = String(raw).toLowerCase();
      if (normalized.startsWith('pt')) return 'pt';
      if (normalized.startsWith('es')) return 'es';
      return 'en';
    }

    /** avisos e tema — mensagem erro usuario. */
    function mensagemErroUsuario(error, contexto = 'login') {
      const idioma = idiomaDoTelefone();
      const mensagens = {
        pt: {
          'auth/invalid-credential': 'E-mail ou senha incorretos. Confira os dados e tente novamente.',
          'auth/wrong-password': 'Senha incorreta. Confira e tente novamente.',
          'auth/user-not-found': 'Não encontramos uma conta com esse e-mail.',
          'auth/user-disabled': 'Esta conta está desativada. Entre em contato com o suporte.',
          'auth/invalid-email': 'Digite um endereço de e-mail válido.',
          'auth/email-already-in-use': 'Este e-mail já está cadastrado. Tente entrar na sua conta.',
          'auth/weak-password': 'A senha é muito fraca. Escolha uma senha mais segura.',
          'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
          'auth/network-request-failed': 'Sem conexão. Verifique a internet e tente novamente.',
          'auth/operation-not-allowed': 'Este método de acesso ainda não está ativado.',
          'auth/unauthorized-domain': 'Este endereço do aplicativo ainda não está autorizado no Firebase.',
          'auth/popup-blocked': 'O navegador bloqueou a janela de acesso. Permita pop-ups e tente novamente.',
          'auth/popup-closed-by-user': 'A janela de acesso foi fechada antes da conclusão.',
          'auth/account-exists-with-different-credential': 'Já existe uma conta com este e-mail. Entre pelo método usado no cadastro.',
          'route-error': 'Não foi possível calcular a rota. Confira a conexão e tente novamente.',
          'storage-error': 'Não foi possível salvar a rota offline. Libere espaço no navegador e tente novamente.'
        },
        en: {
          'auth/invalid-credential': 'The email or password is incorrect. Check your details and try again.',
          'auth/wrong-password': 'The password is incorrect. Check it and try again.',
          'auth/user-not-found': 'We could not find an account with this email.',
          'auth/user-disabled': 'This account is disabled. Contact support.',
          'auth/invalid-email': 'Enter a valid email address.',
          'auth/email-already-in-use': 'This email is already registered. Try signing in.',
          'auth/weak-password': 'This password is too weak. Choose a stronger password.',
          'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
          'auth/network-request-failed': 'No connection. Check your internet and try again.',
          'auth/operation-not-allowed': 'This sign-in method is not enabled yet.',
          'auth/unauthorized-domain': 'This app domain is not authorized in Firebase yet.',
          'auth/popup-blocked': 'The browser blocked the sign-in window. Allow pop-ups and try again.',
          'auth/popup-closed-by-user': 'The sign-in window was closed before completion.',
          'auth/account-exists-with-different-credential': 'An account already exists with this email. Sign in using the method used when you registered.',
          'route-error': 'Could not calculate the route. Check your connection and try again.',
          'storage-error': 'Could not save the offline route. Free up browser storage and try again.'
        },
        es: {
          'auth/invalid-credential': 'El correo o la contraseña no son correctos. Revise los datos e inténtelo de nuevo.',
          'auth/wrong-password': 'La contraseña no es correcta. Revísela e inténtelo de nuevo.',
          'auth/user-not-found': 'No encontramos una cuenta con este correo.',
          'auth/user-disabled': 'Esta cuenta está desactivada. Contacte con soporte.',
          'auth/invalid-email': 'Escriba una dirección de correo válida.',
          'auth/email-already-in-use': 'Este correo ya está registrado. Intente iniciar sesión.',
          'auth/weak-password': 'La contraseña es demasiado débil. Elija una más segura.',
          'auth/too-many-requests': 'Demasiados intentos. Espere unos minutos e inténtelo de nuevo.',
          'auth/network-request-failed': 'No hay conexión. Compruebe internet e inténtelo de nuevo.',
          'auth/operation-not-allowed': 'Este método de acceso aún no está activado.',
          'auth/unauthorized-domain': 'Este dominio de la aplicación aún no está autorizado en Firebase.',
          'auth/popup-blocked': 'El navegador bloqueó la ventana de acceso. Permita las ventanas emergentes e inténtelo de nuevo.',
          'auth/popup-closed-by-user': 'La ventana de acceso se cerró antes de completar el proceso.',
          'auth/account-exists-with-different-credential': 'Ya existe una cuenta con este correo. Inicie sesión con el método utilizado al registrarse.',
          'route-error': 'No fue posible calcular la ruta. Compruebe la conexión e inténtelo de nuevo.',
          'storage-error': 'No fue posible guardar la ruta sin conexión. Libere espacio en el navegador e inténtelo de nuevo.'
        }
      };
      const catalogo = mensagens[idioma] || mensagens.en;
      const fallback = idioma === 'pt'
        ? (contexto === 'route' ? 'Não foi possível calcular a rota. Confira a conexão e tente novamente.' : contexto === 'storage' ? 'Não foi possível salvar a rota offline. Libere espaço no navegador e tente novamente.' : contexto === 'google' ? 'Não foi possível entrar com o Google. Tente novamente.' : contexto === 'reset' ? 'Não foi possível enviar o link de recuperação. Confira o e-mail e tente novamente.' : contexto === 'signup' ? 'Não foi possível criar a conta. Confira os dados e tente novamente.' : 'Não foi possível entrar. Confira seus dados e tente novamente.')
        : idioma === 'es'
          ? (contexto === 'route' ? 'No fue posible calcular la ruta. Compruebe la conexión e inténtelo de nuevo.' : contexto === 'storage' ? 'No fue posible guardar la ruta sin conexión. Libere espacio en el navegador e inténtelo de nuevo.' : contexto === 'google' ? 'No fue posible iniciar sesión con Google. Inténtelo de nuevo.' : contexto === 'reset' ? 'No fue posible enviar el enlace de recuperación. Revise el correo e inténtelo de nuevo.' : contexto === 'signup' ? 'No fue posible crear la cuenta. Revise los datos e inténtelo de nuevo.' : 'No fue posible iniciar sesión. Revise sus datos e inténtelo de nuevo.')
          : (contexto === 'route' ? 'Could not calculate the route. Check your connection and try again.' : contexto === 'storage' ? 'Could not save the offline route. Free up browser storage and try again.' : contexto === 'google' ? 'Could not sign in with Google. Please try again.' : contexto === 'reset' ? 'Could not send the recovery link. Check the email and try again.' : contexto === 'signup' ? 'Could not create the account. Check your details and try again.' : 'Could not sign in. Check your details and try again.');
      return catalogo[error?.code] || fallback;
    }

    let themePreference = localStorage.getItem('gpsThemePreference') || 'auto';
    const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');

    /** avisos e tema — aplicar tema. Operações: atualiza o conteúdo da tela. Elementos: #themeMenuButton. */
    function aplicarTema() {
      const tema = themePreference === 'auto' ? (systemDarkQuery.matches ? 'dark' : 'light') : themePreference;
      document.documentElement.dataset.theme = tema;
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) metaTheme.content = tema === 'dark' ? '#101815' : '#146c43';
      const button = document.getElementById('themeMenuButton');
      if (button) button.textContent = themePreference === 'auto' ? '🌗 Tema: automático' : themePreference === 'dark' ? '🌙 Tema: escuro' : '☀️ Tema: claro';
    }

    /** avisos e tema — alternar tema. Operações: grava dados locais. */
    function alternarTema() {
      themePreference = themePreference === 'auto' ? 'light' : themePreference === 'light' ? 'dark' : 'auto';
      localStorage.setItem('gpsThemePreference', themePreference);
      aplicarTema();
    }

    systemDarkQuery.addEventListener?.('change', () => {
      if (themePreference === 'auto') aplicarTema();
    });

    /* VOZ E NOTIFICACOES */
/** voz e notificacoes — atualizar botao voz. Operações: atualiza o conteúdo da tela. Elementos: #voiceButton. */
function atualizarBotaoVoz() {
      const botao = document.getElementById('voiceButton');

      if (!botao) return;

      if (vozAtiva) {
        botao.textContent = '🔊 Voz ativa';
        botao.classList.remove('voice-off');
      } else {
        botao.textContent = '🔇 Voz desativada';
        botao.classList.add('voice-off');
      }
    }

    /** voz e notificacoes — alternar voz. Operações: grava dados locais, pode exibir avisos. */
    function alternarVoz() {
      vozAtiva = !vozAtiva;
      localStorage.setItem('voiceEnabled', vozAtiva ? 'true' : 'false');

      if (!vozAtiva) {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        try { window.AndroidNavigation?.stopSpeech?.(); } catch {}

        aviso('Comandos por voz desativados.', 'warn');
      } else {
        aviso('Comandos por voz ativados.', 'ok');
        falar('Comandos por voz ativados.', true);
        exibirBasesNaNavegacao();
      }

      atualizarBotaoVoz();
    }

    /** Reproduz a instrução de navegação por voz. */
    function falar(texto, prioridade = false) {
      if (!vozAtiva) return;

      const agora = Date.now();
      if (!prioridade && texto === ultimaMensagemVoz && agora - ultimoAvisoVozEm < 12000) return;

      const android = window.AndroidNavigation;
      const falaNativaDisponivel = isNativeAndroidApp()
        && typeof android?.speakGuidance === 'function'
        && android.isSpeechAvailable?.() === true;

      if (prioridade) {
        try { android?.stopSpeech?.(); } catch {}
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      }

      if (falaNativaDisponivel) {
        android.speakGuidance(String(texto));
        ultimaMensagemVoz = texto;
        ultimoAvisoVozEm = agora;
        return;
      }

      if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
      const mensagem = new SpeechSynthesisUtterance(texto);
      mensagem.lang = 'pt-BR';
      mensagem.rate = 1;
      mensagem.pitch = 1;
      mensagem.volume = 1;
      window.speechSynthesis.speak(mensagem);
      ultimaMensagemVoz = texto;
      ultimoAvisoVozEm = agora;
    }

    /** voz e notificacoes — preferencias alertas. Operações: lê dados locais. */
    function preferenciasAlertas() {
      const profile = obterPerfilCaminhao();
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem('gpsAlertSettings') || '{}') || {}; } catch {}
      return { enabled:true, background:true, radar:true, speed_bump:true, policia:true, restriction:true, balanca:true,
        volumes:[25,55,85], ...saved,
        audio:profile.radar_audio_enabled !== false,
        distance:Number(profile.radar_warning_distance_m) || 1000 };
    }
    /** voz e notificacoes — alerta habilitado. */
    function alertaHabilitado(tipo) {
      const p = preferenciasAlertas();
      return p.enabled && p[tipo] !== false && (!document.hidden || p.background);
    }
    /** voz e notificacoes — distancias toque radar. */
    function distanciasToqueRadar(distance) {
      return [distance, Math.round(distance * .5), Math.round(distance * .2)];
    }
    /** voz e notificacoes — atualizar indicadores som. Operações: atualiza o conteúdo da tela. Elementos: #settingsRadarDistance. */
    function atualizarIndicadoresSom() {
      const distance = Number(document.getElementById('settingsRadarDistance').value) || 1000;
      distanciasToqueRadar(distance).forEach((d,i) => {
        document.getElementById('settingsLevelDistance'+i).textContent = d+' m';
        document.getElementById('settingsLevelValue'+i).textContent = document.getElementById('settingsLevel'+i).value+'%';
      });
    }
    /** voz e notificacoes — carregar preferencias alertas. Elementos: #settingsRadarDistance, #settingsVoice. */
    function carregarPreferenciasAlertas() {
      const p = preferenciasAlertas();
      for (const [id,key] of Object.entries({settingsAlerts:'enabled',settingsBackground:'background',settingsRadar:'radar',settingsBump:'speed_bump',settingsPolice:'policia',settingsRestriction:'restriction',settingsWeigh:'balanca',settingsRadarAudio:'audio'})) {
        document.getElementById(id).checked = p[key] !== false;
      }
      document.getElementById('settingsRadarDistance').value = String(p.distance);
      p.volumes.forEach((v,i) => { document.getElementById('settingsLevel'+i).value = v; });
      document.getElementById('settingsVoice').checked = vozAtiva;
      atualizarIndicadoresSom();
      atualizarBotaoNotificacoesNavegacao();
    }
    /** voz e notificacoes — salvar preferencias alertas. Operações: grava dados locais, atualiza o conteúdo da tela, lê dados locais. Elementos: #settingsRadarDistance, #settingsSavedStatus. */
    function salvarPreferenciasAlertas() {
      /** voz e notificacoes — checked. */
      const checked = id => document.getElementById(id).checked;
      const p = {enabled:checked('settingsAlerts'),background:checked('settingsBackground'),
        radar:checked('settingsRadar'),speed_bump:checked('settingsBump'),policia:checked('settingsPolice'),restriction:checked('settingsRestriction'),balanca:checked('settingsWeigh'),
        volumes:[0,1,2].map(i => Number(document.getElementById('settingsLevel'+i).value))};
      localStorage.setItem('gpsAlertSettings', JSON.stringify(p));
      const profile = obterPerfilCaminhao();
      profile.radar_audio_enabled = checked('settingsRadarAudio');
      profile.radar_warning_distance_m = Number(document.getElementById('settingsRadarDistance').value) || 1000;
      localStorage.setItem('truckProfile', JSON.stringify(profile));
      carregarPerfilCaminhao();
      atualizarIndicadoresSom();
      document.getElementById('settingsSavedStatus').textContent = 'Preferências salvas neste aparelho.';
      if (p.enabled && p.background && window.AndroidNavigation?.startSafetyMonitoring) {
        if (localStorage.getItem('gpsSafetyBackgroundConsent') !== 'yes') {
          localStorage.removeItem('gpsSafetyBackgroundConsent');
          confirmarMonitoramentoSegundoPlano();
          carregarPreferenciasAlertas();
        }
      }
      if (document.body.classList.contains('navigation-mode')) iniciarServicoNativoDeNavegacao();
      else { if (p.enabled) iniciarAcompanhamentoMapa(); sincronizarMonitoramentoNativo(true); }
      if (currentUser && db) void db.collection('vehicle_profiles').doc(currentUser.uid).set({
        radar_audio_enabled:profile.radar_audio_enabled, radar_warning_distance_m:profile.radar_warning_distance_m
      }, {merge:true}).catch(() => {});
    }
    /** voz e notificacoes — usa alertas nativos. */
    function usaAlertasNativos() {
      return preferenciasAlertas().background && (document.body.classList.contains('navigation-mode')
        ? typeof window.AndroidNavigation?.openNotificationSettings === 'function'
        : monitoramentoNativoAtivo && window.AndroidNavigation?.notificationsEnabled?.() !== false);
    }
    /** voz e notificacoes — atualizar botao notificacoes navegacao. Operações: atualiza o conteúdo da tela. Elementos: #navigationNotificationsButton, #settingsPermissionStatus. */
    function atualizarBotaoNotificacoesNavegacao() {
      const botao = document.getElementById('navigationNotificationsButton');
      if (botao) { botao.disabled = false; botao.textContent = '⚙️ Configurações'; }
      const status = document.getElementById('settingsPermissionStatus');
      if (!status) return;
      if (typeof window.AndroidNavigation?.notificationsEnabled === 'function') {
        status.textContent = window.AndroidNavigation.notificationsEnabled() ? 'Notificações permitidas pelo Android.' : 'Notificações bloqueadas pelo Android.';
      } else if (window.AndroidNavigation) {
        status.textContent = 'Atualize o APK para controlar os avisos em segundo plano.';
      } else {
        status.textContent = ('Notification' in window && Notification.permission === 'granted')
          ? 'Notificações permitidas no navegador. Avisos com o app fechado exigem o APK Android.'
          : 'Permita notificações no navegador. Avisos com o app fechado exigem o APK Android.';
      }
    }
    /** voz e notificacoes — ativar notificacoes navegacao. Operações: pode exibir avisos. */
    async function ativarNotificacoesNavegacao() {
      if (typeof window.AndroidNavigation?.openNotificationSettings === 'function') {
        window.AndroidNavigation.openNotificationSettings(); return;
      }
      if (!('Notification' in window)) { aviso('Notificações indisponíveis neste navegador.', 'warn'); return; }
      try { if (Notification.permission === 'default') await Notification.requestPermission();
        if (Notification.permission !== 'granted') aviso('Permita notificações nas configurações do aparelho.', 'warn');
      } catch { aviso('Não foi possível solicitar a permissão.', 'warn'); }
      atualizarBotaoNotificacoesNavegacao();
    }

    /** voz e notificacoes — notificar alerta navegacao. */
    async function notificarAlertaNavegacao(titulo, corpo, tag = 'gps-navigation-alert', renotify = false) {
      if (usaAlertasNativos() || document.hidden) return;
      if (typeof window.AndroidNavigation?.showRoadAlert === 'function') {
        window.AndroidNavigation.showRoadAlert(titulo, corpo, tag, tag.startsWith('gps-road-alert-')); return;
      }
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      const opcoes = {
        body: corpo,
        icon: './icons/icon-192.png',
        badge: './icons/icon-192.png',
        tag,
        renotify,
        data: {url: './'}
      };
      try {
        if ('serviceWorker' in navigator) {
          const registration = await navigator.serviceWorker.ready;
          await registration.showNotification(titulo, opcoes);
        } else {
          new Notification(titulo, opcoes);
        }
      } catch (error) {
        console.warn('Não foi possível mostrar a notificação:', error);
      }
    }

    /* RADAR E MONITORAMENTO */
/** radar e monitoramento — distancia entre pontos. */
function distanciaEntrePontos(lat1, lon1, lat2, lon2) {
      const raioTerra = 6371000;
      const lat1Rad = lat1 * Math.PI / 180;
      const lat2Rad = lat2 * Math.PI / 180;
      const diferencaLat = (lat2 - lat1) * Math.PI / 180;
      const diferencaLon = (lon2 - lon1) * Math.PI / 180;

      const a =
        Math.sin(diferencaLat / 2) * Math.sin(diferencaLat / 2) +
        Math.cos(lat1Rad) *
        Math.cos(lat2Rad) *
        Math.sin(diferencaLon / 2) *
        Math.sin(diferencaLon / 2);

      return raioTerra * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
    }

    document.addEventListener('pointerdown', () => prepararAudioRadar(), {once:true, passive:true});

    /** radar e monitoramento — preparar audio radar. */
    function prepararAudioRadar() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      try {
        if (!radarAudioContext) radarAudioContext = new AudioContextClass();
        if (radarAudioContext.state === 'suspended') void radarAudioContext.resume();
      } catch (error) {
        console.warn('Áudio de alerta de radar indisponível:', error);
      }
    }

    /** radar e monitoramento — tocar toque radar. */
    function tocarToqueRadar(level, volume) {
      if (!volume || !radarAudioContext || radarAudioContext.state !== 'running') return;
      const melodies = [[523,659,784],[659,784,988],[784,988,1175,988]];
      const now = radarAudioContext.currentTime;
      melodies[level].forEach((frequency,i) => {
        const osc = radarAudioContext.createOscillator();
        const gain = radarAudioContext.createGain();
        const start = now + i*.19;
        osc.type = 'sine'; osc.frequency.value = frequency;
        gain.gain.setValueAtTime(.0001,start);
        gain.gain.exponentialRampToValueAtTime(Math.max(.001,volume/100*.24),start+.025);
        gain.gain.exponentialRampToValueAtTime(.0001,start+.26);
        osc.connect(gain); gain.connect(radarAudioContext.destination);
        osc.start(start); osc.stop(start+.27);
      });
    }
    /** radar e monitoramento — testar toque radar. */
    async function testarToqueRadar(level) {
      prepararAudioRadar();
      try { await radarAudioContext?.resume(); } catch {}
      tocarToqueRadar(level, Number(document.getElementById('settingsLevel'+level).value));
    }

    /** radar e monitoramento — rumo entre pontos. */
    function rumoEntrePontos(lat1, lon1, lat2, lon2) {
      const lat1Rad = lat1 * Math.PI / 180;
      const lat2Rad = lat2 * Math.PI / 180;
      const deltaLon = (lon2 - lon1) * Math.PI / 180;
      const y = Math.sin(deltaLon) * Math.cos(lat2Rad);
      const x = Math.cos(lat1Rad) * Math.sin(lat2Rad) -
        Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(deltaLon);
      return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    }

    let monitoramentoNativoAtivo = false;
    let ultimoEnvioMonitoramentoEm = 0;
    let ultimoEnvioMonitoramento = null;
    let ultimoPontoDirecao = null;
    let rumoMonitoramento = null;
    const avisosSemRota = new Map();

    /** radar e monitoramento — confirmar monitoramento segundo plano. Operações: lê dados locais, grava dados locais. */
    function confirmarMonitoramentoSegundoPlano() {
      if (!window.AndroidNavigation?.startSafetyMonitoring || !preferenciasAlertas().background ||
          localStorage.getItem('gpsSafetyBackgroundConsent') !== null) return;
      const consentiu = window.confirm('Ativar monitoramento de segurança em segundo plano? O GPS usa a localização precisa mesmo com a tela apagada ou outro aplicativo aberto para avisar sobre riscos na estrada, sem iniciar uma rota. Você pode desativar em Configurações ou na notificação permanente.');
      localStorage.setItem('gpsSafetyBackgroundConsent', consentiu ? 'yes' : 'no');
      if (!consentiu) {
        const p = preferenciasAlertas(); p.background = false;
        localStorage.setItem('gpsAlertSettings', JSON.stringify(p));
      }
    }
    /** radar e monitoramento — parar monitoramento seguranca. Operações: grava dados locais, pode exibir avisos. */
    function pararMonitoramentoSeguranca() {
      const p = preferenciasAlertas(); p.enabled = false;
      localStorage.setItem('gpsAlertSettings', JSON.stringify(p));
      monitoramentoNativoAtivo = false; ultimoEnvioMonitoramento = null;
      window.AndroidNavigation?.stopNavigation?.();
      carregarPreferenciasAlertas();
      aviso('Monitoramento desativado. Reative em Configurações.');
    }
    /** radar e monitoramento — sincronizar monitoramento nativo. Operações: lê dados locais. */
    function sincronizarMonitoramentoNativo(forcar = false) {
      if (document.body.classList.contains('navigation-mode') || !window.AndroidNavigation?.startSafetyMonitoring) return;
      const p = preferenciasAlertas();
      if (!p.enabled || !p.background || localStorage.getItem('gpsSafetyBackgroundConsent') !== 'yes') {
        if (monitoramentoNativoAtivo) window.AndroidNavigation?.stopNavigation?.();
        monitoramentoNativoAtivo = false; ultimoEnvioMonitoramento = null; return;
      }
      const c = ultimaPosicaoGps?.coords;
      // Start the native foreground service as soon as the APK is visible and the
      // driver has enabled background monitoring. Do not wait for the WebView's
      // geolocation watch: Android's service owns its own GPS updates and must be
      // able to keep working after the WebView is minimized or throttled.
      if (document.hidden) return;
      const now = Date.now();
      const hasWebPosition = c && Number.isFinite(c.latitude) && Number.isFinite(c.longitude);
      if (!forcar && monitoramentoNativoAtivo && now - ultimoEnvioMonitoramentoEm < 120000 &&
          (!hasWebPosition || !ultimoEnvioMonitoramento ||
            distanciaEntrePontos(c.latitude,c.longitude,...ultimoEnvioMonitoramento) < 5000)) return;
      ultimoEnvioMonitoramento = hasWebPosition ? [c.latitude,c.longitude] : null;
      ultimoEnvioMonitoramentoEm = now;
      iniciarServicoNativoDeNavegacao();
      monitoramentoNativoAtivo = true;
    }
    /** radar e monitoramento — pontos policiais monitoramento. */
    function pontosPoliciaisMonitoramento() {
      const bases = policeBaseRows
        .filter(row => ['official','verified','admin_verified'].includes(String(row.verification_status || '').toLowerCase()))
        .map(row => ({id:'base-'+row.id,point:restrictionCoordinates(row),name:row.name || 'Base policial',
          city:[row.city,row.state_code].filter(Boolean).join(' - '),type:'police_base'}));
      const agora = Date.now();
      const relatos = communityRoadReports.filter(row => row.kind === 'policia' && horarioDoRelato(row) >= agora-PENDING_REPORT_MAX_AGE)
        .map(row => ({id:'relato-'+row.id,point:restrictionCoordinates(row),name:'Fiscalização policial informada',
          type:'police_report',timestamp:horarioDoRelato(row),validUntil:horarioDoRelato(row)+PENDING_REPORT_MAX_AGE}));
      return [...bases,...relatos].filter(row => row.point?.every(Number.isFinite));
    }
    /** radar e monitoramento — direcao monitoramento. */
    function direcaoMonitoramento(posicao) {
      const c = posicao.coords, agora = Number(posicao.timestamp) || Date.now();
      if (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude) || c.accuracy > 80) return null;
      const anterior = ultimoPontoDirecao;
      if (!anterior || agora-anterior.time > 60000) {
        ultimoPontoDirecao = {lat:c.latitude,lng:c.longitude,time:agora};
        rumoMonitoramento = null;
      } else {
        const d = distanciaEntrePontos(anterior.lat,anterior.lng,c.latitude,c.longitude);
        if (d >= Math.max(35,c.accuracy || 0) && agora > anterior.time) {
          const v = d / ((agora-anterior.time)/1000);
          rumoMonitoramento = v >= 2.2 ? rumoEntrePontos(anterior.lat,anterior.lng,c.latitude,c.longitude) : null;
          ultimoPontoDirecao = {lat:c.latitude,lng:c.longitude,time:agora};
        }
      }
      if (Number.isFinite(c.speed) && c.speed < 2.2) return null;
      if (Number.isFinite(c.heading) && Number.isFinite(c.speed) && c.speed >= 2.2) return c.heading;
      return agora-(ultimoPontoDirecao?.time || 0) <= 20000 ? rumoMonitoramento : null;
    }
    /** radar e monitoramento — verificar policia sem rota. Operações: pode exibir avisos. */
    function verificarPoliciaSemRota(posicao, rumo) {
      const c = posicao.coords;
      if (!alertaHabilitado('policia') || rumo === null || usaAlertasNativos()) return;
      const candidatos = pontosPoliciaisMonitoramento().map(row => {
        const d = distanciaEntrePontos(c.latitude,c.longitude,...row.point);
        const a = Math.abs(((rumoEntrePontos(c.latitude,c.longitude,...row.point)-rumo+540)%360)-180);
        return {...row,d,a};
      });
      for (const row of candidatos) if (row.d > 15000) avisosSemRota.delete(row.id);
      for (const [id,ts] of avisosSemRota) if (Date.now()-ts > 6*3600000) avisosSemRota.delete(id);
      const proximo = candidatos.filter(row => row.d >= 150 && row.d <= 10000 && row.a <= 25 &&
        row.d*Math.sin(row.a*Math.PI/180) <= 1000 && !avisosSemRota.has(row.id)).sort((a,b)=>a.d-b.d)[0];
      if (!proximo) return;
      avisosSemRota.set(proximo.id,Date.now());
      const km = Math.max(0.1,Math.round(proximo.d/100)/10).toLocaleString('pt-BR');
      const titulo = proximo.type === 'police_base' ? 'Base policial próxima' : 'Fiscalização policial informada';
      const local = proximo.city ? proximo.city : proximo.name;
      const mensagem = local + ', aproximadamente '+km+' km no sentido do deslocamento.';
      if (!document.hidden) { falar(titulo+'. '+mensagem); aviso(titulo+' · '+mensagem,'warn',10000); }
      void notificarAlertaNavegacao(titulo,mensagem,'gps-safety-'+proximo.id);
    }
    /** radar e monitoramento — verificar monitoramento seguranca. */
    function verificarMonitoramentoSeguranca(posicao) {
      if (!preferenciasAlertas().enabled) return;
      confirmarMonitoramentoSegundoPlano();
      sincronizarMonitoramentoNativo();
      const rumo = direcaoMonitoramento(posicao);
      if (rumo === null) return;
      const coords = posicao.coords;
      verificarAlertasRadar({coords:{latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,
        speed:Number.isFinite(coords.speed)?coords.speed:3,heading:rumo}});
      verificarPoliciaSemRota(posicao,rumo);
    }
    /** radar e monitoramento — verificar alertas radar. Operações: pode exibir avisos, atualiza o conteúdo da tela. Elementos: #navigationInfo. */
    function verificarAlertasRadar(posicao) {
      const coords = posicao.coords;
      const latitude = Number(coords.latitude);
      const longitude = Number(coords.longitude);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Number(coords.accuracy) > 200) return;

      const perfil = obterPerfilCaminhao();
      const limiteCaminhao = Number(perfil.speed_limit_kmh) || null;
      const distAviso = Number(perfil.radar_warning_distance_m) || 1000;
      const velocidadeKmh = Number.isFinite(coords.speed) ? coords.speed * 3.6 : null;
      const agora = Date.now();
      const candidatos = [
        ...fixedRoadAlertRows.map(row => ({...row, alert_origin: 'admin'})),
        ...communityRadarReports.map(row => ({...row, alert_origin: 'community'}))
      ];
      const alertasPorPonto = new Map();

      for (const item of candidatos) {
        const tipo = tipoAlertaFixo(item);
        if (!tipo || !alertaHabilitado(tipo)) continue;
        if (item.alert_origin === 'community' && (!horarioDoRelato(item) || agora - horarioDoRelato(item) > PENDING_REPORT_MAX_AGE)) continue;
        if (item.alert_origin === 'admin') {
          if (!['official', 'verified', 'admin_verified'].includes(String(item.verification_status || '').toLowerCase())) continue;
          if (item.valid_from && Date.parse(item.valid_from) > agora) continue;
          if (item.valid_until && Date.parse(item.valid_until) <= agora) continue;
        }
        const ponto = restrictionCoordinates(item);
        if (!ponto) continue;
        const chave = tipo + ':' + Math.round(ponto[0] * 10000) + ':' + Math.round(ponto[1] * 10000);
        const anterior = alertasPorPonto.get(chave);
        if (!anterior || item.alert_origin === 'admin') alertasPorPonto.set(chave, {...item, _alertType: tipo, _alertKey: chave});
      }

      for (const alerta of alertasPorPonto.values()) {
        const tipo = alerta._alertType;
        const ponto = restrictionCoordinates(alerta);
        const alertaLat = ponto[0];
        const alertaLng = ponto[1];
        const id = alerta._alertKey;
        const distancia = distanciaEntrePontos(latitude, longitude, alertaLat, alertaLng);
        const limiteDistanciaAlerta = tipo === 'radar' ? 1500 : distAviso;

        if (distancia > limiteDistanciaAlerta + 250 || distancia < 15) {
          if (distancia > limiteDistanciaAlerta + 250) radarAlertStates.delete(id);
          continue;
        }

        if (Number.isFinite(coords.heading) && (velocidadeKmh || 0) > 8) {
          const rumoAlerta = rumoEntrePontos(latitude, longitude, alertaLat, alertaLng);
          const diferencaRumo = Math.abs(((rumoAlerta - coords.heading + 540) % 360) - 180);
          if (diferencaRumo > 85) {
            continue;
          }
        }
        if (distancia > limiteDistanciaAlerta) continue;

        let estado = radarAlertStates.get(id);
        if (!estado) {
          estado = {avisado: false, nivel: -1, voz1500m: false, ultimoToquePersistenteEm: 0};
          radarAlertStates.set(id, estado);
        }

        const limitePonto = Number(alerta.speed_limit_kmh) || null;
        const limiteAlerta = limiteCaminhao && limitePonto
          ? Math.min(limiteCaminhao, limitePonto)
          : (limiteCaminhao || limitePonto);
        const origemLimite = limiteAlerta == null
          ? ''
          : limiteCaminhao && limiteAlerta === limiteCaminhao
            ? 'configurada no perfil do caminhão'
            : tipo === 'radar'
              ? 'cadastrada para este radar'
              : 'recomendada para esta lombada';
        const nomeAlerta = tipo === 'radar'
          ? (alerta.alert_origin === 'admin' ? 'Radar fixo' : 'Radar comunitário')
          : 'Lombada ou quebra-molas';

        if (!estado.avisado) {
          estado.avisado = true;
          const distanciaRedonda = Math.max(50, Math.round(distancia / 50) * 50);
          const limiteTexto = limiteAlerta
            ? 'Referência de alerta: ' + limiteAlerta + ' quilômetros por hora, ' + origemLimite + '.'
            : tipo === 'speed_bump'
              ? 'Reduza a velocidade ao se aproximar.'
              : 'O limite de velocidade deste radar não foi informado.';
          if (tipo !== 'radar' && !document.hidden) {
            if (document.body.classList.contains('navigation-mode') || !usaAlertasNativos()) falar(nomeAlerta + ' a ' + distanciaRedonda + ' metros. ' + limiteTexto);
            if (!document.body.classList.contains('navigation-mode')) aviso(nomeAlerta+' a '+distanciaRedonda+' m. '+limiteTexto,'warn',10000);
          }
          if (tipo !== 'radar' || document.hidden) {
            notificarAlertaNavegacao(
              nomeAlerta + ' à frente',
              distanciaRedonda + ' m' + (limiteAlerta ? ' · referência ' + limiteAlerta + ' km/h' : ' · reduza a velocidade'),
              'gps-road-alert-' + id
            );
          }
          if (document.body.classList.contains('navigation-mode')) {
            document.getElementById('navigationInfo').textContent =
              nomeAlerta + ' a ' + distanciaRedonda + ' m' + (limiteAlerta ? ' · referência ' + limiteAlerta + ' km/h' : '');
          }
        }

        const prefs = preferenciasAlertas();
        const usaServicoNativo = usaAlertasNativos();

        if (tipo === 'radar' && distancia <= 1500 && !estado.voz1500m) {
          estado.voz1500m = true;
          const limiteFalado = limiteAlerta
            ? 'Velocidade de referência: ' + limiteAlerta + ' quilômetros por hora.'
            : 'O limite informado para este radar não está disponível.';
          if (!document.hidden && vozAtiva && !usaServicoNativo) {
            falar(nomeAlerta + ' a aproximadamente 1.500 metros. ' + limiteFalado, true);
          }
        }

        if (tipo === 'radar') {
          if (distancia <= 500 && distancia >= 15 && !document.hidden && prefs.audio && !usaServicoNativo) {
            const ultimoToque = Number(estado.ultimoToquePersistenteEm) || 0;
            if (agora - ultimoToque >= 2500) {
              tocarToqueRadar(2, prefs.volumes[2]);
              estado.ultimoToquePersistenteEm = agora;
            }
          } else if (distancia > 500) {
            estado.ultimoToquePersistenteEm = 0;
          }
        } else {
          const thresholds = distanciasToqueRadar(distAviso);
          const nivel = distancia <= thresholds[2] ? 2 : distancia <= thresholds[1] ? 1 : distancia <= thresholds[0] ? 0 : -1;
          if (nivel > estado.nivel) {
            estado.nivel = nivel;
            if (prefs.audio && !document.hidden && !usaServicoNativo) tocarToqueRadar(nivel, prefs.volumes[nivel]);
          }
        }
      }
    }

    /** radar e monitoramento — iniciar servico nativo de navegacao. Operações: pode exibir avisos. */
    function iniciarServicoNativoDeNavegacao() {
      if (!window.AndroidNavigation?.startNavigation) return;
      const agora = Date.now();
      const candidates = [
        ...fixedRoadAlertRows
          .filter(row => ['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase()))
          .map(row => ({...row, alert_origin: 'admin'})),
        ...communityRadarReports.map(row => ({...row, alert_origin: 'community'}))
      ];
      const emViagem = document.body.classList.contains('navigation-mode');
      const local = ultimaPosicaoGps?.coords;
      if (!emViagem && local) candidates.sort((a,b) => {
        const pa=restrictionCoordinates(a),pb=restrictionCoordinates(b);
        return (pa?distanciaEntrePontos(local.latitude,local.longitude,...pa):Infinity) -
          (pb?distanciaEntrePontos(local.latitude,local.longitude,...pb):Infinity);
      });
      const alerts = [];
      const seen = new Set();
      for (const row of candidates) {
        const type = tipoAlertaFixo(row);
        const point = restrictionCoordinates(row);
        if (!type || !point || !alertaHabilitado(type)) continue;
        if (row.valid_from && Date.parse(row.valid_from) > agora) continue;
        if (row.valid_until && Date.parse(row.valid_until) <= agora) continue;
        let expiration = row.valid_until instanceof Date ? row.valid_until.getTime() : (Date.parse(row.valid_until || '') || null);
        if (row.alert_origin === 'community') {
          const createdAt = horarioDoRelato(row);
          if (!createdAt || agora - createdAt > PENDING_REPORT_MAX_AGE) continue;
          expiration = createdAt + PENDING_REPORT_MAX_AGE;
        }
        const id = String(row.id || `${type}-${point[0]}-${point[1]}`);
        if (seen.has(id)) continue;
        seen.add(id);
        alerts.push({
          id,
          type,
          latitude: point[0],
          longitude: point[1],
          speedLimitKmh: Number(row.speed_limit_kmh) || null,
          validUntil: expiration
        });
        if (alerts.length >= 1000) break;
      }

      const profile = obterPerfilCaminhao();
      const preferences = preferenciasAlertas();
      const routePoints = emViagem ? obterRotaComMedidas(currentRoute) : [];
      const policeAlerts = (emViagem ? alertasPoliciaisAtivosNaRota(currentRoute, routePoints) : []).map(a => ({id:String(a.id), alongMeters:a.target.alongMeters, validUntil:a.timestamp + PENDING_REPORT_MAX_AGE, timestamp:a.timestamp}));
      const restrictionAlerts = officialRoadRows.filter(row =>
        ['official','verified','admin_verified'].includes(String(row.verification_status || '').toLowerCase()) &&
        (row.restricted_vehicle_type || row.restricted_axles != null || row.restricted_pbtc_above_t != null ||
          (row.blocked_hours_start && row.blocked_hours_end))
      ).map(row => {
        const points = localizacoesRestricao(row).filter(p => Math.abs(p[0])<=90 && Math.abs(p[1])<=180);
        /** radar e monitoramento — time. */
        const time = value => { const n = value instanceof Date ? value.getTime() : Date.parse(value || ''); return Number.isFinite(n) ? n : 0; };
        return {id:String(row.id), name:row.road_name || row.name || 'Restrição de rodovia',
          city:[row.city,row.state_code].filter(Boolean).join('/'), km:row.km || '', endKm:row.end_km || '',
          vehicleType:row.restricted_vehicle_type || '', axles:row.restricted_axles ?? null,
          pbtcAbove:row.restricted_pbtc_above_t ?? null, start:row.blocked_hours_start || '', end:row.blocked_hours_end || '',
          validFrom:time(row.valid_from), validUntil:time(row.valid_until), points:points.map(p=>({lat:p[0],lng:p[1]})),
          criteria:descricaoCriteriosRestricao(row), isSegment:!!row.end_location || points.length>1};
      }).filter(row=>row.points.length && (!row.validUntil || row.validUntil>=agora));
      const payload = {
        restrictionAlerts:preferences.background && preferences.restriction ? restrictionAlerts : [],
        restrictionProfile:{vehicleType:profile.vehicle_type || '',axles:profile.axles ?? null,pbtc:profile.pbtc_t ?? null},
        truckSpeedLimitKmh: Number(profile.speed_limit_kmh) || null,
        warningDistanceM: Number(profile.radar_warning_distance_m) || 1000,
        audioEnabled: profile.radar_audio_enabled !== false && preferences.enabled && preferences.background,
        preferences, routePoints, policeAlerts, safetyOnly:!emViagem, voiceEnabled:vozAtiva,
        policeNearby:!emViagem ? pontosPoliciaisMonitoramento().map(row => ({
          id:row.id,latitude:row.point[0],longitude:row.point[1],name:row.name,city:row.city,
          type:row.type,validUntil:row.validUntil||0,timestamp:row.timestamp||0
        })) : [],
        weighAlerts: preferences.background && preferences.enabled && preferences.balanca ? GPSBalancas.ativos(communityRoadReports,agora)
          .filter(row=>row.kind==='balanca_movel').map(row=>({id:String(row.id),latitude:row.location.latitude,longitude:row.location.longitude,
            observedAt:GPSBalancas.horario(row),validUntil:GPSBalancas.horario(row)+GPSBalancas.validade(row.kind)})) : [],
        alerts: preferences.background ? alerts : []
      };
      try {
        if (emViagem) { monitoramentoNativoAtivo = false; window.AndroidNavigation.startNavigation(JSON.stringify(payload)); }
        else window.AndroidNavigation.startSafetyMonitoring?.(JSON.stringify(payload));
      } catch (error) {
        console.warn('Não foi possível iniciar o serviço de navegação do Android:', error);
        aviso('Não foi possível ativar a navegação minimizada neste aparelho.', 'error');
      }
    }

    /* MANOBRAS E LEGENDA */
/** manobras e legenda — criar texto da manobra. */
function criarTextoDaManobra(etapa) {
      const manobra = etapa.maneuver || {};
      const tipo = manobra.type || '';
      const direcao = manobra.modifier || '';
      const via = etapa.name || '';
      if (globalThis.GPSSelecaoRotas?.manobraCritica?.(manobra)) return 'Atenção: confira o sentido da via e o espaço para o caminhão antes da conversão';

      let instrucao = 'siga em frente';

      if (tipo === 'turn' || tipo === 'end of road') {
        if (direcao === 'left') instrucao = 'vire à esquerda';
        else if (direcao === 'right') instrucao = 'vire à direita';
        else if (direcao === 'slight left') instrucao = 'mantenha-se levemente à esquerda';
        else if (direcao === 'slight right') instrucao = 'mantenha-se levemente à direita';
        else if (direcao === 'straight') instrucao = 'siga em frente';
        else instrucao = 'faça a próxima conversão';
      } else if (tipo === 'continue' || tipo === 'new name' || tipo === 'notification') {
        instrucao = direcao === 'left'
          ? 'mantenha-se à esquerda'
          : direcao === 'right'
            ? 'mantenha-se à direita'
            : 'siga em frente';
      } else if (tipo === 'roundabout' || tipo === 'rotary') {
        instrucao = 'entre na rotatória';
      } else if (tipo === 'merge') {
        instrucao = 'acesse a via à frente';
      } else if (tipo === 'fork') {
        instrucao = direcao === 'left'
          ? 'mantenha-se à esquerda na bifurcação'
          : direcao === 'right'
            ? 'mantenha-se à direita na bifurcação'
            : 'siga pela bifurcação indicada';
      } else if (tipo === 'arrive') {
        instrucao = 'você chegou ao destino';
      } else if (tipo === 'depart') {
        instrucao = 'siga pela via indicada';
      }

      return via ? `${instrucao} em direção a ${via}` : instrucao;
    }

    /** manobras e legenda — atualizar etade chegada. Operações: atualiza o conteúdo da tela. Elementos: #navigationEta. */
    function atualizarETAdeChegada() {
      const eta = document.getElementById('navigationEta');
      const duracaoRota = Number(currentRoute?.duration);
      if (!eta || !navigationStartedAt || !Number.isFinite(duracaoRota) || duracaoRota < 0) {
        if (eta) eta.textContent = '';
        return;
      }
      const tempoRestante = Math.max(0, duracaoRota - (Date.now() - navigationStartedAt) / 1000);
      const chegada = new Date(Date.now() + tempoRestante * 1000);
      const horaChegada = chegada.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
      eta.textContent = 'Chegada ' + horaChegada + ' · ' + formatarDuracao(tempoRestante)
        + (Number.isFinite(Number(currentRoute.distance)) ? ' · ' + formatarDistancia(Number(currentRoute.distance)) : '');
    }

    let rotaDosAvisosDeManobra = null;
    let avisosDeManobra = new Map();
    let curvasCriticasDaNavegacao = [];
    let avisosCurvasCriticas = new Set();
    const distanciasAvisoManobra = [5000, 2000, 1000, 500, 200, 0];

    /** manobras e legenda — texto curto da manobra. */
    function textoCurtoDaManobra(etapa) {
      const manobra = etapa?.maneuver || {};
      const tipo = String(manobra.type || '');
      const direcao = String(manobra.modifier || '');
      if (globalThis.GPSSelecaoRotas?.manobraCritica?.(manobra)) return 'atenção, confira o sentido da via e o espaço para o caminhão';
      if (tipo === 'roundabout' || tipo === 'rotary') return 'entre na rotatória';
      if (tipo === 'exit roundabout' || tipo === 'exit rotary') return 'saia da rotatória';
      if (direcao === 'uturn') return 'atenção ao retorno, confira o espaço';
      if (direcao === 'sharp left') return 'atenção à conversão fechada à esquerda';
      if (direcao === 'sharp right') return 'atenção à conversão fechada à direita';
      if ((tipo === 'turn' || tipo === 'end of road') && direcao === 'left') return 'vire à esquerda';
      if ((tipo === 'turn' || tipo === 'end of road') && direcao === 'right') return 'vire à direita';
      if (['continue', 'new name', 'notification', 'fork'].includes(tipo) && direcao === 'left') return 'siga à esquerda';
      if (['continue', 'new name', 'notification', 'fork'].includes(tipo) && direcao === 'right') return 'siga à direita';
      return '';
    }

    /** manobras e legenda — distancia na rota ate manobra. */
    function distanciaNaRotaAteManobra(latitudeAtual, longitudeAtual, longitudeManobra, latitudeManobra) {
      const geometria = currentRoute?.geometry;
      const linha = geometria?.type === 'LineString'
        ? geometria.coordinates
        : geometria?.type === 'MultiLineString'
          ? geometria.coordinates.flat()
          : [];
      if (linha.length < 2) return null;

      /** manobras e legenda — projetar na linha. */
      const projetarNaLinha = (longitude, latitude, medidaMinima = 0) => {
        const escalaLongitude = Math.cos(latitude * Math.PI / 180) * 111320;
        let medidaAcumulada = 0;
        let melhor = null;
        for (let i = 1; i < linha.length; i++) {
          const [lonA, latA] = linha[i - 1];
          const [lonB, latB] = linha[i];
          const ax = (lonA - longitude) * escalaLongitude;
          const ay = (latA - latitude) * 111320;
          const bx = (lonB - longitude) * escalaLongitude;
          const by = (latB - latitude) * 111320;
          const dx = bx - ax;
          const dy = by - ay;
          const comprimento = distanciaEntrePontos(latA, lonA, latB, lonB);
          const fracao = dx * dx + dy * dy
            ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
            : 0;
          const medida = medidaAcumulada + comprimento * fracao;
          const distancia = Math.hypot(ax + fracao * dx, ay + fracao * dy);
          if (medida >= medidaMinima && (!melhor || distancia < melhor.distancia)) {
            melhor = {medida, distancia};
          }
          medidaAcumulada += comprimento;
        }
        return melhor;
      };

      const posicaoAtual = projetarNaLinha(longitudeAtual, latitudeAtual);
      if (!posicaoAtual) return null;
      const manobra = projetarNaLinha(longitudeManobra, latitudeManobra, Math.max(0, posicaoAtual.medida - 20));
      if (!manobra) return null;
      return Math.max(0, manobra.medida - posicaoAtual.medida);
    }

    /** manobras e legenda — atualizar indicacao de manobra. Operações: atualiza o conteúdo da tela. Elementos: #navigationTurn. */
    function atualizarIndicacaoDeManobra(latitudeAtual, longitudeAtual) {
      const faixa = document.getElementById('navigationTurn');
      const etapas = currentRoute?.legs?.flatMap(leg => leg.steps || []) || [];
      if (rotaDosAvisosDeManobra !== currentRoute) {
        rotaDosAvisosDeManobra = currentRoute;
        avisosDeManobra = new Map();
        curvasCriticasDaNavegacao = globalThis.GPSSelecaoRotas?.analisarCurvas(currentRoute)?.criticas || [];
        avisosCurvasCriticas = new Set();
      }
      // A geometria pode revelar inversões não anunciadas nas instruções do motor.
      // Um alerta separado é emitido uma vez, próximo da localização, sem prescrever a manobra.
      for (const [indice,curva] of curvasCriticasDaNavegacao.entries()) {
        if(!curva.local || avisosCurvasCriticas.has(indice)) continue;
        if(distanciaEntrePontos(latitudeAtual,longitudeAtual,curva.local[1],curva.local[0])<=300) {
          avisosCurvasCriticas.add(indice);
          const alerta='Atenção: manobra crítica nas proximidades. Confira a sinalização e o espaço para o caminhão.';
          aviso(alerta,'warn',8000);
          if(vozAtiva) falar(alerta,true);
          break;
        }
      }
      if (!faixa || !etapas.length) {
        if (faixa) faixa.textContent = 'Aguardando próxima conversão…';
        return;
      }

      for (let indice = 0; indice < etapas.length; indice++) {
        const etapa = etapas[indice];
        const local = etapa.maneuver?.location;
        const critica=local && curvasCriticasDaNavegacao.some(c=>c.local &&
          distanciaEntrePontos(local[1],local[0],c.local[1],c.local[0])<=25);
        const instrucaoCurta = critica ? 'atenção, confira o sentido da via e o espaço para o caminhão' : textoCurtoDaManobra(etapa);
        if (!local || !instrucaoCurta) continue;
        const distancia = distanciaNaRotaAteManobra(latitudeAtual, longitudeAtual, local[0], local[1])
          ?? distanciaEntrePontos(latitudeAtual, longitudeAtual, local[1], local[0]);
        const distanciaInteira = Math.max(0, Math.round(distancia));
        const kmTexto = distancia >= 1000
          ? (distancia / 1000).toLocaleString('pt-BR', {minimumFractionDigits:1, maximumFractionDigits:1}) + ' km'
          : distanciaInteira + ' m';
        faixa.textContent = distancia <= 20
          ? 'Agora: ' + instrucaoCurta
          : instrucaoCurta.charAt(0).toUpperCase() + instrucaoCurta.slice(1) + ' em ' + kmTexto;

        const angulo = globalThis.GPSSelecaoRotas?.anguloConversao?.(etapa.maneuver);
        if (angulo >= 90) faixa.textContent += ' · ' + Math.round(angulo) + '°';
        const avisosEtapa = avisosDeManobra.get(indice) || new Set();
        avisosDeManobra.set(indice, avisosEtapa);
        const proximoAviso = distanciasAvisoManobra.find(valor => distancia <= valor && !avisosEtapa.has(valor));
        if (proximoAviso !== undefined) {
          distanciasAvisoManobra.forEach(valor => { if (valor > proximoAviso) avisosEtapa.add(valor); });
          avisosEtapa.add(proximoAviso);
          if (vozAtiva) {
            const frase = proximoAviso === 0
              ? 'Agora, ' + instrucaoCurta + '.'
              : (proximoAviso >= 1000
                ? 'Em ' + (proximoAviso / 1000).toLocaleString('pt-BR') + ' quilômetros, ' + instrucaoCurta + '.'
                : 'Em ' + proximoAviso + ' metros, ' + instrucaoCurta + '.');
            falar(frase, proximoAviso === 0);
          }
        }
        return;
      }
      faixa.textContent = 'Siga pela rota. Nenhuma conversão próxima.';
    }

    /** manobras e legenda — verificar instrucoes voz. */
    function verificarInstrucoesVoz(latitudeAtual, longitudeAtual) {
      if (!currentRoute || !currentRoute.legs) return;
      atualizarIndicacaoDeManobra(latitudeAtual, longitudeAtual);

      if (!vozAtiva) return;
      const etapas = currentRoute.legs.flatMap(leg => leg.steps || []);
      for (let indice = 0; indice < etapas.length; indice++) {
        const etapa = etapas[indice];
        const localManobra = etapa.maneuver?.location;
        if (!localManobra || etapasFaladas.has(indice)) continue;
        const distancia = distanciaEntrePontos(latitudeAtual, longitudeAtual, localManobra[1], localManobra[0]);
        if (distancia <= 350) {
          etapasFaladas.add(indice);
          break;
        }
      }
    }

  let routeDetailsLayer;
  let communityLayer;
  let pendingReportsLayer;
  const reportLabels = {
    balanca_fixa:"Balança fixa em operação", balanca_movel:"Balança móvel em operação", balanca_encerrada:"Pesagem encerrada",
    radar:"Radar de velocidade", policia:"Polícia ou fiscalização", acidente:"Acidente", interdicao:"Faixa bloqueada ou pista interditada",
    buraco:"Buraco ou pavimento danificado", objeto:"Objeto ou carga caída na pista", obra:"Obra ou manutenção",
    congestionamento:"Congestionamento ou lentidão", veiculo_parado:"Veículo parado ou pane", alagamento:"Alagamento",
    deslizamento:"Deslizamento ou queda de barreira", pista_escorregadia:"Pista escorregadia ou óleo",
    neblina:"Neblina ou baixa visibilidade", animal:"Animal na pista", vento_forte:"Vento forte", outro:"Outro risco na rodovia"
  };
  // Shared pictograms for all road-point rendering paths (no webfont needed).
  /** manobras e legenda — road point emoji. */
  function roadPointEmoji(symbol) {
    const icons = {"weigh_scale":"⚖️","toll":"🛣️","speed_camera":"📷","local_gas_station":"⛽","warning":"🚧","alt_route":"🌉","mountain_pass":"⛰️","escape_area":"🚛","local_police":"👮","restaurant":"🍴","handyman":"🛠️","tire_repair":"🛞","local_parking":"🅿️","speed":"⚠️","traffic_calming":"⚠️","dirt":"🏜️","fastfood":"🍔","cabin":"🛖","store":"🏪","electrical_services":"⚡","shopping_bag":"🛍️","support":"🛟"};
    return Object.prototype.hasOwnProperty.call(icons, symbol) ? icons[symbol] : null;
  }
  /** manobras e legenda — road point pictogram. */
  function roadPointPictogram(symbol) {
    // Local vector drawings inspired by traffic signs; independent of fonts and network.
    const drawings = {
      work_maintenance: '<path d="M12 1 23 12 12 23 1 12Z" fill="#ffcf32" stroke="#222" stroke-width="1.2" stroke-linejoin="round"/><circle cx="9.5" cy="7.5" r="1.5" fill="#222"/><path d="m9 10 3 1.8 2 3.1m-5-5-1.6 4.8-2 3.1m3-4 3 4.5m-1.5-7 3.8-.8 2 2" fill="none" stroke="#222" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="m13 10 4.4 7.1m-2.4.5 3.6-1.8 1.1 2.2-3.5 1.1Z" stroke="#222" stroke-width="1.1" fill="#222" stroke-linejoin="round"/>',
      generic_warning_triangle: '<path d="M12 2.5 22.5 21H1.5Z" fill="#ffcf32" stroke="#222" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 8v6.2" stroke="#222" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17.4" r="1.3" fill="#222"/>',
      speed_bump: '<path d="M12 1 23 12 12 23 1 12Z" fill="#ffcf32" stroke="#222" stroke-width="1.2" stroke-linejoin="round"/><path d="M4.7 15h3.1c.8-3.7 2.1-5.6 4.2-5.6s3.4 1.9 4.2 5.6h3.1v1.5H4.7Z" fill="#222"/>',
      truck_prohibited: '<circle cx="12" cy="12" r="11" fill="#fff" stroke="#d21e2b" stroke-width="2"/><path d="M4.8 7.6h9.5v7H4.8Zm10.4 2h3.1l2 3v2h-5.1Z" fill="#222"/><circle cx="8" cy="15" r="1.7" fill="#222"/><circle cx="17.5" cy="15" r="1.7" fill="#222"/><path d="M4.4 4.4 19.6 19.6" stroke="#d21e2b" stroke-width="2.6" stroke-linecap="round"/>',
      animal_crossing: '<path fill="currentColor" d="M4.1 7.7c1.6-1.1 5.8-1.5 8.1-.7l3 1.1 2-3.4 2.5.2 1.1 1.7 2 .6-.3 2.1-3.8.7-1.5 3.1-.5 6.2h-2l-.8-5.3-2.2.1-1.1 5.2h-2l-.2-5.2-2.6-.5-1.4 5.7H2.4l.5-7.6L1 8l.9-2 1.3 2.4Z"/><path d="m17.4 5.2-1.5-1.8m3.6 1.7 1.8-1.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
      slippery_road: '<g transform="rotate(-18 12 8)"><path d="m6 7 1.7-3h8.6L18 7l1 2v3H5V9Z" fill="currentColor"/><path d="M8 4.9h8l1 2.4H7Z" fill="none" stroke="currentColor" stroke-width=".6"/><path d="M6.5 11.5v2m11-2v2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></g><path d="M7 15c-6 2 2 4-3 7m13-7c-6 2 2 4-3 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
      tire_repair: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="4.6"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="m12 8 0 8m-4-4h8" stroke="currentColor" stroke-width="1.1"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
      cabin: '<path d="M2 10.5 12 2l10 8.5M4.7 9v12h14.6V9M10 21v-7h4v7M7.3 11.5h2.2v2H7.3Zm7.2 0h2.2v2h-2.2Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 17h4m6 0h4M5 19h4m6 0h4M16.5 5V3.5h2.8v4.3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>'
    };
    if (!Object.prototype.hasOwnProperty.call(drawings, symbol)) return null;
    return '<svg class="road-pictogram" data-road-pictogram="' + symbol + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + drawings[symbol] + '</svg>';
  }
  /** Monta o ícone HTML do ponto rodoviário. */
  function roadPointIconHtml(symbol) {
    const pictogram = roadPointPictogram(symbol);
    if (pictogram) return '<span class="point-emoji" aria-hidden="true">' + pictogram + '</span>';
    const emoji = roadPointEmoji(symbol);
    return emoji ? '<span class="point-emoji" aria-hidden="true">' + emoji + '</span>' : '<span class="material-symbol" aria-hidden="true">' + textoSeguro(symbol) + '</span>';
  }
  const reportMarkerStyles = {
    balanca_fixa:["weigh_scale","#146c43"], balanca_movel:["weigh_scale","#8a5a00"], balanca_encerrada:["weigh_scale","#5f6368"],
    radar:["speed_camera","#b3261e"], policia:["local_police","#1967d2"], acidente:["car_crash","#d93025"], interdicao:["block","#b3261e"],
    buraco:["warning","#a15c00"], objeto:["deployed_code","#b06000"], obra:["work_maintenance","#8a5a00"],
    congestionamento:["traffic","#d97706"], veiculo_parado:["minor_crash","#a15c00"], alagamento:["flood","#1769aa"],
    deslizamento:["landslide","#795548"], pista_escorregadia:["slippery_road","#6b5b00"], neblina:["foggy","#5f6368"],
    animal:["animal_crossing","#548235"], vento_forte:["air","#4b6c8b"], outro:["generic_warning_triangle","#8a6500"]
  };

  /** manobras e legenda — renderizar legenda mapa. Operações: atualiza o conteúdo da tela. Elementos: #mapLegendContent. */
  function renderizarLegendaMapa() {
    const host=document.getElementById('mapLegendContent');
    if(!host || host.childElementCount) return;
    const sections=[
      ['Segurança e rodovias',[
        ['Radar fixo','Fiscalização de velocidade cadastrada; confira o limite sinalizado.','speed_camera','road-asset-marker road-asset-marker--radar'],
        ['Lombada / quebra-molas','Redutor de velocidade na pista.','speed_bump','road-asset-marker road-asset-marker--speed_bump'],
        ['Base policial','Unidade policial cadastrada no mapa.','local_police','police-base-icon'],
        ['Balança fixa','Local cadastrado de pesagem de veículos; a operação pode variar.','weigh_scale','road-asset-marker road-asset-marker--weigh_station'],
        ['Pedágio','Praça de cobrança ou ponto de pedágio eletrônico.','toll','road-asset-marker road-asset-marker--toll'],
        ['Área de escape','Estrutura de emergência para veículos com perda de capacidade de frenagem.','escape_area','road-asset-marker road-asset-marker--escape'],
        ['Restrição para caminhões','Limitação de circulação, dimensões, peso ou horário.','truck_prohibited','road-asset-marker road-asset-marker--restriction'],
        ['Viaduto: verde','Dimensões cadastradas compatíveis com o perfil informado; confirme a sinalização.','alt_route','marker-viaduto safe'],
        ['Viaduto: vermelho','Dimensões ou condições cadastradas incompatíveis com o caminhão.','alt_route','marker-viaduto blocked'],
        ['Viaduto: laranja','Dados insuficientes para confirmar a passagem.','alt_route','marker-viaduto unknown'],
        ['Trecho de serra','Trecho cadastrado com característica de serra.','mountain_pass','road-asset-marker road-asset-marker--mountain'],
        ['Estrada de terra','Trecho cadastrado sem pavimentação.','dirt','road-asset-marker road-asset-marker--dirt']
      ]],
      ['Serviços e apoio ao motorista',[
        ['Posto de combustível','Local de abastecimento; confirme o acesso para caminhões.','local_gas_station','fuel-marker'],
        ['Restaurante','Estabelecimento de refeições.','restaurant','road-asset-marker road-asset-marker--restaurant'],
        ['Lanchonete','Local de lanches e alimentação rápida.','fastfood','road-asset-marker road-asset-marker--snack_bar'],
        ['Cabana','Ponto de apoio cadastrado como cabana.','cabin','road-asset-marker road-asset-marker--cabana'],
        ['Concessionária','Concessionária de veículos ou caminhões.','store','road-asset-marker road-asset-marker--dealership'],
        ['Borracharia','Serviço de pneus.','tire_repair','road-asset-marker road-asset-marker--tire_shop'],
        ['Oficina mecânica','Manutenção mecânica para caminhões.','handyman','road-asset-marker road-asset-marker--truck_workshop'],
        ['Autoelétrico','Serviço elétrico automotivo.','electrical_services','road-asset-marker road-asset-marker--auto_electrician'],
        ['Acessórios para caminhões','Comércio de acessórios.','shopping_bag','road-asset-marker road-asset-marker--truck_accessories'],
        ['Base de apoio','Local cadastrado de apoio ou descanso na rodovia.','support','road-asset-marker road-asset-marker--road_support_base'],
        ['Estacionamento','Local cadastrado para estacionar.','local_parking','road-asset-marker road-asset-marker--parking']
      ]],
      ['Rotas e linhas do mapa',[
        ['Sua localização','Ponto azul ou seta que indica sua posição e direção.',null,'gps-position'],
        ['Destino','Local pesquisado ou destino final.','location_on','route-destination-pin'],
        ['Parada intermediária','Marcador numerado de uma parada inserida na rota.',null,'map-legend-stop'],
        ['Rota selecionada','Caminho escolhido para o trajeto.',null,'map-legend-line'],
        ['Rota alternativa','Outra opção de caminho; a cor pode variar.',null,'map-legend-line alternative'],
        ['Trecho de terra','Linha tracejada indicando pavimento não asfaltado.',null,'map-legend-line dirt'],
        ['Trecho de serra','Linha tracejada roxa de serra cadastrada.',null,'map-legend-line mountain'],
        ['Trecho com restrição','Linha tracejada vermelha de restrição cadastrada.',null,'map-legend-line restriction'],
        ['Grupo de pontos','O número indica quantos pontos estão agrupados. Aproxime o mapa para consultar cada um.',null,'fixed-point-cluster']
      ]],
      ['Alertas comunitários temporários',Object.entries(reportLabels).map(([kind,label])=>{
        const [symbol,color]=reportMarkerStyles[kind]||reportMarkerStyles.outro;
        return [label,'Relato da comunidade, sujeito a expiração e confirmação no local.',symbol,'community-report-icon',color];
      })]
    ];
    for(const [heading,rows] of sections){
      const section=document.createElement('section'); section.className='map-legend-section';
      const h=document.createElement('h3');h.textContent=heading;section.append(h);
      for(const [label,description,symbol,classes,color] of rows){
        const row=document.createElement('div'); row.className='map-legend-row';
        const icon=document.createElement('div'); icon.className='map-legend-icon';icon.setAttribute('aria-hidden','true');
        const sample=document.createElement('div');sample.className=classes;
        if(symbol) sample.innerHTML=roadPointIconHtml(symbol);
        if(classes==='gps-position') sample.innerHTML='<svg viewBox="0 0 38 38" aria-hidden="true"><path class="gps-position-arrow" d="M19 4 32 30 19 24 6 30Z"/></svg>';
        if(classes==='map-legend-stop') sample.textContent='1';
        if(classes==='fixed-point-cluster'){const count=document.createElement('span');count.textContent='5';sample.append(count);}
        if(color){sample.style.backgroundColor=color;sample.style.outline='2px solid '+color;sample.style.outlineOffset='1px';}
        icon.append(sample);
        const copy=document.createElement('div');const name=document.createElement('strong');name.textContent=label;
        const desc=document.createElement('p');desc.className='small';desc.textContent=description;copy.append(name,desc);row.append(icon,copy);section.append(row);
      }
      host.append(section);
    }
  }

  /* RELATOS */
/** relatos — abrir alertas rapidos. */
function abrirAlertasRapidos() {
    abrirPainel("roadAlertPanel");
    document.querySelector("#quickAlertGrid .quick-alert-option")?.focus();
  }

  /** relatos — selecionar alerta rapido. Operações: atualiza o conteúdo da tela. Elementos: #reportType. */
  function selecionarAlertaRapido(kind, button) {
    const select = document.getElementById("reportType");
    if (!select || !Array.from(select.options).some(option => option.value === kind)) return;
    select.value = kind;
    select.dispatchEvent(new Event("change", {bubbles:true}));
    document.querySelectorAll(".quick-alert-option").forEach(option => {
      option.setAttribute("aria-pressed", option === button ? "true" : "false");
    });
    reportStatus.textContent = (reportLabels[kind] || "Alerta") + " selecionado. Toque em “Adicionar alerta” para publicar.";
  }

  let nativeSpeechSession = 0;
  let nativeSpeechRecognitionActive = null;
  window.__gpsNativeSpeechEvent = (sessionId, type, value) => {
    const recognition = nativeSpeechRecognitionActive;
    if (!recognition || recognition.sessionId !== sessionId) return;
    if (type === 'start') recognition.onstart?.();
    if (type === 'result') recognition.onresult?.({results: [[{transcript: String(value || '')}]]});
    if (type === 'error') recognition.onerror?.({error: String(value || 'recognition-failed')});
    if (type === 'end') {
      nativeSpeechRecognitionActive = null;
      recognition.onend?.();
    }
  };
  /** relatos — criar reconhecimento voz. */
  function criarReconhecimentoVoz() {
    try {
      if (window.AndroidNavigation?.isNativeAndroidApp?.() && window.AndroidNavigation?.startSpeechRecognition) {
        const recognition = {sessionId: ++nativeSpeechSession, onstart: null, onresult: null, onerror: null, onend: null};
        recognition.start = () => {
          nativeSpeechRecognitionActive = recognition;
          window.AndroidNavigation.startSpeechRecognition(recognition.sessionId);
        };
        recognition.abort = () => window.AndroidNavigation.stopSpeechRecognition?.(recognition.sessionId);
        return recognition;
      }
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      return SpeechRecognition ? new SpeechRecognition() : null;
    } catch (error) {
      console.warn('Falha ao preparar o reconhecimento de voz:', error);
      return null;
    }
  }

  let reportVoiceRecognition = null;
  /** relatos — iniciar relato voz. Operações: atualiza o conteúdo da tela. Elementos: #reportVoiceButton, #reportVoicePromptText. */
  function iniciarRelatoVoz() {
    const button = document.getElementById("reportVoiceButton");
    const prompt = document.getElementById("reportVoicePromptText");
    reportVoiceRecognition?.abort();
    reportVoiceRecognition = criarReconhecimentoVoz();
    if (!reportVoiceRecognition) {
      reportStatus.textContent = "O reconhecimento de voz não está disponível neste aparelho. Escolha uma categoria.";
      return;
    }
    try {
      reportVoiceRecognition.lang = "pt-BR";
      reportVoiceRecognition.interimResults = false;
      reportVoiceRecognition.maxAlternatives = 1;
      button.classList.add("is-listening");
      prompt.textContent = "Ouvindo… diga o tipo de incidente";
      reportVoiceRecognition.onresult = event => {
        const fala = String(event.results?.[0]?.[0]?.transcript || "").toLocaleLowerCase("pt-BR");
        const tipos = [
          ["balanca_encerrada", /pesagem encerrada|balan[cç]a fechada|balan[cç]a encerrada/],
          ["balanca_movel", /balan[cç]a m[oó]vel/],
          ["balanca_fixa", /balan[cç]a fixa|posto de pesagem/],
          ["balanca_encerrada", /pesagem encerrada|balan[cç]a fechada|balan[cç]a encerrada/],
          ["balanca_movel", /balan[cç]a m[oó]vel/],
          ["balanca_fixa", /balan[cç]a fixa|posto de pesagem/],
          ["congestionamento", /lentid[aã]o|congestionamento|tr[aâ]nsito parado/],
          ["acidente", /acidente|batida|colis[aã]o/],
          ["policia", /pol[ií]cia|fiscaliza[cç][aã]o|policial/],
          ["obra", /obra|manuten[cç][aã]o/],
          ["interdicao", /faixa interditada|interdi[cç][aã]o|pista bloqueada/],
          ["objeto", /objeto na pista|objeto na via|carga ca[ií]da/]
        ];
        const tipo = tipos.find(([, regex]) => regex.test(fala))?.[0];
        const tile = tipo && document.querySelector('.quick-alert-option[data-kind="' + tipo + '"]');
        if (tipo && tile) {
          selecionarAlertaRapido(tipo, tile);
          prompt.textContent = "Reconhecido: " + (reportLabels[tipo] || tipo) + ". Confira e toque em Adicionar alerta.";
        } else {
          reportStatus.textContent = "Não identifiquei o tipo. Tente dizer acidente, lentidão, polícia, obra, faixa interditada ou objeto na via.";
          prompt.textContent = "Tente novamente ou escolha uma categoria";
        }
      };
      reportVoiceRecognition.onerror = () => {
        prompt.textContent = "Não consegui ouvir. Toque para tentar novamente";
        reportStatus.textContent = "Verifique a permissão do microfone ou escolha uma categoria.";
      };
      reportVoiceRecognition.onend = () => button.classList.remove("is-listening");
      reportVoiceRecognition.start();
    } catch {
      button.classList.remove("is-listening");
      prompt.textContent = "Não consegui iniciar o microfone. Toque para tentar novamente";
    }
  }
  const reportStatus = document.getElementById("reportStatus");
  let reportPin = false;
  let reportSelectedLocation = null;
  let reportSelectionMarker = null;
  let reportPending = false;
  const PENDING_REPORTS_PREFIX = "gpsPendingRoadReports:";
  const PENDING_REPORT_MAX_AGE = 60 * 60 * 1000;
  let communityRadarReports = [];
  let communityRoadReports = [];
  const radarAlertStates = new Map();
  let radarAudioContext = null;

  /** relatos — pending reports key. */
  function pendingReportsKey() {
    return currentUser ? PENDING_REPORTS_PREFIX + currentUser.uid : null;
  }

  /** relatos — ler alertas pendentes. Operações: lê dados locais. */
  function lerAlertasPendentes() {
    const key = pendingReportsKey();
    if (!key) return [];
    try { return JSON.parse(localStorage.getItem(key) || "[]"); }
    catch { return []; }
  }

  /** relatos — salvar alertas pendentes. Operações: grava dados locais. */
  function salvarAlertasPendentes(rows) {
    const key = pendingReportsKey();
    if (!key) return;
    localStorage.setItem(key, JSON.stringify(rows));
    renderizarAlertasPendentes();
  }

  /** relatos — renderizar alertas pendentes. */
  function renderizarAlertasPendentes() {
    if (!pendingReportsLayer) return;
    pendingReportsLayer.clearLayers();
    if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    for (const row of lerAlertasPendentes()) {
      if (GPSBalancas.ehBalanca(row.kind) && Date.now()-row.createdAt >= GPSBalancas.validade(row.kind)) continue;
      if (!Number.isFinite(row.lat) || !Number.isFinite(row.lng)) continue;
      const style = reportMarkerStyles[row.kind] || reportMarkerStyles.outro;
      const marker = L.divIcon({
        className: "community-report-icon",
        html: roadPointIconHtml(style[0]),
        iconSize: [36, 36], iconAnchor: [18, 18]
      });
      const limiteRadar = row.kind === "radar" && Number(row.speed_limit_kmh) > 0
        ? " · limite informado: " + Number(row.speed_limit_kmh) + " km/h"
        : "";
      L.marker([row.lat, row.lng], {icon: marker, title: reportLabels[row.kind] || "Alerta pendente"})
        .bindPopup(textoSeguro(reportLabels[row.kind] || "Alerta na rodovia") + limiteRadar + " · salvo neste aparelho; aguardando conexão")
        .on("add", event => { const element = event.target.getElement(); if (element) { element.style.backgroundColor = style[1]; element.style.outline = "2px solid " + style[1]; element.style.outlineOffset = "1px"; } })
        .addTo(pendingReportsLayer);
    }
  }

  /** relatos — renderizar relatos comunitarios. */
  function renderizarRelatosComunitarios() {
    if (!communityLayer) return;
    communityLayer.clearLayers();
    if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    const balancasAtivas = new Set(GPSBalancas.ativos(communityRoadReports).map(row=>row.id));
    for (const row of communityRoadReports) {
      if (horarioDoRelato(row) < Date.now() - PENDING_REPORT_MAX_AGE) continue;
      if (GPSBalancas.ehBalanca(row.kind) && !balancasAtivas.has(row.id)) continue;
      if (!row.location || !Number.isFinite(row.location.latitude) || !Number.isFinite(row.location.longitude)) continue;
      const [icon, color] = reportMarkerStyles[row.kind] || reportMarkerStyles.outro;
      const marker = L.divIcon({className:'community-report-icon',html:roadPointIconHtml(icon),iconSize:[36,36],iconAnchor:[18,18]});
      const limit = row.kind === 'radar' && Number(row.speed_limit_kmh) > 0 ? ' · limite informado: ' + Number(row.speed_limit_kmh) + ' km/h' : '';
      const tempo = GPSBalancas.ehBalanca(row.kind) ? ' · informado há '+GPSBalancas.idade(row)+' min · validade '+GPSBalancas.validade(row.kind)/60000+' min' : '';
      L.marker([row.location.latitude,row.location.longitude],{icon:marker,title:reportLabels[row.kind]||'Alerta na rodovia'})
        .bindPopup(textoSeguro(reportLabels[row.kind]||'Alerta na rodovia')+limit+tempo+' · relato comunitário; confirme no local')
        .on('add',event=>{const element=event.target.getElement();if(element){element.style.backgroundColor=color;element.style.outline='2px solid '+color;element.style.outlineOffset='1px';}})
        .addTo(communityLayer);
    }
  }

  /** relatos — criar id local. */
  function criarIdLocal() {
    return crypto.randomUUID?.() || ("offline-" + Date.now() + "-" + Math.random().toString(36).slice(2));
  }

  /** relatos — sincronizar alertas pendentes. Operações: atualiza o conteúdo da tela. */
  async function sincronizarAlertasPendentes() {
    if (!currentUser || !db || !navigator.onLine) return;
    const userId = currentUser.uid;
    const rows = lerAlertasPendentes();
    if (!rows.length) return;
    const agora = Date.now();
    const ativos = rows.filter(row => agora - row.createdAt <= (GPSBalancas.ehBalanca(row.kind) ? GPSBalancas.validade(row.kind) : PENDING_REPORT_MAX_AGE));
    const vencidos = rows.length - ativos.length;
    if (vencidos) {
      salvarAlertasPendentes(ativos);
      reportStatus.textContent = vencidos + " alerta(s) offline expiraram e não foram publicados.";
    }
    let publicados = 0;
    for (const row of ativos) {
      if (currentUser?.uid !== userId || !navigator.onLine) break;
      try {
        const report = {
          user_id: userId,
          kind: row.kind,
          location: new firebase.firestore.GeoPoint(row.lat, row.lng),
          created_at: firebase.firestore.FieldValue.serverTimestamp()
        };
        if (GPSBalancas.ehBalanca(row.kind)) report.observed_at = new Date(row.createdAt);
        if (row.kind === "radar" && Number.isFinite(Number(row.speed_limit_kmh))) {
          report.speed_limit_kmh = Number(row.speed_limit_kmh);
        }
        await db.collection("gps_road_reports").add(report);
        salvarAlertasPendentes(lerAlertasPendentes().filter(item => item.id !== row.id));
        publicados++;
      } catch (error) {
        console.warn("Alerta aguardando conexão:", error.code || error.message);
        if (error.code === "permission-denied") reportStatus.textContent = "O servidor recusou o alerta. O relato permanece neste aparelho até expirar.";
        break;
      }
    }
    if (publicados && currentUser?.uid === userId) {
      reportStatus.textContent = publicados + " alerta(s) sincronizado(s) e compartilhado(s) com os demais usuários.";
      await refreshReports();
    } else if (ativos.length && !navigator.onLine) {
      reportStatus.textContent = "Alertas salvos neste aparelho; serão enviados quando a internet voltar.";
    }
  }

  /** relatos — selecionar local do alerta. Operações: atualiza o conteúdo da tela. */
  function selecionarLocalDoAlerta(lat, lng, origem) {
    reportSelectedLocation = {lat:Number(lat), lng:Number(lng)};
    if (reportSelectionMarker) reportSelectionMarker.setLatLng([reportSelectedLocation.lat, reportSelectedLocation.lng]);
    else reportSelectionMarker = L.marker([reportSelectedLocation.lat, reportSelectedLocation.lng], {title:'Local selecionado para o alerta'}).addTo(map);
    reportStatus.textContent = origem === 'mapa'
      ? 'Ponto marcado. Toque em “Adicionar alerta” para publicar.'
      : 'Localização selecionada. Toque em “Adicionar alerta” para publicar.';
  }

  /** relatos — registrar alerta local. Operações: atualiza o conteúdo da tela. Elementos: #reportRadarSpeedLimit. */
  async function registrarAlertaLocal(kind, lat, lng) {
    const speedLimitKmh = kind === "radar"
      ? Number(document.getElementById("reportRadarSpeedLimit").value)
      : null;
    if (kind === "radar" && (!Number.isFinite(speedLimitKmh) || speedLimitKmh < 1 || speedLimitKmh > 200)) {
      reportStatus.textContent = "Informe o limite indicado no radar, entre 1 e 200 km/h.";
      return;
    }
    if (!currentUser) {
      reportStatus.textContent = "Entre na conta antes de registrar alertas offline.";
      return;
    }
    const rows = lerAlertasPendentes();
    rows.push({id: criarIdLocal(), kind, lat, lng, createdAt: Date.now(), ...(kind === "radar" ? {speed_limit_kmh: speedLimitKmh} : {})});
    salvarAlertasPendentes(rows);
    reportStatus.textContent = navigator.onLine
      ? "Enviando alerta para os demais usuários…"
      : "Alerta salvo neste aparelho; será compartilhado quando a internet voltar.";
    await sincronizarAlertasPendentes();
    return true;
  }

  /** relatos — atualizar indicador conexao. Operações: atualiza o conteúdo da tela. Elementos: #connectionBadge. */
  function atualizarIndicadorConexao() {
    const badge = document.getElementById("connectionBadge");
    if (!badge) return;
    badge.hidden = navigator.onLine;
    if (!navigator.onLine) {
      badge.textContent = "Sem internet. O GPS, alertas e pontos administrativos ficam salvos neste aparelho e serão sincronizados quando a conexão voltar. O fundo do mapa não foi baixado.";
      document.body.classList.add("offline-mode");
    } else {
      document.body.classList.remove("offline-mode");
    }
  }

  let cancelarRelatosAoVivo = null;
  let relatosAoVivoConfirmados = false;
  let proximaConsultaRelatos = 0;
  let consultaRelatosEmCurso = null;
  /** relatos — aplicar relatos ao vivo. */
  function aplicarRelatosAoVivo(data) {
    communityRoadReports = data.filter(row => horarioDoRelato(row) >= Date.now() - PENDING_REPORT_MAX_AGE);
    communityRadarReports = communityRoadReports.filter(row=>row.kind === 'radar');
    renderizarRelatosComunitarios();
    if (document.body.classList.contains('navigation-mode')) {
      if (ultimaPosicaoGps) verificarAlertasPoliciaisNaRota(ultimaPosicaoGps);
      else exibirBasesNaNavegacao();
      iniciarServicoNativoDeNavegacao();
    } else sincronizarMonitoramentoNativo(true);
  }
  /** relatos — acompanhar relatos ao vivo. */
  function acompanharRelatosAoVivo(user) {
    cancelarRelatosAoVivo?.();
    cancelarRelatosAoVivo = null;
    relatosAoVivoConfirmados = false;
    proximaConsultaRelatos = 0;
    if (!user || !db) return;
    const uid=user.uid;
    cancelarRelatosAoVivo=db.collection('gps_road_reports')
      .where('created_at','>=',new Date(Date.now()-PENDING_REPORT_MAX_AGE))
      .orderBy('created_at','desc').limit(250).onSnapshot({includeMetadataChanges:true}, snapshot=>{
        if (currentUser?.uid!==uid) return;
        relatosAoVivoConfirmados = !snapshot.metadata.fromCache;
        const rows = snapshot.docs.map(doc=>({id:doc.id,...doc.data()}));
        if (relatosAoVivoConfirmados) salvarCacheRelatos(rows);
        aplicarRelatosAoVivo(rows);
      },error=>{
        if (currentUser?.uid!==uid) return;
        relatosAoVivoConfirmados = false;
        cancelarRelatosAoVivo = null;
        if (String(error.code).endsWith('resource-exhausted')) proximaConsultaRelatos = Date.now() + 15*60000;
        console.warn('Relatos ao vivo indisponíveis:',error.code);
      });
  }
  /** relatos — salvar cache relatos. Operações: grava dados locais. */
  function salvarCacheRelatos(rows) {
    try {
      const data = rows.map(row => ({...row, created_at:new Date(horarioDoRelato(row)).toISOString(), observed_at:row.observed_at?.toDate?.()?.toISOString() ?? row.observed_at}));
      localStorage.setItem('gpsCommunityReportsCache', JSON.stringify({savedAt:Date.now(), rows:data}));
    } catch {}
  }
  /** relatos — refresh reports. */
  async function refreshReports() {
    if (!currentUser || !db || relatosAoVivoConfirmados || Date.now() < proximaConsultaRelatos) return;
    const uid = currentUser.uid;
    if (consultaRelatosEmCurso?.uid === uid) return consultaRelatosEmCurso.promise;
    const promise = consultarRelatosContingencia(uid);
    consultaRelatosEmCurso = {uid,promise};
    try { await promise; } finally { if (consultaRelatosEmCurso?.promise === promise) consultaRelatosEmCurso = null; }
  }
  /** relatos — consultar relatos contingencia. Operações: lê dados locais, atualiza o conteúdo da tela. */
  async function consultarRelatosContingencia(userId) {
    let data;
    try {
      if (!navigator.onLine) throw new Error('offline');
      const snapshot = await db.collection("gps_road_reports")
        .where("created_at", ">=", new Date(Date.now() - PENDING_REPORT_MAX_AGE))
        .orderBy("created_at", "desc").limit(250).get();
      data = snapshot.docs.map(doc => ({id: doc.id, ...doc.data()}));
      salvarCacheRelatos(data);
    } catch (error) {
      if (currentUser?.uid === userId) proximaConsultaRelatos = Date.now() + (String(error.code).endsWith('resource-exhausted') ? 15 : 2)*60000;
      let cache = null;
      try { cache = JSON.parse(localStorage.getItem("gpsCommunityReportsCache") || "null"); } catch {}
      if (cache && Date.now() - cache.savedAt <= PENDING_REPORT_MAX_AGE) {
        data = cache.rows || [];
        if (currentUser?.uid === userId) reportStatus.textContent = "Mostrando os alertas da última atualização; sem conexão.";
      } else {
        if (currentUser?.uid === userId) {
          communityLayer.clearLayers();
          communityRadarReports = [];
          communityRoadReports = [];
          reportStatus.textContent = "Relatos compartilhados indisponíveis.";
        }
        return;
      }
    }
    if (currentUser?.uid !== userId || (relatosAoVivoConfirmados && navigator.onLine)) return;
    aplicarRelatosAoVivo(data);
  }

  /** Envia o relato da comunidade. Operações: atualiza o conteúdo da tela. Elementos: #submitReportButton. */
  async function submitReport(lat, lng, kind = document.getElementById("reportType").value) {
    if (reportPending) return false;
    if (!currentUser) {
      reportStatus.textContent = "Entre na sua conta para publicar.";
      return false;
    }
    reportPending = true;
    const submitButton = document.getElementById('submitReportButton');
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Adicionando…'; }
    let salvo = false;
    try {
      salvo = await registrarAlertaLocal(kind, lat, lng) === true;
      if (salvo) {
        reportSelectedLocation = null;
        if (reportSelectionMarker) { map.removeLayer(reportSelectionMarker); reportSelectionMarker = null; }
      }
      return salvo;
    } finally {
      reportPending = false;
      if (submitButton) { submitButton.disabled = false; submitButton.textContent = 'Adicionar alerta'; }
    }
  }

  /** relatos — atualizar campo limite radar. Elementos: #reportType, #radarSpeedLimitField, #reportRadarSpeedLimit. */
  function atualizarCampoLimiteRadar() {
    const isRadar = document.getElementById("reportType").value === "radar";
    document.getElementById("radarSpeedLimitField").hidden = !isRadar;
    document.getElementById("reportRadarSpeedLimit").required = isRadar;
  }
  document.getElementById("reportType").addEventListener("change", atualizarCampoLimiteRadar);
  atualizarCampoLimiteRadar();

  document.getElementById("reportForm").addEventListener("submit", event => {
    event.preventDefault();
    reportPin = false;
    if (!currentUser) {
      reportStatus.textContent = "Entre na sua conta para publicar alertas.";
      return;
    }
    if (reportSelectedLocation) {
      void submitReport(reportSelectedLocation.lat, reportSelectedLocation.lng);
      return;
    }
    if (!navigator.geolocation) {
      reportStatus.textContent = "Localização indisponível. Use “Marcar no mapa”.";
      return;
    }
    const submitButton = document.getElementById('submitReportButton');
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Buscando localização…'; }
    navigator.geolocation.getCurrentPosition(
      position => { selecionarLocalDoAlerta(position.coords.latitude, position.coords.longitude, 'gps'); void submitReport(position.coords.latitude, position.coords.longitude); },
      () => {
        if (submitButton) { submitButton.disabled = false; submitButton.textContent = 'Adicionar alerta'; }
        reportStatus.textContent = "Localização indisponível. Use “Marcar no mapa” ou tente “Usar minha localização”.";
      },
      {enableHighAccuracy:true, timeout:12000, maximumAge:0}
    );
  });
  document.getElementById("useReportLocation").addEventListener("click", () => {
    if (!currentUser) { reportStatus.textContent = "Entre na sua conta para publicar alertas."; return; }
    if (!navigator.geolocation) { reportStatus.textContent = "Localização indisponível. Use “Marcar no mapa”."; return; }
    reportStatus.textContent = "Buscando sua localização…";
    navigator.geolocation.getCurrentPosition(
      position => selecionarLocalDoAlerta(position.coords.latitude, position.coords.longitude, 'gps'),
      () => { reportStatus.textContent = "Localização indisponível. Use “Marcar no mapa”."; },
      {enableHighAccuracy:true, timeout:12000, maximumAge:0}
    );
  });
  document.getElementById("pickReport").addEventListener("click", () => {
    reportPin = Boolean(currentUser);
    reportStatus.textContent = reportPin ? "Toque no mapa para selecionar o ponto. Depois toque em “Adicionar alerta”." : "Entre na sua conta para publicar.";
    if (reportPin) {
      fecharPaineis();
      aviso("Marque o local do alerta no mapa. Depois confirme em “Adicionar alerta”.");
    }
  });
  /** Usa a posição escolhida no mapa para o relato. */
  function reportMapClick({latlng}) {
    if (!reportPin) return;
    reportPin = false;
    selecionarLocalDoAlerta(latlng.lat, latlng.lng, 'mapa');
    abrirPainel("roadAlertPanel");
  }

  let routeLookup;
  let resumoBases = '';
  let quantidadeBases = 0;
  let avisoBasesFalado = false;
  let basesPoliciaisNaRota = [];
  let chavesBasesPoliciaisNaRota = new Set();
  let indiceProgressoRotaPolicial = null;
  let consultaBasesPoliciaisConcluida = false;
  let consultaBasesPoliciaisIncompleta = false;

  /* PROGRESSO E BASES */
/** progresso e bases — criar indice progresso da rota. */
function criarIndiceProgressoDaRota(route) {
    const raw = route?.geometry?.coordinates || [];
    const coords = route?.geometry?.type === 'MultiLineString' ? raw.flat() : raw;
    if (coords.length < 2) return null;
    const zoom = 14;
    const segmentos = [];
    let acumulado = 0;
    for (let i = 1; i < coords.length; i++) {
      const a = L.latLng(Number(coords[i-1][1]), Number(coords[i-1][0]));
      const b = L.latLng(Number(coords[i][1]), Number(coords[i][0]));
      if (!Number.isFinite(a.lat) || !Number.isFinite(a.lng) || !Number.isFinite(b.lat) || !Number.isFinite(b.lng)) continue;
      const comprimento = map.distance(a, b);
      if (!comprimento) continue;
      segmentos.push({a, b, pa:map.project(a, zoom), pb:map.project(b, zoom), comprimento, inicio:acumulado});
      acumulado += comprimento;
    }
    return segmentos.length ? {zoom, segmentos} : null;
  }

  /** progresso e bases — pontos de progresso da rota. */
  function pontosDeProgressoDaRota(point, limiteMetros = 750, indice = indiceProgressoRotaPolicial) {
    if (!indice || !point || !point.every(Number.isFinite)) return [];
    const alvo = map.project(L.latLng(point[0], point[1]), indice.zoom);
    const opcoes = [];
    let ultimoProgresso = -Infinity;
    for (const segmento of indice.segmentos) {
      const dx = segmento.pb.x - segmento.pa.x;
      const dy = segmento.pb.y - segmento.pa.y;
      const comprimentoQuadrado = dx * dx + dy * dy;
      const fracao = comprimentoQuadrado ? Math.max(0, Math.min(1, ((alvo.x-segmento.pa.x)*dx + (alvo.y-segmento.pa.y)*dy) / comprimentoQuadrado)) : 0;
      const projetado = L.point(segmento.pa.x + fracao * dx, segmento.pa.y + fracao * dy);
      const distancia = map.distance(L.latLng(point[0], point[1]), map.unproject(projetado, indice.zoom));
      if (distancia <= limiteMetros) {
        const progresso = segmento.inicio + fracao * segmento.comprimento;
        if (progresso - ultimoProgresso > 80) { opcoes.push(progresso); ultimoProgresso = progresso; }
      }
    }
    return opcoes;
  }

  /** progresso e bases — progresso atual na rota. */
  function progressoAtualNaRota(route = currentRoute) {
    const indice = indiceProgressoRotaPolicial;
    const coordenada = navigationMarker?.getLatLng() || (ultimaPosicaoGps ? L.latLng(ultimaPosicaoGps.coords.latitude, ultimaPosicaoGps.coords.longitude) : null);
    if (!indice || !coordenada) return 0;
    const alvo = map.project(coordenada, indice.zoom);
    let acumulado = 0;
    let melhor = null;
    for (const segmento of indice.segmentos) {
      const dx = segmento.pb.x - segmento.pa.x;
      const dy = segmento.pb.y - segmento.pa.y;
      const comprimentoQuadrado = dx * dx + dy * dy;
      const fracao = comprimentoQuadrado ? Math.max(0, Math.min(1, ((alvo.x-segmento.pa.x)*dx + (alvo.y-segmento.pa.y)*dy) / comprimentoQuadrado)) : 0;
      const projetado = L.point(segmento.pa.x + fracao * dx, segmento.pa.y + fracao * dy);
      const distancia = map.distance(coordenada, map.unproject(projetado, indice.zoom));
      if (!melhor || distancia < melhor.distancia) melhor = {distancia, progresso:segmento.inicio + fracao * segmento.comprimento};
      acumulado += segmento.comprimento;
    }
    return melhor?.progresso ?? 0;
  }

  /** progresso e bases — primeira base policial adiante. */
  function primeiraBasePolicialAdiante(route = currentRoute) {
    if (!route || !consultaBasesPoliciaisConcluida || !basesPoliciaisNaRota.length) return null;
    const progresso = progressoAtualNaRota(route);
    let melhor = null;
    for (const base of basesPoliciaisNaRota) {
      const proximo = base.progressos.find(valor => valor >= progresso - 80);
      if (proximo == null) continue;
      const distancia = Math.max(0, proximo - progresso);
      if (!melhor || distancia < melhor.distancia) melhor = {distancia, nome:base.nome};
    }
    return melhor;
  }

  let resumoFiscalizacaoPolicial = '';
  let policeApproachAlertStates = new Map();
  let policeRouteMeasureCache = {route:null, points:[]};

  const POLICE_REPORT_ACTIVE_MS = PENDING_REPORT_MAX_AGE;
  const POLICE_REPORT_SAME_AREA_METERS = 1500;

  /** progresso e bases — horario do relato. */
  function horarioDoRelato(row) {
    const created = row?.created_at;
    if (created?.toMillis) return created.toMillis();
    if (created?.toDate) return created.toDate().getTime();
    if (created instanceof Date) return created.getTime();
    const parsed = Date.parse(created || '');
    return Number.isFinite(parsed) ? parsed : 0;
  }

  /** progresso e bases — texto tempo alerta policial. */
  function textoTempoAlertaPolicial(timestamp, falado = false) {
    const minutos = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
    if (minutos === 0) return falado ? 'agora' : 'há menos de 1 min';
    if (minutos === 1) return falado ? 'há 1 minuto' : 'há 1 min';
    return falado ? `há ${minutos} minutos` : `há ${minutos} min`;
  }

  /** progresso e bases — obter rota com medidas. */
  function obterRotaComMedidas(route) {
    if (policeRouteMeasureCache.route === route) return policeRouteMeasureCache.points;
    const coordinates = route?.geometry?.coordinates || [];
    if (coordinates.length < 2) return [];
    const projected = L.LineUtil.simplify(
      coordinates.map(([lng, lat]) => L.CRS.EPSG3857.project(L.latLng(lat, lng))), 35
    );
    const points = [];
    let cumulativeMeters = 0;
    for (const projectedPoint of projected) {
      const point = L.CRS.EPSG3857.unproject(projectedPoint);
      const previous = points.at(-1);
      if (previous) cumulativeMeters += distanciaEntrePontos(previous.lat, previous.lng, point.lat, point.lng);
      points.push({lat:point.lat, lng:point.lng, cumulativeMeters});
    }
    policeRouteMeasureCache = {route, points};
    return points;
  }

  /** progresso e bases — medir ponto na rota. */
  function medirPontoNaRota(latitude, longitude, routePoints) {
    if (routePoints.length < 2) return null;
    let nearest = {distanceMeters:Infinity, alongMeters:0};
    for (let i = 0; i < routePoints.length - 1; i++) {
      const a = routePoints[i], b = routePoints[i + 1];
      const cosLat = Math.cos(((a.lat + b.lat + latitude) / 3) * Math.PI / 180);
      const dx = (b.lng - a.lng) * 111320 * cosLat;
      const dy = (b.lat - a.lat) * 111320;
      const px = (longitude - a.lng) * 111320 * cosLat;
      const py = (latitude - a.lat) * 111320;
      const lengthSquared = dx * dx + dy * dy;
      const fraction = lengthSquared ? Math.max(0, Math.min(1, (px * dx + py * dy) / lengthSquared)) : 0;
      const snapLat = a.lat + (b.lat - a.lat) * fraction;
      const snapLng = a.lng + (b.lng - a.lng) * fraction;
      const distanceMeters = distanciaEntrePontos(latitude, longitude, snapLat, snapLng);
      if (distanceMeters < nearest.distanceMeters) {
        nearest = {
          distanceMeters,
          alongMeters: a.cumulativeMeters + (b.cumulativeMeters - a.cumulativeMeters) * fraction
        };
      }
    }
    return nearest;
  }

  /** progresso e bases — alertas policiais ativos na rota. */
  function alertasPoliciaisAtivosNaRota(route, routePoints) {
    const limiteTempo = Date.now() - POLICE_REPORT_ACTIVE_MS;
    const candidatos = communityRoadReports
      .filter(row => row.kind === 'policia' && horarioDoRelato(row) >= limiteTempo)
      .map(row => ({row, timestamp:horarioDoRelato(row), id:row.id || String(horarioDoRelato(row))}))
      .sort((a, b) => b.timestamp - a.timestamp);
    const maisRecentesPorArea = [];
    const idsAtivos = new Set(candidatos.map(item => item.id));
    for (const id of policeApproachAlertStates.keys()) if (!idsAtivos.has(id)) policeApproachAlertStates.delete(id);

    for (const candidate of candidatos) {
      const lat = Number(candidate.row.location?.latitude);
      const lng = Number(candidate.row.location?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      let state = policeApproachAlertStates.get(candidate.id);
      if (!state || state.route !== route) {
        const target = medirPontoNaRota(lat, lng, routePoints);
        state = {route, target, notified:false};
        policeApproachAlertStates.set(candidate.id, state);
      }
      if (!state.target || state.target.distanceMeters > 1500) continue;
      if (maisRecentesPorArea.some(item =>
        distanciaEntrePontos(lat, lng, Number(item.row.location.latitude), Number(item.row.location.longitude)) <= POLICE_REPORT_SAME_AREA_METERS
      )) continue;
      maisRecentesPorArea.push({...candidate, target:state.target, state});
    }
    return maisRecentesPorArea;
  }

  /** progresso e bases — verificar alertas policiais na rota. */
  function verificarAlertasPoliciaisNaRota(posicao) {
    if (!document.body.classList.contains('navigation-mode')) return;
    const routePoints = obterRotaComMedidas(currentRoute);
    const coords = posicao?.coords;
    if (routePoints.length < 2 || !coords) return;
    const atual = medirPontoNaRota(Number(coords.latitude), Number(coords.longitude), routePoints);
    if (!atual || atual.distanceMeters > 5000) return;

    const proximas = [];
    for (const alerta of alertasPoliciaisAtivosNaRota(currentRoute, routePoints)) {
      const restante = alerta.target.alongMeters - atual.alongMeters;
      if (restante <= 0) continue;
      if (restante <= 100000) {
        const km = Math.ceil(restante / 1000);
        proximas.push({alerta, restante, km});
        if (alertaHabilitado('policia') && !alerta.state.notified) {
          alerta.state.notified = true;
          const idadeFalado = textoTempoAlertaPolicial(alerta.timestamp, true);
          const mensagem = `Atenção. Fiscalização policial informada a aproximadamente ${km} quilômetros. Último alerta ${idadeFalado}.`;
          if (vozAtiva && !document.hidden) falar(mensagem);
          const tagLocal = Math.round(Number(alerta.row.location.latitude) * 100) + '-' + Math.round(Number(alerta.row.location.longitude) * 100);
          void notificarAlertaNavegacao(
            'Fiscalização policial na rota',
            `Aproximadamente ${km} km à frente. Último alerta ${textoTempoAlertaPolicial(alerta.timestamp)}.`,
            'gps-police-' + tagLocal,
            true
          );
        }
      }
    }
    proximas.sort((a, b) => a.restante - b.restante);
    const maisProxima = proximas[0];
    resumoFiscalizacaoPolicial = maisProxima
      ? `Fiscalização policial a aproximadamente ${maisProxima.km} km · último alerta ${textoTempoAlertaPolicial(maisProxima.alerta.timestamp)}.`
      : '';
    exibirBasesNaNavegacao();
  }

  /** progresso e bases — exibir bases na navegacao. Operações: atualiza o conteúdo da tela. Elementos: #navigationRouteAlert, #navigationHud. */
  function exibirBasesNaNavegacao() {
    const alerta = document.getElementById('navigationRouteAlert');
    const partes = [resumoBases];
    if (!consultaBasesPoliciaisConcluida) {
      partes.push('Calculando distância até a primeira base policial…');
    } else {
      const primeira = primeiraBasePolicialAdiante();
      if (primeira) partes.push('Primeira base policial à frente: ' + formatarDistancia(primeira.distancia) + '.');
      else if (consultaBasesPoliciaisIncompleta) partes.push('Não foi possível confirmar a distância até a próxima base.');
      else partes.push('Nenhuma base policial mapeada à frente nesta rota.');
    }
    partes.push(resumoFiscalizacaoPolicial);
    const texto = partes.filter(Boolean).join(' ');
    if (alerta.textContent !== texto) alerta.textContent = texto;
    if (document.body.classList.contains('navigation-mode')) {
      document.body.style.setProperty('--navigation-hud-bottom',
        document.getElementById('navigationHud').getBoundingClientRect().bottom + 'px');
    }
    if (avisoBasesFalado || !document.body.classList.contains('navigation-mode') || !vozAtiva || !consultaBasesPoliciaisConcluida) return;
    avisoBasesFalado = true;
    const primeira = primeiraBasePolicialAdiante();
    if (primeira) {
      falar('A primeira base policial na rota está a aproximadamente ' + formatarDistancia(primeira.distancia) + '.');
    } else if (consultaBasesPoliciaisIncompleta) {
      falar('Não foi possível confirmar a distância até uma base policial nesta rota.');
    } else {
      falar('Não há base policial mapeada à frente nesta rota.');
    }
  }
  /* DETALHES E PEDAGIOS */
/** Reúne os pontos de interesse do trajeto selecionado. Operações: atualiza o conteúdo da tela, faz uma consulta de rede. Elementos: #routeDetails. Caminhos: https. */
async function loadRouteDetails(route) {
    routeLookup?.abort();
    const lookup = new AbortController();
    routeLookup = lookup;
    basesPoliciaisNaRota = [];
    chavesBasesPoliciaisNaRota = new Set();
    indiceProgressoRotaPolicial = criarIndiceProgressoDaRota(route);
    consultaBasesPoliciaisConcluida = false;
    consultaBasesPoliciaisIncompleta = false;
    const details = document.getElementById("routeDetails");
    routeDetailsLayer.clearLayers();
    const endCoordinate = route.geometry.coordinates.at(-1);
    if (endCoordinate && !document.body.classList.contains('navigation-mode')) L.marker([endCoordinate[1], endCoordinate[0]], {icon:L.divIcon({className:"route-destination-pin",html:"<span class=\"material-symbol\" aria-hidden=\"true\">location_on</span>",iconSize:[36,44],iconAnchor:[18,42]}),title:"Destino da rota"}).bindPopup("Destino da rota").addTo(routeDetailsLayer);
    details.textContent = "Buscando acidentes, viadutos, pedágios e superfície ao longo do trajeto…";
    verificarRestricoesDaRota(route);
    quantidadeBases = 0;
    resumoBases = "Buscando bases policiais próximas ao percurso…";
    avisoBasesFalado = false;
    exibirBasesNaNavegacao();
    /** detalhes e pedagios — route nearby. */
    const routeNearby = (lat,lon,maxMeters=450) => {
      const coords=route.geometry.coordinates || [], stride=Math.max(1,Math.floor(coords.length/320)), rad=Math.PI/180;
      for (let i=0;i<coords.length;i+=stride) { const [x,y]=coords[i]; const dy=(y-lat)*111320, dx=(x-lon)*111320*Math.cos(lat*rad); if (Math.hypot(dx,dy)<=maxMeters) return true; }
      return false;
    };
    const projected = route.geometry.coordinates.map(([lon,lat]) => L.CRS.EPSG3857.project(L.latLng(lat,lon)));
    const samples = L.LineUtil.simplify(projected, 175).map(point => L.CRS.EPSG3857.unproject(point));
    const routeEdges = new Set();
    for (const leg of route.legs ?? []) {
      const nodes = leg.annotation?.nodes ?? [];
      for (let i = 1; i < nodes.length; i++) {
        routeEdges.add(Math.min(nodes[i-1],nodes[i]) + "/" + Math.max(nodes[i-1],nodes[i]));
      }
    }
    const seen = new Set();
    let bases = 0;
    let dirt = 0;
    const truck = obterPerfilCaminhao();
    const viadutosNaRota = clearanceRows.filter(row => routeNearby(row.latitude,row.longitude,500));
    const catalogoEscape = carregarAreasDeEscape();
    const pedagiosAntt = await carregarPedagiosAntt();
    if (lookup.signal.aborted) return;
    const pedagiosNaRota = combinarPedagios(pedagiosAntt)
      .map(row => ({row, progresso: pontosDeProgressoDaRota(restrictionCoordinates(row), 150)[0]}))
      .filter(item => Number.isFinite(item.progresso))
      .sort((a,b) => a.progresso - b.progresso)
      .map(item => ({...item.row, progresso_rota_m: item.progresso}));
    let acidentesNaRota=[];
    if(currentUser&&db){try{
      const cutoff=Date.now()-PENDING_REPORT_MAX_AGE;
      if (!relatosAoVivoConfirmados || !navigator.onLine) await refreshReports();
      if(lookup.signal.aborted) return;
      const relatosNaRota=communityRoadReports.filter(row=>horarioDoRelato(row)>=cutoff&&row.location&&routeNearby(row.location.latitude,row.location.longitude,700));
      acidentesNaRota=relatosNaRota.filter(row=>row.kind==='acidente');
    }catch(error){console.warn('Acidentes recentes indisponíveis:',error.code||error.message);}}
    const axleCount=Number(truck.axles||0);
    const resumoPedagios = resumirTarifasPedagios(pedagiosNaRota, axleCount);
    let failures = 0;
    /** detalhes e pedagios — atualizar resumo bases. */
    const atualizarResumoBases = () => {
      quantidadeBases = bases;
      if (failures && !bases) {
        resumoBases = "Consulta de bases policiais incompleta.";
      } else {
        resumoBases = bases + (bases === 1 ? " base policial mapeada" : " bases policiais mapeadas") +
          " perto do trajeto." + (failures ? " Consulta parcial." : "");
      }
      exibirBasesNaNavegacao();
    };
    for (const row of policeBaseRows) {
      if (!['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase())) continue;
      const point = restrictionCoordinates(row);
      if (!point || !routeNearby(point[0], point[1], 750)) continue;
      const chaveBase = point.map(valor => Number(valor).toFixed(4)).join(',');
      if (chavesBasesPoliciaisNaRota.has(chaveBase)) continue;
      chavesBasesPoliciaisNaRota.add(chaveBase);
      basesPoliciaisNaRota.push({point:point.map(Number),nome:row.name || 'Base policial cadastrada',progressos:pontosDeProgressoDaRota(point)});
      bases++;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = row.name || 'Base policial cadastrada';
      const detail = document.createElement('p');
      detail.textContent = [row.road_name, row.km != null && String(row.km).trim() !== '' ? 'KM ' + row.km : '', row.city, row.state_code, row.description].filter(Boolean).join(' · ');
      popup.append(title, detail);
      registrarPontoEditavel(L.marker(point, {icon:L.divIcon({className:'police-base-icon',html:roadPointIconHtml('local_police'),iconSize:[34,34],iconAnchor:[17,17]}),title:row.name||'Base policial cadastrada',zIndexOffset:1500,routePoliceBase:true}).bindPopup(popup),row).addTo(routeDetailsLayer);
    }
    for (let start = 0; start < samples.length - 1; start += 179) {
      if (lookup.signal.aborted) return;
      const corridor = samples.slice(start,start + 180).map(p => p.lat.toFixed(5) + "," + p.lng.toFixed(5)).join(",");
      const surface = "unpaved|dirt|earth|ground|gravel|fine_gravel|compacted|sand|mud|laterite";
      const query = '[out:json][timeout:20];(nwr(around:750,' + corridor +
        ')["amenity"="police"];way(around:750,' + corridor +
        ')["highway"]["surface"~"^(' + surface + ')$"];);out geom;';
      try {
        const response = await fetch("https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(query),
          {signal:AbortSignal.any([lookup.signal, AbortSignal.timeout(28000)])});
        if (!response.ok) throw new Error("Overpass indisponível");
        const result = await response.json();
        if (lookup.signal.aborted) return;
        if (result.remark) failures++;
        for (const item of result.elements) {
          const key = item.type + "/" + item.id;
          if (seen.has(key)) continue;
          seen.add(key);
          if (item.tags?.amenity === "police") {
            const point = item.lat != null ? item : (item.geometry || item.members?.flatMap(member => member.geometry || []))?.[0];
            if (!point) continue;
            const row=aplicarCorrecaoCatalogo({id:item.type+'/'+item.id,record_type:'police_base',name:item.tags.name||'Base policial mapeada',latitude:Number(point.lat),longitude:Number(point.lon)},'osm-policia');
            if(!row) continue;
            const coordenadaBase = restrictionCoordinates(row);
            const chaveBase = coordenadaBase.map(valor => valor.toFixed(4)).join(',');
            if (chavesBasesPoliciaisNaRota.has(chaveBase) || basesPoliciaisNaRota.some(base =>
              distanciaBasesPoliciaisMetros(base.point,coordenadaBase) <= 150)) continue;
            chavesBasesPoliciaisNaRota.add(chaveBase);
            const nomeBase = row.name || 'Base policial mapeada';
            basesPoliciaisNaRota.push({point:coordenadaBase,nome:nomeBase,progressos:pontosDeProgressoDaRota(coordenadaBase)});
            bases++;
            registrarPontoEditavel(L.marker(coordenadaBase, {
              icon: L.divIcon({className:"police-base-icon", html:roadPointIconHtml("local_police"), iconSize:[34,34], iconAnchor:[17,17]}),
              title: nomeBase,
              zIndexOffset: 1500,
              routePoliceBase: true
            })
              .bindPopup(textoSeguro(nomeBase)),row).addTo(routeDetailsLayer);
            continue;
          }
          if (!item.nodes || !item.geometry) continue;
          let matched = false;
          for (let i = 1; i < item.nodes.length; i++) {
            const a = item.nodes[i-1], b = item.nodes[i];
            if (!routeEdges.has(Math.min(a,b) + "/" + Math.max(a,b))) continue;
            matched = true;
            // A superfície continua entrando no resumo, sem poluir o mapa de navegação com marcadores/linhas extras.
          }
          if (matched) dirt++;
        }
        if (bases) atualizarResumoBases();
      } catch {
        failures++;
      }
    }
    if (lookup.signal.aborted) return;
    if (samples.length < 2) failures++;
    consultaBasesPoliciaisConcluida = true;
    consultaBasesPoliciaisIncompleta = failures > 0;
    atualizarResumoBases();
    const areasDeEscape = await catalogoEscape;
    if (lookup.signal.aborted) return;
    const proximas = areasDeEscape?.registros.map(row=>aplicarCorrecaoCatalogo(row,'escape')).filter(Boolean).filter(area =>
      pontosDeProgressoDaRota(restrictionCoordinates(area), 150).length > 0
    ) || [];
    const totais = [
      rotuloContagem(bases, 'base policial', 'bases policiais'),
      rotuloContagem(acidentesNaRota.length, 'acidente recente', 'acidentes recentes'),
      rotuloContagem(viadutosNaRota.length, 'viaduto', 'viadutos'),
      ...(routeEdges.size ? [rotuloContagem(dirt, 'trecho sem pavimento', 'trechos sem pavimento')] : [])
    ];
    details.replaceChildren(criarSecaoResumoRota('No trajeto', [
      totais.join(' · '),
      failures ? 'Parte da consulta de superfície está indisponível.' : '',
      !routeEdges.size ? 'O serviço de rota não forneceu dados para comparar o pavimento.' : ''
    ]));
    if (pedagiosNaRota.length) {
      const secao = criarSecaoResumoRota('Pedágios', [
        rotuloContagem(pedagiosNaRota.length, 'ponto próximo à rota', 'pontos próximos à rota'),
        resumoPedagios.texto
      ]);
      const lista = document.createElement('ul');
      for (const praca of pedagiosNaRota) {
        const item = document.createElement('li');
        item.textContent = descreverPedagioNaRota(praca, axleCount);
        lista.append(item);
      }
      secao.append(lista);
      const nota = document.createElement('p');
      nota.className = 'small';
      nota.textContent = 'Estimativa de tarifa integral por proximidade ao trajeto, sem aplicar descontos ou eixos suspensos. Confirme o sentido de cobrança e a tarifa vigente. A lista pode estar incompleta.';
      secao.append(nota);
      details.append(secao);
    } else {
      details.append(criarSecaoResumoRota('Pedágios', ['Nenhum ponto identificado no catálogo disponível. Isso não confirma uma rota sem cobrança.']));
    }
    if (proximas.length) details.append(criarSecaoResumoRota('Áreas de escape', proximas.map(descreverAreaDeEscape)));
    verificarRestricoesDaRota(route);
  }

  let catalogoAreasDeEscape;
  let catalogoAreasDeEscapeCarregado = null;
  let rotaIndiceAreasDeEscape = null;
  let indiceAreasDeEscape = null;
  const ZOOM_AREAS_DE_ESCAPE = 14;
  const DISTANCIA_AREA_DE_ESCAPE_ROTA_METROS = 150;

  /** detalhes e pedagios — carregar areas de escape. Operações: faz uma consulta de rede. Caminhos: ./dados/areas-de-escape-antt.json. */
  function carregarAreasDeEscape() {
    catalogoAreasDeEscape ??= fetch('./dados/areas-de-escape-antt.json', {signal: AbortSignal.timeout(5000)})
      .then(resposta => {
        if (!resposta.ok) throw new Error('Catálogo de áreas de escape indisponível');
        return resposta.json();
      })
      .catch(() => {
        catalogoAreasDeEscape = undefined;
        return null;
      });
    return catalogoAreasDeEscape;
  }

  /** detalhes e pedagios — descrever area de escape. */
  function descreverAreaDeEscape(area) {
    return `${area.rodovia}/${area.uf}, km ${area.km.toLocaleString('pt-BR')} · sentido ${area.sentido} · ${area.municipio}`;
  }

  /** detalhes e pedagios — area de escape visivel. */
  function areaDeEscapeVisivel(ponto, zoom, indiceRota) {
    return !!ponto && (zoom >= ZOOM_AREAS_DE_ESCAPE ||
      (!!indiceRota && pontosDeProgressoDaRota(ponto, DISTANCIA_AREA_DE_ESCAPE_ROTA_METROS, indiceRota).length > 0));
  }

  /** detalhes e pedagios — renderizar areas de escape. Operações: atualiza o conteúdo da tela. */
  function renderizarAreasDeEscape(catalogo = catalogoAreasDeEscapeCarregado) {
    if (catalogo) catalogoAreasDeEscapeCarregado = catalogo;
    if (!catalogo || !areasDeEscapeLayer || !map) return;
    const zoom = map.getZoom();
    if (rotaIndiceAreasDeEscape !== currentRoute) {
      rotaIndiceAreasDeEscape = currentRoute;
      indiceAreasDeEscape = null;
    }
    if (zoom < ZOOM_AREAS_DE_ESCAPE && currentRoute && !indiceAreasDeEscape) {
      indiceAreasDeEscape = criarIndiceProgressoDaRota(currentRoute);
    }
    areasDeEscapeLayer.clearLayers();
    for (const original of catalogo.registros) {
      const area=aplicarCorrecaoCatalogo(original,'escape'); if(!area) continue;
      const ponto = restrictionCoordinates(area);
      if (!areaDeEscapeVisivel(ponto, zoom, indiceAreasDeEscape)) continue;
      const popup = document.createElement('div');
      const titulo = document.createElement('strong');
      titulo.textContent = 'Área de escape';
      const local = document.createElement('p');
      local.textContent = descreverAreaDeEscape(area);
      const fonte = document.createElement('a');
      fonte.href = catalogo.fonte;
      fonte.target = '_blank';
      fonte.rel = 'noopener noreferrer';
      fonte.textContent = 'Fonte ANTT';
      popup.append(titulo, local, fonte);
      if (area.observacao) { const nota = document.createElement('p'); nota.textContent = area.observacao; popup.append(nota); }
      registrarPontoEditavel(L.marker(ponto, {title:'Área de escape',icon:L.divIcon({className:'road-asset-marker road-asset-marker--escape',html:roadPointIconHtml('escape_area'),iconSize:[36,36],iconAnchor:[18,18]})})
        .bindPopup(popup),area).addTo(areasDeEscapeLayer);
    }
  }

  let catalogoPedagios;
  let pedagiosAnttDisponiveis = [];
  let indiceTarifasPedagiosDisponivel = null;

  /** detalhes e pedagios — carregar pedagios antt. Operações: faz uma consulta de rede. */
  function carregarPedagiosAntt() {
    const carregar = path => fetch(path, {signal: AbortSignal.timeout(8000)}).then(resposta => {
      if (!resposta.ok) throw new Error('Catálogo de pedágios indisponível');
      return resposta.json();
    });
    catalogoPedagios ??= Promise.all([
      carregar('./dados/pedagios-antt.json').catch(() => null),
      carregar('./dados/pedagios-sp.json').catch(() => null),
      carregar('./dados/tarifas-pedagios-br.json?v=106').catch(() => null)
    ]).then(([federais,estaduais,tarifas]) => {
      let indiceNovo = null;
      try { if(tarifas) indiceNovo = globalThis.TarifasPedagiosGPS.indexar(tarifas); }
      catch(error){console.warn('Tarifas oficiais indisponíveis:',error.message);}
      if(indiceNovo) indiceTarifasPedagiosDisponivel = indiceNovo;
      const indice = indiceTarifasPedagiosDisponivel;
      const pracas=[...(Array.isArray(federais)?federais:[]),...(Array.isArray(estaduais)?estaduais:[])];
      const catalogosCompletos=Array.isArray(federais)&&Array.isArray(estaduais);
      // Uma falha temporária não deve substituir o último conjunto de pontos completo.
      if(!catalogosCompletos && pedagiosAnttDisponiveis.length) { catalogoPedagios=undefined; return pedagiosAnttDisponiveis; }
      if(!catalogosCompletos||!indiceNovo) catalogoPedagios=undefined;
      const hoje=indice?globalThis.TarifasPedagiosGPS.hojeBrasil():null;
      
        // Validadores registram a passagem para fins de controle, não são praças tarifárias.
        pedagiosAnttDisponiveis = pracas.filter(row => row.toll_mode !== 'validator')
          .map(row=>indice?globalThis.TarifasPedagiosGPS.aplicar(row,indice,hoje):row)
          .map(row => ({
          name: row.nome,
          city: row.municipio,
          state_code: row.uf,
          road_name: row.rodovia,
          km: row.km,
          latitude: row.latitude,
          longitude: row.longitude,
          description: [row.concessionaria, row.sentido, row.fonte || 'ANTT'].filter(Boolean).join(' · '),
          toll_price_by_axle: row.toll_price_by_axle,
          tariff_source_url: row.tariff_source_url,
          tariff_source_updated_at: row.tariff_source_updated_at,
          tariff_effective_from: row.tariff_effective_from,
          tariff_checked_at: row.tariff_checked_at,
          tariff_source_name: row.tariff_source_name,
          tariff_note: row.tariff_note,
          toll_mode: row.toll_mode,
          verification_status: 'official'
        }));
        return pedagiosAnttDisponiveis;
      })
      .catch(() => {
        catalogoPedagios = undefined;
        return pedagiosAnttDisponiveis;
      });
    return catalogoPedagios;
  }

  /** detalhes e pedagios — combinar pedagios. */
  function combinarPedagios(pracasAntt) {
    const cadastrados = roadTollRows.map(row => ({row, ponto: restrictionCoordinates(row)}))
      .filter(item => item.ponto);
    const pracas = [...roadTollRows];
    for (const original of pracasAntt) {
      const row=aplicarCorrecaoCatalogo(original,'pedagio'); if(!row) continue;
      const coincidente = cadastrados.some(({row: manual, ponto: [lat, lon]}) =>
        (!manual.state_code || manual.state_code === row.state_code) &&
        distanciaEntrePontos(lat, lon, row.latitude, row.longitude) <= 120
      );
      if (!coincidente) pracas.push(row);
    }
    return pracas;
  }

  /** detalhes e pedagios — rotulo contagem. */
  function rotuloContagem(total, singular, plural) {
    return `${total} ${total === 1 ? singular : plural}`;
  }

  /** detalhes e pedagios — criar secao resumo rota. Operações: atualiza o conteúdo da tela. */
  function criarSecaoResumoRota(titulo, linhas) {
    const secao = document.createElement('div');
    secao.className = 'route-summary-section';
    const rotulo = document.createElement('strong');
    rotulo.textContent = titulo;
    secao.append(rotulo);
    for (const texto of linhas.filter(Boolean)) {
      const linha = document.createElement('p');
      linha.textContent = texto;
      secao.append(linha);
    }
    return secao;
  }

  /** Valor cadastrado por categoria; zero é uma tarifa válida, vazio não é. */
  function tarifaPedagioPorEixo(praca, eixos) {
    if (!Number.isInteger(eixos) || eixos < 2 || eixos > 9) return null;
    const valor = praca.toll_price_by_axle?.[eixos];
    if ((typeof valor === 'number' || typeof valor === 'string' && valor.trim()) &&
        Number.isFinite(Number(valor)) && Number(valor) >= 0) return Number(valor);
    return null;
  }

  /** Município e UF nunca são inferidos de nomes de rodovias ou praças. */
  function descreverPedagioNaRota(praca, eixos) {
    const cidade = String(praca.city || '').trim();
    const uf = String(praca.state_code || '').trim();
    const local = [cidade || 'Município não informado', uf].filter(Boolean).join(' – ');
    const km = praca.km != null && String(praca.km).trim() !== '' ? 'km ' + praca.km : '';
    const modo = praca.toll_mode === 'free_flow' ? 'Free Flow' :
      praca.toll_mode === 'conventional' ? 'Pedágio convencional' : '';
    const distancia = Number.isFinite(praca.progresso_rota_m) ?
      'Aprox. ' + (praca.progresso_rota_m / 1000).toLocaleString('pt-BR', {maximumFractionDigits:1}) + ' km da origem' : '';
    const valor = tarifaPedagioPorEixo(praca, eixos);
    const preco = valor !== null ? valor.toLocaleString('pt-BR', {style:'currency', currency:'BRL'}) :
      Number.isInteger(eixos) && eixos >= 2 && eixos <= 9 ? 'Tarifa não cadastrada para ' + eixos + ' eixos' : 'Configure os eixos para consultar a tarifa';
    const vigencia = valor !== null && praca.tariff_effective_from && praca.tariff_source_name ?
      praca.tariff_source_name + ' · desde ' + praca.tariff_effective_from.split('-').reverse().join('/') : '';
    return [praca.name || 'Praça sem nome', local, praca.road_name, km, modo, distancia, preco, vigencia].filter(Boolean).join(' · ');
  }

  /** detalhes e pedagios — resumir tarifas pedagios. */
  function resumirTarifasPedagios(pracas, eixos) {
    if (!pracas.length) return {texto: '', faltantes: []};
    if (!Number.isInteger(eixos) || eixos < 2 || eixos > 9) {
      return {texto: 'Configure a quantidade de eixos no perfil para estimar o pedágio.', faltantes: []};
    }

    let total = 0;
    const faltantes = [];
    for (const praca of pracas) {
      const valor = tarifaPedagioPorEixo(praca, eixos);
      if (valor !== null) {
        total += valor;
      } else {
        faltantes.push(praca.name || 'Praça sem nome');
      }
    }

    const moeda = total.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
    let texto = '';
    if (!faltantes.length) texto = `Estimativa: ${moeda} (${eixos} eixos).`;
    else if (faltantes.length < pracas.length) texto = `Total parcial: ${moeda} (${eixos} eixos).`;
    else texto = 'Nenhuma tarifa cadastrada para ' + eixos + ' eixos.';
    return {texto, faltantes};
  }

  let officialRoadRows = [];
  let roadTollRows = [];
  let policeBaseRows = [];
  let policeBasePage = 1;
  let policeBaseCenter = null;
  const POLICE_BASE_PAGE_SIZE = 10;
  let roadsidePlaceRows = [];
  let clearanceRows = [];
  const bridgeBulletin = [
    ["11-14", "389,79"], ["11-21", "396,38"], ["11-28", "396,93"],
    ["12-05", "403,60"], ["12-12", "418,37"]
  ].map(([day, km]) => ({
    road_name: "BR-464", state_code: "MG", city: "Delfinópolis–Sacramento",
    description: "Km " + km + " · Interdição nos dois sentidos para manutenção de ponte. Afeta todas as carretas. O desvio do DNIT inclui balsa com capacidade para essas dimensões não informada.",
    valid_from: "2026-" + day + "T07:00:00-03:00",
    valid_until: "2026-" + day + "T17:00:00-03:00",
    verification_status: "verified",
    source: "https://www.gov.br/dnit/pt-br/central-de-conteudos/noticias-alerta-de-servicos/dnit-alerta-para-interdicoes-programadas-na-br-464-mg-entre-delfinopolis-e-sacramento"
  }));
  let officialRoadError = false;
  /** detalhes e pedagios — official source. */
  function officialSource(row) {
    const status = String(row.verification_status ?? "").trim().toLowerCase();
    if (!["official", "verified", "verificado", "verificada"].includes(status)) return null;
    try {
      const url = new URL(row.source_url || row.source);
      return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }

  /** detalhes e pedagios — render official road alerts. Operações: atualiza o conteúdo da tela. Elementos: #officialRoadList. */
  function renderOfficialRoadAlerts() {
    const list = document.getElementById("officialRoadList");
    const height = Number(obterPerfilCaminhao().height_m) || 4.40;
    const length = Number(obterPerfilCaminhao().length_m) || null;
    const now = Date.now();
    /** detalhes e pedagios — date. */
    const date = value => new Date(value).toLocaleString("pt-BR");
    list.replaceChildren();
    if (officialRoadError) list.append("Consulta ao banco indisponível. Confira o boletim incorporado abaixo.");
    for (const row of [...bridgeBulletin, ...officialRoadRows]) {
      const source = officialSource(row);
      if (!source || (row.valid_until && Date.parse(row.valid_until) <= now)) continue;
      const alert = document.createElement("article");
      alert.className = "card";
      const title = document.createElement("strong");
      title.textContent = [row.road_name, row.state_code, row.city].filter(Boolean).join(" · ");
      const change = document.createElement("div");
      change.textContent = row.description;
      const limits = document.createElement("div");
      const impact = [];
      if (row.max_height_m != null) {
        impact.push("Limite de altura " + row.max_height_m + " m");
        if (height != null && height > Number(row.max_height_m)) impact.push("Sua altura excede o limite");
      }
      if (row.max_length_m != null) {
        impact.push("Limite de comprimento " + row.max_length_m + " m");
        const lengths = (length == null ? [25, 30] : [length]).filter(value => value > Number(row.max_length_m));
        if (lengths.length) impact.push("Acima do limite: " + lengths.map(value => value + " m").join(" e "));
      }
      limits.textContent = impact.join(" · ");
      const period = document.createElement("div");
      const start = row.valid_from ? date(row.valid_from) : "início não informado";
      const end = row.valid_until ? date(row.valid_until) : "término não informado";
      period.textContent = (row.valid_from && Date.parse(row.valid_from) > now ? "Previsto · " : "") + start + " → " + end;
      const link = document.createElement("a");
      link.href = source;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Abrir comunicado oficial";
      alert.append(title, change, limits, period, link);
      list.append(alert);
    }
    if (!list.childNodes.length) list.textContent = "Nenhum comunicado verificado com link está disponível nos dados carregados.";
  }

  /* RESTRICOES */
/** restricoes — restriction coordinates. */
function restrictionCoordinates(row) {
    const point = row.location || row.coordinates || {};
    const latitude = Number(point.latitude ?? point.lat ?? row.latitude ?? row.lat);
    const longitude = Number(point.longitude ?? point.lng ?? row.longitude ?? row.lng);
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? [latitude, longitude] : null;
  }

  /** restricoes — criterios restricao veiculo. */
  function criteriosRestricaoVeiculo(row, truck) {
    const checks = [];
    if (row.restricted_vehicle_type === 'all') checks.push(true);
    else if (row.restricted_vehicle_type) checks.push(truck.vehicle_type ? truck.vehicle_type === row.restricted_vehicle_type : null);
    if (row.restricted_axles != null) checks.push(Number(truck.axles) > 0 ? Number(truck.axles) === Number(row.restricted_axles) : null);
    if (row.restricted_pbtc_above_t != null) checks.push(Number(truck.pbtc_t) > 0 ? Number(truck.pbtc_t) > Number(row.restricted_pbtc_above_t) : null);
    if (!checks.length) return 'unspecified';
    if (checks.includes(false)) return 'no';
    return checks.includes(null) ? 'unknown' : 'yes';
  }

  /** restricoes — descricao criterios restricao. */
  function descricaoCriteriosRestricao(row) {
    const parts = [];
    if (row.restricted_vehicle_type) parts.push(({all:'todos os caminhões',articulated:'carretas e combinações articuladas',rigid:'caminhões rígidos'})[row.restricted_vehicle_type] || row.restricted_vehicle_type);
    if (row.restricted_axles != null) parts.push(row.restricted_axles + ' eixos');
    if (row.restricted_pbtc_above_t != null) parts.push('PBTC acima de ' + row.restricted_pbtc_above_t + ' t');
    return parts.join(' + ');
  }

  /** restricoes — localizacoes restricao. */
  function localizacoesRestricao(row) {
    const locations = [];
    const start = restrictionCoordinates(row);
    if (start) locations.push(start);
    const end = row.end_location;
    if (end) locations.push([Number(end.latitude ?? end.lat), Number(end.longitude ?? end.lng)]);
    const geometry = row.geometry || row.path;
    if (Array.isArray(geometry)) locations.push(...geometry.map(value => [Number(value.latitude ?? value.lat), Number(value.longitude ?? value.lng)]));
    return locations.filter(point => point.every(Number.isFinite));
  }

  /** restricoes — estimar chegada restricao. */
  function estimarChegadaRestricao(row, route, agora = Date.now()) {
    const points = route?.geometry?.coordinates || [];
    const candidates = localizacoesRestricao(row);
    if (!points.length || !candidates.length) return null;
    const zoom = 16;
    const projected = candidates.map(p => map.project(L.latLng(p[0], p[1]), zoom));
    let best = {distance: Infinity, meters: 0};
    let total = 0;
    for (let i=1; i<points.length; i++) {
      const a = L.latLng(points[i-1][1],points[i-1][0]), b = L.latLng(points[i][1],points[i][0]);
      const pa = map.project(a,zoom), pb = map.project(b,zoom);
      const dx=pb.x-pa.x, dy=pb.y-pa.y, length=map.distance(a,b), square=dx*dx+dy*dy;
      for (let j=0;j<projected.length;j++) {
        const p=projected[j], fraction=square ? Math.max(0,Math.min(1,((p.x-pa.x)*dx+(p.y-pa.y)*dy)/square)) : 0;
        const nearest=map.unproject(L.point(pa.x+fraction*dx,pa.y+fraction*dy),zoom);
        const distance=map.distance(L.latLng(candidates[j][0],candidates[j][1]),nearest);
        if (distance<best.distance) best={distance,meters:total+length*fraction};
      }
      total+=length;
    }
    if (best.distance>350) return null;
    return new Date(agora + Math.max(0,Number(route.duration)||0)*1000*(best.meters/Math.max(1,total)));
  }

  /** restricoes — restricao vigente. */
  function restricaoVigente(row, arrival) {
    if (!arrival) return false;
    const from = row.valid_from instanceof Date ? row.valid_from.getTime() : Date.parse(row.valid_from || '');
    const until = row.valid_until instanceof Date ? row.valid_until.getTime() : Date.parse(row.valid_until || '');
    return (!Number.isFinite(from) || arrival.getTime() >= from) && (!Number.isFinite(until) || arrival.getTime() <= until);
  }

  /** restricoes — horario dentro da restricao. */
  function horarioDentroDaRestricao(row, route) {
    if (!row.blocked_hours_start || !row.blocked_hours_end) return false;
    const arrival = estimarChegadaRestricao(row, route);
    if (!restricaoVigente(row, arrival)) return false;
    /** restricoes — minutes. */
    const minutes = value => { const [h,m] = String(value).split(':').map(Number); return h*60+m; };
    const start=minutes(row.blocked_hours_start), end=minutes(row.blocked_hours_end);
    const current=arrival.getHours()*60+arrival.getMinutes();
    if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
    return start<=end ? current>=start && current<=end : current>=start || current<=end;
  }

  const relogioRestricaoSP = new Intl.DateTimeFormat('en-GB', {timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  /** restricoes — bloqueio horario na chegada. */
  function bloqueioHorarioNaChegada(row, instante) {
    if (!row.blocked_hours_start || !row.blocked_hours_end) return false;
    const parts=Object.fromEntries(relogioRestricaoSP.formatToParts(new Date(instante)).map(p=>[p.type,p.value]));
    /** restricoes — minutos. */
    const minutos=s=>{const [h,m]=String(s).split(':').map(Number);return h*60+m;};
    const a=minutos(row.blocked_hours_start), b=minutos(row.blocked_hours_end), t=Number(parts.hour)*60+Number(parts.minute);
    return Number.isFinite(a)&&Number.isFinite(b)&&(a===b ? false : a<b ? t>=a && t<b : t>=a || t<b);
  }
  /** restricoes — proxima liberacao cadastrada. */
  function proximaLiberacaoCadastrada(row, chegada) {
    if (!row.blocked_hours_start || !row.blocked_hours_end) return null;
    const base=Math.floor(chegada/60000)*60000;
    for(let i=1;i<=48*60;i++) {
      const t=base+i*60000;
      if (!bloqueioHorarioNaChegada(row,t)) return t;
    }
    return null;
  }
  let avaliacoesRotas = [], restricoesCarregadas = false, catalogoSPPronto = false;
  /** Preserva a margem zero e evita que um valor negativo reduza a altura do veículo. */
  function margemAltura(truck) {
    const valor = Number(truck.margin_m ?? 0.15);
    return Number.isFinite(valor) && valor >= 0 ? valor : 0.15;
  }

  /** Verifica os limites próximos da geometria com o perfil salvo neste aparelho. */
  function avaliarRestricoesOpcao(route, agora=Date.now()) {
    const truck=obterPerfilCaminhao(), bloqueios=[], incertezas=[];
    let dadosDisponiveis = restricoesCarregadas && catalogoSPPronto;
    try {
      for (const e of (globalThis.RestricoesCaminhoesSP?.analisarRota(route,undefined,agora) || [])) bloqueios.push(e);
    } catch (erro) {
      // Se uma fonte falhar, os limites físicos das demais ainda precisam ser avaliados.
      dadosDisponiveis = false;
      console.warn('Catálogo de SP indisponível', erro);
    }
    for (const row of restrictionRows) {
      if (!['official','verified','admin_verified'].includes(String(row.verification_status || '').toLowerCase()) || row.is_road_segment) continue;
      const criteria=criteriosRestricaoVeiculo(row,truck);
      const limits=[['max_height_m',Number(truck.height_m)>0 ? Number(truck.height_m)+margemAltura(truck) : 0],
        ['max_width_m',Number(truck.width_m)||0],['max_length_m',Number(truck.length_m)||0]];
      const hasLimits=limits.some(([key])=>row[key]!=null);
      const exceeds=limits.some(([key,value])=>row[key]!=null && value>0 && value>Number(row[key]));
      const missing=limits.some(([key,value])=>row[key]!=null && !(value>0));
      const scheduled=Boolean(row.blocked_hours_start && row.blocked_hours_end);
      if (criteria==='no' && !exceeds && !missing) continue;
      if (!scheduled && criteria==='unspecified' && !hasLimits) continue;
      const chegada=estimarChegadaRestricao(row,route,agora)?.getTime();
      if (!Number.isFinite(chegada) || !restricaoVigente(row,new Date(chegada))) continue;
      if (scheduled && !bloqueioHorarioNaChegada(row,chegada) && !exceeds && !missing) continue;
      const nome=row.road_name || row.name || 'Trecho cadastrado';
      const evento={nome,chegada,excedeDimensao:exceeds,liberacao:scheduled && !exceeds && !missing ? proximaLiberacaoCadastrada(row,chegada) : null};
      if (exceeds || (criteria==='yes' && !missing) || (criteria==='unspecified' && scheduled && !missing)) bloqueios.push(evento);
      else if (criteria==='unknown' || missing) incertezas.push(evento);
    }
    const perfilIncompleto = !['height_m','width_m','length_m'].every(key => Number(truck[key]) > 0);
    const curvas = globalThis.GPSSelecaoRotas?.analisarCurvas?.(route);
    const avisoMotor = situacaoDoMotor(route, truck);
    return {bloqueios,incertezas,perfilIncompleto,dadosDisponiveis,curvas,avisoMotor,duracao:route.duration,avaliadoEm:agora};
  }
  /** Impede utilizar uma alternativa com excesso de altura, largura ou comprimento detectado. */
  function impedirRotaIncompativel(avaliacao) {
    const limite = avaliacao.bloqueios.find(item => item.excedeDimensao);
    if (!limite) return false;
    aviso('Dimensões incompatíveis perto de ' + limite.nome + '. Confira o perfil e escolha outra rota.', 'error', 10000);
    return true;
  }

  /** restricoes — avaliar alternativas rotas. */
  function avaliarAlternativasRotas() {
    const agora=Date.now();
    avaliacoesRotas=routeAlternatives.map(r=>avaliarRestricoesOpcao(r,agora));
  }
  /** Destaca a conversão mais acentuada e a via de saída, quando informada. */
  function resumoCurvas(curvas) {
    if (!curvas?.destaques.length) return curvas?.incompleta ? 'Ângulos incompletos' : '';
    const maior = curvas.destaques.reduce((a,b) => (b.graus ?? 0) > (a.graus ?? 0) ? b : a);
    const total = curvas.destaques.length;
    const criticas=curvas.criticas?.length||0;
    const titulo = criticas ? criticas + (criticas===1 ? ' manobra crítica' : ' manobras críticas') : total === 1 ? '1 conversão para conferir' : total + ' conversões para conferir';
    const angulo = maior.graus == null ? '' : ' · ' + Math.round(maior.graus) + '°';
    const via = maior.via ? ' em ' + maior.via : '';
    return titulo + angulo + via + (curvas.incompleta ? ' · análise parcial' : '');
  }

  /** O aviso de dados parciais não exige resposta do motorista. */
  function avisoDaViagem(avaliacao) {
    const partes = [];
    if (avaliacao.avisoMotor || !avaliacao.dadosDisponiveis || avaliacao.perfilIncompleto || avaliacao.incertezas.length) {
      partes.push('Não foi possível verificar todas as restrições. Confira a sinalização.');
    }
    if (avaliacao.avisoMotor) partes.push(avaliacao.avisoMotor);
    if (GPSSelecaoRotas?.riscoCritico?.(avaliacao)) partes.push('Atenção: manobra crítica. Verifique o sentido da via e o espaço para o caminhão. Nunca entre na contramão.');
    else if (avaliacao.curvas?.destaques.length) partes.push('Confira o espaço nas conversões fechadas.');
    return partes.join(' ');
  }

  /** Combina os dados do veículo e as conversões sem transformar ângulo em proibição. */
  function descricaoAvaliacaoRota(indice) {
    const curvas = resumoCurvas(avaliacoesRotas[indice]?.curvas);
    return [descricaoLimitesRota(indice), curvas].filter(Boolean).join(' · ');
  }

  function descricaoLimitesRota(indice) {
    const a=avaliacoesRotas[indice];
    if (a?.bloqueios.some(item => item.excedeDimensao)) return 'Dimensões incompatíveis · navegação bloqueada';
    if (a?.bloqueios.length) return 'Restrição prevista · '+a.bloqueios.map(b=>b.nome).join(', ');
    if (!a || !a.dadosDisponiveis) return 'Verificação parcial · pode iniciar';
    if (a.perfilIncompleto) return 'Complete as dimensões do caminhão';
    if (a.incertezas.length) return 'Possível restrição · confira o perfil';
    return 'Sem bloqueio cadastrado previsto';
  }
  /** restricoes — informar liberacao rota. */
  function informarLiberacaoRota(indice) {
    const a=avaliacoesRotas[indice];
    if (!a?.bloqueios.length) return '';
    const format=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    return a.bloqueios.map(b=>b.nome+(Number.isFinite(b.liberacao) ? ' · liberação estimada no trecho às '+format.format(new Date(b.liberacao)) : ' · sem liberação prevista')).join(' | ');
  }
  /** restricoes — verificar restricoes da rota. Elementos: #routeDetails. */
  function verificarRestricoesDaRota(route) {
    const truck = obterPerfilCaminhao();
    const neededHeight = Number(truck.height_m || 0) + margemAltura(truck);
    const truckWidth = Number(truck.width_m || 0);
    const truckLength = Number(truck.length_m || 0);
    const alerts = [...(globalThis.RestricoesCaminhoesSP?.avaliarRota(route) || [])];
    for (const row of restrictionRows) {
      if (!['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase())) continue;
      const arrival = estimarChegadaRestricao(row, route);
      if (!arrival || !restricaoVigente(row, arrival)) continue;
      const mismatches = [];
      if (row.max_height_m != null && neededHeight > Number(row.max_height_m)) mismatches.push(`altura ${neededHeight.toFixed(2)} m > limite ${Number(row.max_height_m).toFixed(2)} m`);
      if (row.max_width_m != null && truckWidth && truckWidth > Number(row.max_width_m)) mismatches.push(`largura ${truckWidth.toFixed(2)} m > limite ${Number(row.max_width_m).toFixed(2)} m`);
      if (row.max_length_m != null && truckLength && truckLength > Number(row.max_length_m)) mismatches.push(`comprimento ${truckLength.toFixed(2)} m > limite ${Number(row.max_length_m).toFixed(2)} m`);
      if (mismatches.length) alerts.push(`Restrição próxima (${row.road_name || row.name || 'trecho'}): ${mismatches.join(', ')}.`);
      const criteria = criteriosRestricaoVeiculo(row, truck);
      const scheduled = !!(row.blocked_hours_start && row.blocked_hours_end);
      const active = !scheduled || horarioDentroDaRestricao(row, route);
      const target = row.road_name || row.name || 'este trecho';
      const scheduleText = scheduled ? ' (' + row.blocked_hours_start + '–' + row.blocked_hours_end + ')' : '';
      const segmentNote = row.end_location ? ' Confira a sinalização e todo o trecho cadastrado.' : '';
      if (criteria === 'yes' && active) alerts.push('Circulação restrita em ' + target + ': ' + descricaoCriteriosRestricao(row) + scheduleText + '.' + segmentNote);
      else if (criteria === 'unknown' && active) alerts.push('Possível restrição em ' + target + ': ' + descricaoCriteriosRestricao(row) + scheduleText + '. Complete o perfil do veículo.' + segmentNote);
      else if (scheduled && row.end_location && ['yes','unknown'].includes(criteria)) alerts.push('Restrição por horário em ' + target + ': ' + descricaoCriteriosRestricao(row) + scheduleText + '. Confira se estará no trecho durante o bloqueio.');
      else if (criteria === 'unspecified' && scheduled && active) alerts.push('Horário restrito previsto para ' + target + scheduleText + '.');
      const surface = String(row.surface || '').toLowerCase();
      if (['unpaved', 'dirt', 'terra', 'ground'].includes(surface)) alerts.push(`Trecho sem pavimento cadastrado próximo de ${row.road_name || row.name || 'sua rota'}. Consulte a rota alternativa antes de seguir.`);
    }
    const details = document.getElementById('routeDetails');
    details.querySelector('[data-route-restrictions]')?.remove();
    const mensagens = alerts.length ? alerts.map(alert => '⚠️ ' + alert) : [
      restrictionRows.length
        ? 'Nenhuma restrição cadastrada foi detectada perto desta opção. A base pode estar incompleta.'
        : 'Não há restrições verificadas carregadas para comparar esta rota.',
      'Rota calculada por serviço rodoviário genérico. Confirme medidas e sinalização local.'
    ];
    const secao = criarSecaoResumoRota('Restrições e avisos', mensagens);
    secao.dataset.routeRestrictions = '';
    details.append(secao);
  }

  /** restricoes — montar popup restricao. Operações: atualiza o conteúdo da tela. */
  function montarPopupRestricao(row) {
    const content = document.createElement('article');
    const title = document.createElement('strong');
    title.textContent = [row.road_name, row.km && `Km ${row.km}`, row.city, row.state_code].filter(Boolean).join(' · ') || row.name || 'Restrição de rodovia';
    content.append(title);
    const detail = document.createElement('p');
    detail.textContent = row.description || row.name || 'Restrição cadastrada para este trecho.';
    content.append(detail);
    const limits = [];
    if (row.max_height_m != null) limits.push(`Altura máxima: ${row.max_height_m} m`);
    if (row.max_width_m != null) limits.push(`Largura máxima: ${row.max_width_m} m`);
    if (row.max_length_m != null) limits.push(`Comprimento máximo: ${row.max_length_m} m`);
    const criteria = descricaoCriteriosRestricao(row);
    if (criteria) limits.push('Circulação proibida: ' + criteria);
    if (row.end_km) limits.push('KM final: ' + row.end_km);
    if (row.end_city) limits.push('Fim: ' + [row.end_city,row.end_state_code].filter(Boolean).join('/'));
    if (limits.length) {
      const limitsLine = document.createElement('p');
      limitsLine.textContent = limits.join(' · ');
      content.append(limitsLine);
    }
    if (row.blocked_hours_start || row.blocked_hours_end) {
      const hours = document.createElement('p');
      hours.textContent = `Restrição de horário: ${row.blocked_hours_start || '—'}–${row.blocked_hours_end || '—'}`;
      content.append(hours);
    }
    const validity = document.createElement('p');
    const from = row.valid_from instanceof Date ? row.valid_from.toLocaleString('pt-BR') : (row.valid_from || 'início não informado');
    const until = row.valid_until instanceof Date ? row.valid_until.toLocaleString('pt-BR') : (row.valid_until || 'término não informado');
    validity.textContent = `Vigência: ${from} → ${until}`;
    content.append(validity);
    return content;
  }

  /* EDICAO E MARCADORES */
/** edicao e marcadores — tipo alerta fixo. */
function tipoAlertaFixo(row) {
    const valor = String(row.alert_type || row.hazard_type || row.record_type || row.kind || row.type || '').toLowerCase().replace(/[ -]/g, '_');
    if (['radar', 'radar_fixo', 'speed_camera', 'fixed_speed_camera'].includes(valor)) return 'radar';
    if (['speed_bump', 'speed_hump', 'lombada', 'quebra_molas'].includes(valor)) return 'speed_bump';
    return null;
  }

  const correcoesCatalogoMapa = new Map();
  /** edicao e marcadores — chave ponto catalogo. */
  function chavePontoCatalogo(row, fonte) {
    if (!row || !fonte) return null;
    const p = restrictionCoordinates(row);
    if (!p) return null;
    const identidade = row.id || [row.state_code || row.uf || '',row.road_name || row.rodovia || '',row.name || row.nome || '',...p.map(n=>n.toFixed(6))].join('|');
    return encodeURIComponent(fonte + ':' + identidade);
  }

  /** edicao e marcadores — aplicar correcao catalogo. */
  function aplicarCorrecaoCatalogo(row, fonte) {
    const key = chavePontoCatalogo(row, fonte);
    if (!key) return null;
    const correction = correcoesCatalogoMapa.get(key);
    if (correction?.removed === true) return null;
    const patch = correction?.patch || {};
    const result = {...row,...patch,_gpsCatalogKey:key,_gpsCatalogSource:fonte};
    if (Number.isFinite(patch.latitude) && Number.isFinite(patch.longitude)) result.location = {latitude:patch.latitude,longitude:patch.longitude};
    if (fonte === 'escape') {
      result.rodovia = patch.road_name || row.rodovia;
      result.uf = patch.state_code || row.uf;
      result.municipio = patch.city || row.municipio;
    }
    return result;
  }

  /** edicao e marcadores — carregar correcoes catalogo. */
  async function carregarCorrecoesCatalogo(reutilizar = false) {
    if (!db) return;
    try {
      const snapshot = await lerCatalogoRodoviario('catalog_point_overrides',db.collection('catalog_point_overrides'),reutilizar);
      correcoesCatalogoMapa.clear();
      snapshot.docs.forEach(doc=>correcoesCatalogoMapa.set(doc.id,doc.data()));
    } catch (error) { console.warn('Correções de catálogo indisponíveis:',error.code || error.message); }
  }

  /** edicao e marcadores — dados ponto editavel. */
  function dadosPontoEditavel(row, layer) {
    if (row?._gpsEditCollection && row.id) return {collection:row._gpsEditCollection,id:row.id,layer};
    if (row?._gpsCatalogKey) return {catalog:true,row,layer};
    return null;
  }

  /** edicao e marcadores — abrir edicao catalogo mapa. Operações: pode exibir avisos, atualiza o conteúdo da tela, registra eventos. Elementos: #catalogPointEditPanel. */
  async function abrirEdicaoCatalogoMapa(point) {
    if (!masterPodeEditarMapa() || !db) return;
    const uid = currentUser.uid, row=point.row, key=row._gpsCatalogKey;
    const p = restrictionCoordinates(row);
    if (!key || !p) return;
    try {
      const role=await db.collection('admin_users').doc(uid).get({source:'server'});
      if (!role.exists || role.data()?.role !== 'master' || !masterPodeEditarMapa() || currentUser.uid !== uid) return aviso('A edição é exclusiva dos masters.', 'warn');
    } catch (error) { return aviso('Não foi possível confirmar a permissão de master.', 'error'); }
    if (adminRecordEdit && !window.confirm('Descartar a edição anterior?')) return;
    if (adminRecordEdit) cancelarEdicaoRegistroAdmin();
    point.layer?.closePopup?.();
    const panel=document.getElementById('catalogPointEditPanel');
    panel.replaceChildren();
    const heading=document.createElement('div'); heading.className='panel-header';
    const title=document.createElement('h2'); title.textContent='Editar ponto importado';
    const close=document.createElement('button'); close.className='btn close-btn'; close.type='button'; close.textContent='✕'; close.addEventListener('click',()=>fecharPaineis());
    heading.append(title,close);
    const note=document.createElement('p'); note.className='small'; note.textContent='A alteração será aplicada no GPS Caminhoneiro Seguro. A fonte original permanece intacta. Exclua somente se confirmar que o cadastro está incorreto.';
    const form=document.createElement('form'); form.className='admin-form card';
    const fields={};
    /** edicao e marcadores — field. Operações: atualiza o conteúdo da tela. */
    const field=(key,label,value,type='text',max=160)=>{
      const l=document.createElement('label'); l.textContent=label;
      const input=document.createElement('input'); input.type=type; input.value=value ?? ''; input.maxLength=max;
      if(type==='number') input.step='any';
      l.append(input); form.append(l); fields[key]=input;
    };
    field('name','Nome',row.name || row.nome || (row._gpsCatalogSource==='escape'?'Área de escape':'Ponto importado'));
    field('road_name','Rodovia',row.road_name || row.rodovia,'text',60);
    field('city','Cidade',row.city || row.municipio,'text',80);
    field('state_code','UF',row.state_code || row.uf,'text',2);
    field('latitude','Latitude',p[0],'number'); field('longitude','Longitude',p[1],'number');
    fields.latitude.required=true; fields.longitude.required=true;
    if (tipoAlertaFixo(row)==='radar') field('speed_limit_kmh','Limite de velocidade para caminhões (km/h)',row.speed_limit_kmh,'number');
    field('description','Descrição',row.description || row.observacao,'text',500);
    const status=document.createElement('p'); status.className='small'; status.setAttribute('aria-live','polite');
    const save=document.createElement('button'); save.type='submit'; save.className='btn full'; save.textContent='Salvar alterações';
    const remove=document.createElement('button'); remove.type='button'; remove.className='btn danger full'; remove.textContent='Excluir este ponto';
    const cancel=document.createElement('button'); cancel.type='button'; cancel.className='btn secondary full'; cancel.textContent='Cancelar edição'; cancel.addEventListener('click',()=>fecharPaineis());
    form.append(save,cancel,remove,status);panel.append(heading,note,form);
    let busy=false;
    /** edicao e marcadores — persist. Operações: atualiza o conteúdo da tela, pode exibir avisos. */
    async function persist(removed) {
      if (busy || !masterPodeEditarMapa() || currentUser.uid!==uid) return;
      const latitude=Number(fields.latitude.value), longitude=Number(fields.longitude.value);
      if (!removed && (!fields.latitude.value || !fields.longitude.value || !Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)) { status.textContent='Informe coordenadas válidas.'; return; }
      const patch={};
      if (!removed) {
        for(const k of ['name','road_name','city','state_code','description']) patch[k]=fields[k].value.trim();
        patch.state_code=patch.state_code.toUpperCase(); patch.latitude=latitude; patch.longitude=longitude;
        if(fields.speed_limit_kmh) {
          const speed=Number(fields.speed_limit_kmh.value);
          if(!fields.speed_limit_kmh.value || !Number.isFinite(speed)||speed<1||speed>200) {status.textContent='Informe um limite válido entre 1 e 200 km/h.';return;}
          patch.speed_limit_kmh=speed;
        }
      }
      if (removed && !window.confirm('Excluir este ponto importado do GPS? A fonte oficial será preservada.')) return;
      busy=true; save.disabled=true; remove.disabled=true; status.textContent='Salvando…';
      try {
        const ref=db.collection('catalog_point_overrides').doc(key);
        const roleRef=db.collection('admin_users').doc(uid);
        const auditRef=db.collection('admin_audit_logs').doc();
        const data={removed,patch,updated_at:firebase.firestore.FieldValue.serverTimestamp()};
        await db.runTransaction(async tx=>{
          const role=await tx.get(roleRef);
          if(!role.exists||role.data()?.role!=='master'||!masterPodeEditarMapa()||currentUser.uid!==uid) throw Error('Permissão de master necessária.');
          tx.set(ref,data);
          const auditRow=removed?{...row,location:{latitude:p[0],longitude:p[1]}}:{...row,...patch,location:{latitude,longitude}};
          const auditType=row.record_type||({pedagio:'toll',anp:'fuel_stations',escape:'escape_area'}[row._gpsCatalogSource])||row._gpsCatalogSource;
          tx.set(auditRef,criarRegistroAuditoria(removed?'delete':'update','catalog_point_overrides',key,auditRow,auditType));
        });
        correcoesCatalogoMapa.set(key,{removed,patch});
        try {localStorage.removeItem('gpsPublicRoadCatalog:v1:catalog_point_overrides');}catch{}
        fecharPaineis();
        await loadOfficialAlerts(true);
        renderizarAreasDeEscape(); renderPostosAnp();
        if(row._gpsCatalogSource==='osm-policia') agendarCarregamentoCamadasMapa();
        if(currentRoute) void loadRouteDetails(currentRoute);
        aviso(removed?'Ponto removido do GPS.':'Ponto corrigido no GPS.', 'ok');
      } catch(error) {
        status.textContent='Não foi possível salvar. '+(String(error.code).endsWith('permission-denied')?'Confira a publicação das regras do catálogo no Firebase.':(error.code||'Confira a conexão.'));
      } finally {busy=false;save.disabled=false;remove.disabled=false;}
    }
    form.addEventListener('submit',event=>{event.preventDefault();void persist(false);});
    remove.addEventListener('click',()=>void persist(true));
    abrirPainel('catalogPointEditPanel');
  }

  /** edicao e marcadores — registrar ponto editavel. */
  function registrarPontoEditavel(layer, row) {
    const point = dadosPontoEditavel(row,layer);
    if (!point) return layer;
    /** edicao e marcadores — register. */
    const register = () => {
      const element = layer.getElement?.();
      if (element) pontosEditaveisMapa.set(element, point);
    };
    layer.on('add', register);
    register();
    return layer;
  }
  /** edicao e marcadores — ponto editavel do evento. */
  function pontoEditavelDoEvento(event) {
    const element = event.target?.closest?.('.leaflet-marker-icon, .leaflet-interactive');
    return element ? pontosEditaveisMapa.get(element) : null;
  }
  /** edicao e marcadores — master pode editar mapa. */
  function masterPodeEditarMapa() {
    return temAcessoAoPainelAdmin() && currentAdminRole === 'master';
  }
  /** edicao e marcadores — abrir edicao ponto mapa. Operações: pode exibir avisos. */
  async function abrirEdicaoPontoMapa(point) {
    if (!masterPodeEditarMapa() || !db || !point) return;
    if (point.catalog) return abrirEdicaoCatalogoMapa(point);
    if (point.group) {
      map.setView(point.group.point, Math.min(17,Math.max(15,map.getZoom()+2)),{animate:false});
      aviso('Grupo expandido. Segure o ponto individual para editar.', 'ok'); return;
    }
    const uid = currentUser.uid;
    if (!['road_restrictions','road_clearances','road_segments','fuel_stations'].includes(point.collection)) return;
    point.layer.closePopup?.();
    try {
      const [role, snapshot] = await Promise.all([db.collection('admin_users').doc(uid).get({source:'server'}), db.collection(point.collection).doc(point.id).get({source:'server'})]);
      if (!role.exists || role.data()?.role !== 'master') { aviso('A edição pelo mapa é exclusiva dos masters.', 'warn'); return; }
      if (!masterPodeEditarMapa() || currentUser.uid !== uid) return;
      if (!snapshot.exists) { aviso('Este ponto não está mais cadastrado.', 'warn'); return; }
      const row = {...snapshot.data(), id:snapshot.id, collection:point.collection};
      if (adminRecordEdit && !window.confirm('Descartar a edição anterior e abrir este ponto?')) return;
      adminMapPointDraft = null;
      adminPinTarget = null;
      encerrarEdicaoRegistroAdmin();
      if (point.collection === 'fuel_stations') {
        abrirPainel('fuelPanel');
        await editarAssociacaoPosto(row.id, uid, row);
      } else {
        iniciarEdicaoRegistroAdmin(row);
        if (adminRecordEdit) adminRecordEdit.masterMapEditUid = uid;
      }
    } catch (error) {
      aviso('Não foi possível abrir este ponto para edição. Verifique a conexão e as permissões.', 'error');
      console.warn('Edição de ponto do mapa:', error.code || error.message);
    }
  }
  /** Desenha as restrições no mapa. */
  function renderRestrictionMarkers() {
    if (!restrictionLayer) return;
    restrictionLayer.clearLayers();
    globalThis.RestricoesCaminhoesSP?.desenhar(map, restrictionLayer, L);
    if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    for (const row of restrictionRows) {
      if (!['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase())) continue;
      if (row.is_road_segment || tipoAlertaFixo(row) || row.record_type === 'police_base') continue;
      const point = restrictionCoordinates(row);
      if (point) {
        registrarPontoEditavel(L.marker(point, {
          icon: L.divIcon({className: 'road-asset-marker road-asset-marker--restriction', html: roadPointIconHtml('truck_prohibited'), iconSize: [36,36], iconAnchor: [18,18]}),
          title: row.description || row.road_name || 'Restrição de rodovia'
        }).bindPopup(montarPopupRestricao(row)), row).addTo(restrictionLayer);
      }
      if (row.end_location) {
        const end = [Number(row.end_location.latitude ?? row.end_location.lat),Number(row.end_location.longitude ?? row.end_location.lng)];
        if (end.every(Number.isFinite)) registrarPontoEditavel(L.marker(end, {icon:L.divIcon({className:'road-asset-marker road-asset-marker--restriction',html:roadPointIconHtml('truck_prohibited'),iconSize:[36,36],iconAnchor:[18,18]}),title:'Fim da restrição'}).bindPopup(montarPopupRestricao(row)), row).addTo(restrictionLayer);
      }
      const line = row.geometry || row.path;
      if (Array.isArray(line) && line.length > 1) {
        const coordinates = line.map(value => [Number(value.latitude ?? value.lat), Number(value.longitude ?? value.lng)])
          .filter(value => value.every(Number.isFinite));
        if (coordinates.length > 1) {
          registrarPontoEditavel(L.polyline(coordinates, {color: '#ba3b35', weight: 7, dashArray: '5 7'})
            .bindPopup(montarPopupRestricao(row)), row).addTo(restrictionLayer);
        }
      }
    }
  }


  /** Exibe os alertas fixos da rodovia. Operações: atualiza o conteúdo da tela. */
  function renderFixedRoadAlerts() {
    if (!roadAlertLayer) return;
    roadAlertLayer.clearLayers();
    if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    const now = Date.now();
    const bounds = map.getBounds().pad(.25);
    for (const row of fixedRoadAlertRows) {
      if (!['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase())) continue;
      if (row.valid_from && Date.parse(row.valid_from) > now) continue;
      if (row.valid_until && Date.parse(row.valid_until) <= now) continue;
      const type = tipoAlertaFixo(row);
      const point = restrictionCoordinates(row);
      if (!type || !pontoNaJanelaMapa(point,bounds)) continue;
      const radar = type === 'radar';
      const label = radar ? 'Radar fixo' : 'Lombada ou quebra-molas';
      const iconName = radar ? 'speed_camera' : 'speed_bump';
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = row.name || label;
      const detail = document.createElement('p');
      const limit = Number(row.speed_limit_kmh);
      detail.textContent = [row.road_name, row.km && 'KM ' + row.km, row.city, row.state_code,
        limit > 0 ? (radar ? 'Limite caminhão ' : 'Velocidade recomendada ') + limit + ' km/h' : 'Velocidade não informada'
      ].filter(Boolean).join(' · ');
      popup.append(title, detail);
      if (row.source_url) {
        const source = document.createElement('a');
        source.href = row.source_url;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        source.textContent = 'Fonte do cadastro';
        popup.append(source);
      }
      const marker = L.marker(point, {
        icon: L.divIcon({className: 'road-asset-marker road-asset-marker--' + type, html: roadPointIconHtml(iconName), iconSize: [36,36], iconAnchor: [18,18]}),
        title: row.name || label
      }).bindPopup(popup);
      registrarPontoEditavel(marker, row).addTo(roadAlertLayer);
    }
  }

  /** Desenha os marcadores de pedágio. Operações: atualiza o conteúdo da tela. */
  function renderTollMarkers(targetLayer = tollLayer) {
    if (!targetLayer) return;
    targetLayer.clearLayers();
    if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    const validRows = combinarPedagios(pedagiosAnttDisponiveis).filter(row =>
      ['official','verified','admin_verified'].includes(String(row.verification_status || '').toLowerCase()) &&
      restrictionCoordinates(row)?.every(Number.isFinite)
    );
    for (const group of agruparPontosFixos(validRows, restrictionCoordinates)) {
      const groupedMarker = criarMarcadorGrupoFixo(group, 'pedágios');
      if (groupedMarker) { groupedMarker.addTo(targetLayer); continue; }
      const row = group.rows[0];
      const point = restrictionCoordinates(row);
      if (!point?.every(Number.isFinite)) continue;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = row.name || 'Praça de pedágio';
      const detail = document.createElement('p');
      detail.textContent = [row.road_name, row.km && 'KM ' + row.km, row.city, row.state_code,
        row.description].filter(Boolean).join(' · ');
      popup.append(title, detail);
      const axles = Number(obterPerfilCaminhao().axles || 0);
      let tariff = tarifaPedagioPorEixo(row,axles);
      if (tariff===null && !row.tariff_source_url && row.toll_price_per_axle != null && String(row.toll_price_per_axle).trim() !== '' &&
          Number.isFinite(Number(row.toll_price_per_axle)) && Number(row.toll_price_per_axle)>=0 && Number.isInteger(axles) && axles>=2 && axles<=9) {
        tariff = Number(row.toll_price_per_axle) * axles;
      }
      if (tariff != null && tariff !== '' && Number.isFinite(Number(tariff))) {
        const price = document.createElement('p');
        price.textContent = 'Estimativa para ' + axles + ' eixos: ' +
          Number(tariff).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
        popup.append(price);
      }
      if (row.tariff_source_url) {
        if (tariff===null && Number.isInteger(axles) && axles>=2 && axles<=9) {
          const line=document.createElement('p'); line.textContent='Tarifa não confirmada para '+axles+' eixos.'; popup.append(line);
        }
        if (row.tariff_effective_from) {
          const line=document.createElement('p'); line.textContent='Vigência da tabela: '+row.tariff_effective_from.split('-').reverse().join('/'); popup.append(line);
        }
        const note = document.createElement('p'); note.textContent = (row.toll_mode === 'free_flow' ? 'Pedágio eletrônico sem cancela. ' : '') + (row.tariff_note || 'Confirme a tarifa vigente com a concessionária.'); popup.append(note);
        const source = document.createElement('a'); source.href = row.tariff_source_url; source.target = '_blank'; source.rel = 'noopener noreferrer'; source.textContent = 'Tabela '+(row.tariff_source_name||'ANTT') + (row.tariff_source_updated_at ? ' · ' + row.tariff_source_updated_at.split('-').reverse().join('/') : ''); popup.append(source);
      }
      const marker = L.marker(point, {
        icon: L.divIcon({className:'road-asset-marker road-asset-marker--toll', html:roadPointIconHtml('toll'), iconSize:[36,36], iconAnchor:[18,18]}),
        title: row.name || 'Praça de pedágio'
      }).bindPopup(popup);
      registrarPontoEditavel(marker, row).addTo(targetLayer);
    }
  }

  /** edicao e marcadores — ponto na janela mapa. */
  function pontoNaJanelaMapa(point, bounds = map?.getBounds().pad(.25)) {
    return Boolean(point?.every(Number.isFinite) && (!bounds || bounds.contains(point)));
  }

  /** edicao e marcadores — agrupar pontos fixos. */
  function agruparPontosFixos(rows, getPoint) {
    if (!map) return [];
    const bounds = map.getBounds().pad(.25);
    const zoom = map.getZoom(); const groups = new Map();
    for (const row of rows) {
      const point = getPoint(row); if (!pontoNaJanelaMapa(point,bounds)) continue;
      if (zoom >= 15) { groups.set('single-' + groups.size, {rows:[row], point}); continue; }
      const pixel = map.project(point, zoom); const key = Math.floor(pixel.x / 68) + ':' + Math.floor(pixel.y / 68);
      const group = groups.get(key) || {rows:[], points:[]}; group.rows.push(row); group.points.push(point); groups.set(key, group);
    }
    return [...groups.values()].map(group => {
      if (group.point) return group;
      const latitude = group.points.reduce((sum, point) => sum + point[0], 0) / group.points.length;
      const longitude = group.points.reduce((sum, point) => sum + point[1], 0) / group.points.length;
      return {rows:group.rows, point:[latitude, longitude]};
    });
  }
  /** edicao e marcadores — criar marcador grupo fixo. */
  function criarMarcadorGrupoFixo(group, label) {
    if (group.rows.length < 2) return null;
    const marker = L.marker(group.point, {icon:L.divIcon({className:'fixed-point-cluster', html:'<span>' + group.rows.length + '</span>', iconSize:[48,48], iconAnchor:[24,24]}), title:group.rows.length + ' ' + label});
    marker.on('click', () => map.setView(group.point, Math.min(16, map.getZoom() + 2), {animate:true}));
    /** edicao e marcadores — register. */
    const register=()=>{const element=marker.getElement?.();if(element)pontosEditaveisMapa.set(element,{group,layer:marker});};
    marker.on('add',register);register();return marker;
  }

  const fonteRadaresPrf = 'https://www.gov.br/prf/pt-br/assuntos/fiscalizacao-de-velocidade/radares-fixos';
  let catalogoRadaresPrf;

  /* CATALOGOS */
/** catalogos — carregar radares prf. Operações: faz uma consulta de rede. */
function carregarRadaresPrf() {
    catalogoRadaresPrf ??= Promise.all(['./dados/radares-prf.json','./dados/radares-der-sp.json'].map(path =>
      fetch(path, {signal: AbortSignal.timeout(8000)}).then(resposta => {
        if (!resposta.ok) throw new Error('Catálogo de radares indisponível');
        return resposta.json();
      }).catch(() => [])))
      .then(partes => partes.flat())
      .then(radares => radares.map(row => ({
        id: `prf:${row.uf}:${row.rodovia}:${row.codigo}`,
        name: `${row.tipo_equipamento === 'REV' ? 'Lombada eletrônica' : 'Radar'} ${row.codigo}`,
        record_type: 'radar',
        verification_status: 'official',
        road_name: row.rodovia,
        km: row.km,
        city: row.municipio,
        state_code: row.uf,
        latitude: row.latitude,
        longitude: row.longitude,
        direction: row.sentido,
        description: [row.concessionaria, row.sentido].filter(Boolean).join(' · '),
        speed_limit_kmh: row.limite_pesado_kmh,
        source_url: row.fonte_url || fonteRadaresPrf
      })))
      .catch(() => {
        catalogoRadaresPrf = undefined;
        return [];
      });
    return catalogoRadaresPrf;
  }

  /** catalogos — correspondencias radar prf. */
  function correspondenciasRadarPrf(registro, oficiais) {
    const ponto = restrictionCoordinates(registro);
    if (tipoAlertaFixo(registro) !== 'radar' || !ponto) return [];
    const rodovia = /\bBR[\s-]*(\d{3})\b/i.exec(registro.road_name || '')?.[1];
    const uf = String(registro.state_code || '').trim().toUpperCase();
    const km = Number(String(registro.km ?? '').replace(',', '.'));
    return oficiais.filter(row =>
      (!uf || uf === row.state_code) &&
      (!rodovia || 'BR-' + rodovia === row.road_name) &&
      (registro.km == null || String(registro.km).trim() === '' || !Number.isFinite(km) ||
        row.km == null || Math.abs(row.km - km) <= 0.15) &&
      distanciaEntrePontos(...ponto, row.latitude, row.longitude) <= 50
    );
  }

  /** catalogos — combinar radares prf. */
  function combinarRadaresPrf(cadastrados, oficiais) {
    const associados = new Set();
    const agora = Date.now();
    const pontos = cadastrados.map(registro => {
      if (!['official', 'verified', 'admin_verified'].includes(String(registro.verification_status || '').toLowerCase()) ||
          (registro.valid_from && Date.parse(registro.valid_from) > agora) ||
          (registro.valid_until && Date.parse(registro.valid_until) <= agora)) return registro;
      const equivalentes = correspondenciasRadarPrf(registro, oficiais);
      if (equivalentes.length !== 1) return registro;
      const oficial = equivalentes[0];
      associados.add(oficial.id);
      return {
        ...registro,
        road_name: registro.road_name || oficial.road_name,
        km: registro.km ?? oficial.km,
        city: registro.city || oficial.city,
        state_code: registro.state_code || oficial.state_code,
        source_url: registro.source_url || oficial.source_url,
        speed_limit_kmh: registro.speed_limit_kmh ?? oficial.speed_limit_kmh
      };
    });
    return [...pontos, ...oficiais.filter(row => !associados.has(row.id))];
  }

  /** catalogos — oferecer dados radar prf. Elementos: #adminRadarPrf, #adminRecordType, #adminFormStatus. */
  async function oferecerDadosRadarPrf(registro) {
    const botao = document.getElementById('adminRadarPrf');
    botao.hidden = true;
    if (tipoAlertaFixo(registro) !== 'radar') return;
    const edicao = adminRecordEdit;
    const oficiais = await carregarRadaresPrf();
    if (adminRecordEdit !== edicao) return;
    const candidatos = correspondenciasRadarPrf(registro, oficiais);
    if (candidatos.length !== 1) return;
    const oficial = candidatos[0];
    botao.hidden = false;
    botao.onclick = () => {
      if (adminRecordEdit !== edicao || document.getElementById('adminRecordType').value !== 'radar') return;
      const campos = {
        adminRoadName: oficial.road_name, adminKm: oficial.km, adminCity: oficial.city,
        adminState: oficial.state_code, adminSource: oficial.source_url,
        adminRadarSpeedLimit: oficial.speed_limit_kmh
      };
      for (const [id, valor] of Object.entries(campos)) {
        if (valor != null && valor !== '') document.getElementById(id).value = valor;
      }
      setAdminFormStatus(document.getElementById('adminFormStatus'),
        'Dados da PRF preenchidos para revisão. Salve para aplicar ou enviar ao master.');
      botao.hidden = true;
    };
  }

  let alertasFixosCadastrados = [];
  let catalogoBasesPoliciaisPublicas;
  const basesPublicasPorArquivo = new Map();
  let basesPoliciaisFirestore = [];

  /** catalogos — carregar catalogo bases policiais publicas. Operações: faz uma consulta de rede. */
  function carregarCatalogoBasesPoliciaisPublicas() {
    catalogoBasesPoliciaisPublicas ??= Promise.all(
      ['./dados/bases-policiais-mg.json','./dados/bases-pmrv-mg-osm.json','./dados/bases-policiais-mt.json','./dados/bases-policiais-sp.json','./dados/bases-pmrv-sp-osm.json','./dados/bases-pmrv-sp-atlas.json','./dados/bases-policiais-pr.json','./dados/bases-policiais-sul.json','./dados/bases-policiais-br.json','./dados/bases-policiais-br-lote2.json','./dados/bases-policiais-br-lote3.json','./dados/bases-pmrv-br-lote4.json','./dados/bases-pmrv-br-lote5.json','./dados/bases-pmrv-ce-osm.json','./dados/bases-pmrv-es.json'].map(path =>
        fetch(path,{signal:AbortSignal.timeout(5000)}).then(response => {
          if (!response.ok) throw new Error('HTTP '+response.status);
          return response.json();
        }).then(rows=>{
          if(!Array.isArray(rows))throw new Error('Catálogo inválido');
          basesPublicasPorArquivo.set(path,rows);
          return {rows,ok:true};
        }).catch(error => {
          console.warn('Catálogo de bases indisponível:',path,error.message);
          return {rows:basesPublicasPorArquivo.get(path)||[],ok:false};
        })
      )
    ).then(parts => {
      if (parts.some(part => !part.ok)) catalogoBasesPoliciaisPublicas = undefined;
      return parts.flatMap(part=>part.rows);
    })
      .then(rows => {
        if (!Array.isArray(rows)) throw new Error('Catálogo inválido');
        return rows.filter(row => row.record_type === 'police_base' && ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'].includes(row.state_code) &&
          ['official','mapped'].includes(row.verification_status) && row.id && (()=>{
          const p=restrictionCoordinates(row);
          return p?.every(Number.isFinite)&&p[0]>=-34&&p[0]<=6&&p[1]>=-74&&p[1]<=-28;
        })());
      }).catch(error => {
        console.warn('Catálogo público de bases indisponível:',error.message);
        catalogoBasesPoliciaisPublicas = undefined;
        return [];
      });
    return catalogoBasesPoliciaisPublicas;
  }

  /** Identificação explícita do órgão: proximidade não une PRF e PMRV. */
  function orgaoBasePolicial(row) {
    if (['PRF','PMRV'].includes(row.police_agency)) return row.police_agency;
    const n=String(row.name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
    if (/\bPRF\b|POLICIA RODOVIARIA FEDERAL/.test(n)) return 'PRF';
    if (/\bPMRV\b|\bBPRV\b|\bPRE\b|POLICIA RODOVIARIA MILITAR|POLICIA MILITAR RODOVIARIA|POLICIA RODOVIARIA ESTADUAL|PM RODOVIARIA/.test(n)) return 'PMRV';
    return null;
  }
  /** catalogos — combinar bases policiais. */
  function combinarBasesPoliciais(cadastradas, catalogo) {
    const resultado = [...cadastradas];
    for (const row of catalogo) {
      const p = restrictionCoordinates(row);
      if (!p || resultado.some(existing => {
        if (!['official','verified','admin_verified','mapped'].includes(String(existing.verification_status || '').toLowerCase())) return false;
        if(existing.id && row.id && existing.id===row.id)return true;
        const a=orgaoBasePolicial(existing), b=orgaoBasePolicial(row);
        if(a&&b&&a!==b)return false;
        const q = restrictionCoordinates(existing);
        return q && distanciaBasesPoliciaisMetros(p,q) <= 150;
      })) continue;
      resultado.push(row);
    }
    return resultado;
  }

  let locaisDescansoSp = [];
  let consultaLocaisDescansoSp;
  /** catalogos — carregar locais descanso sp. Operações: faz uma consulta de rede. */
  function carregarLocaisDescansoSp() {
    consultaLocaisDescansoSp ??= Promise.all(['./dados/locais-descanso-sp.json','./dados/locais-descanso-pr.json','./dados/locais-descanso-sul.json','./dados/bases-apoio-sul-antt.json','./dados/oficinas-caminhoes-sul.json','./dados/postos-pesagem-sul-antt.json','./dados/locais-apoio-ms.json'].map(path =>
      fetch(path, {signal: AbortSignal.timeout(8000)}).then(response => {
        if (!response.ok) throw new Error('Catálogo de descanso indisponível: '+path);
        return response.json();
      }).catch(error => { console.warn(error); return []; })
    )).then(parts => parts.flat().filter(row => ['SP','PR','SC','RS','MS'].includes(row.state_code) &&
        ['PPA', 'PPD', 'LRD', 'SAU', 'OFICINA', 'PPV'].includes(row.place_category) && restrictionCoordinates(row)?.every(Number.isFinite)))
      .catch(error => { consultaLocaisDescansoSp = undefined; console.warn(error); return []; });
    return consultaLocaisDescansoSp;
  }

  // Cache exclusivamente de catálogos rodoviários públicos/verificados. Nunca de permissões.
  const CACHE_CATALOGO_RODOVIARIO_MS = 10*60000;
  const consultasCatalogoRodoviario = new Map();
  /** catalogos — ler catalogo rodoviario. Operações: lê dados locais, grava dados locais. */
  async function lerCatalogoRodoviario(nome, query, reutilizar = false) {
    const key = 'gpsPublicRoadCatalog:v1:' + nome;
    if (reutilizar) {
      try {
        const cache = JSON.parse(localStorage.getItem(key) || 'null');
        if (cache && Array.isArray(cache.rows) && Date.now()-cache.at >= 0 && Date.now()-cache.at < CACHE_CATALOGO_RODOVIARIO_MS) {
          return {docs:cache.rows.map(row=>({id:row.id,data:()=>row.data})),metadata:{fromCache:true},cacheRecente:true};
        }
      } catch {}
    } else { try { localStorage.removeItem(key); } catch {} }
    if (consultasCatalogoRodoviario.has(nome)) {
      if (reutilizar) return consultasCatalogoRodoviario.get(nome);
      await consultasCatalogoRodoviario.get(nome).catch(()=>{});
    }
    const promise = query.get().then(snapshot => {
      if (!snapshot.metadata?.fromCache) {
        try {
          const rows = snapshot.docs.map(doc=>({id:doc.id,data:doc.data()}));
          const serialized = JSON.stringify({at:Date.now(),rows},(k,value)=> {
            if (value && typeof value === 'object' && Number.isFinite(value.seconds) && Number.isFinite(value.nanoseconds) && (k==='valid_from'||k==='valid_until')) return new Date(value.seconds*1000+value.nanoseconds/1e6).toISOString();
            return value;
          });
          if (serialized.length<1500000) localStorage.setItem(key,serialized);
        } catch {}
      }
      return snapshot;
    });
    consultasCatalogoRodoviario.set(nome,promise);
    try { return await promise; } finally { if (consultasCatalogoRodoviario.get(nome)===promise) consultasCatalogoRodoviario.delete(nome); }
  }
  /** catalogos — load official alerts. */
  async function loadOfficialAlerts(reutilizar = false) {
    void globalThis.RestricoesCaminhoesSP?.carregar().then(dados => {
      catalogoSPPronto = Boolean(dados);
      if (!dados) return;
      if (routeAlternatives.length) { avaliarAlternativasRotas(); exibirAlternativasDeRota(); }
      renderRestrictionMarkers();
      if (currentRoute) verificarRestricoesDaRota(currentRoute);
    });
    const correcoes = carregarCorrecoesCatalogo(reutilizar);
    const consultaDescanso = carregarLocaisDescansoSp();
    const radaresPrf = carregarRadaresPrf();
    const basesPublicas = carregarCatalogoBasesPoliciaisPublicas();
    try {
      const snapshot = await lerCatalogoRodoviario("road_restrictions",db.collection("road_restrictions").limit(500),reutilizar);
      const roadRows = snapshot.docs.map(doc => {
        const row = doc.data();
        return {...row, id: doc.id, _gpsEditCollection:'road_restrictions', source: row.source_url,
          valid_from: row.valid_from?.toDate?.() ?? row.valid_from,
          valid_until: row.valid_until?.toDate?.() ?? row.valid_until};
      });
      alertasFixosCadastrados = roadRows.filter(row => tipoAlertaFixo(row));
      roadTollRows = roadRows.filter(row => String(row.record_type || '').toLowerCase() === 'toll');
      basesPoliciaisFirestore = roadRows.filter(row => String(row.record_type || '').toLowerCase() === 'police_base');
      roadsidePlaceRows = roadRows.filter(row => ['restaurant', 'snack_bar', 'cabana', 'dealership', 'tire_shop', 'truck_workshop', 'auto_electrician', 'truck_accessories', 'road_support_base', 'parking','truck_gate', 'weigh_station'].includes(String(row.record_type || '').toLowerCase()));
      officialRoadRows = roadRows.filter(row => !tipoAlertaFixo(row) && !['toll', 'police_base', 'restaurant', 'snack_bar', 'cabana', 'dealership', 'tire_shop', 'truck_workshop', 'auto_electrician', 'truck_accessories', 'road_support_base', 'parking','truck_gate', 'weigh_station'].includes(String(row.record_type || '').toLowerCase()));
      restrictionRows = [...officialRoadRows, ...roadSegmentRows.map(row => ({...row, surface: row.surface || 'unpaved', is_road_segment: true}))];
      officialRoadError = Boolean(snapshot.metadata?.fromCache && !snapshot.cacheRecente) || snapshot.docs.length >= 500;
      restricoesCarregadas = !officialRoadError;
    } catch {
      officialRoadError = true;
      restricoesCarregadas = false;
    }
    await correcoes;
    locaisDescansoSp = (await consultaDescanso).map(row=>aplicarCorrecaoCatalogo(row,'servico')).filter(Boolean);
    policeBaseRows = combinarBasesPoliciais(basesPoliciaisFirestore, (await basesPublicas).map(row=>aplicarCorrecaoCatalogo(row,'policia')).filter(Boolean));
    fixedRoadAlertRows = combinarRadaresPrf(alertasFixosCadastrados, (await radaresPrf).map(row=>aplicarCorrecaoCatalogo(row,'radar')).filter(Boolean));
    if (document.body.classList.contains('navigation-mode')) iniciarServicoNativoDeNavegacao();
    else sincronizarMonitoramentoNativo(true);
    renderRestrictionMarkers();
    renderTollMarkers();
    void carregarPedagiosAntt().then(() => renderTollMarkers());
    renderFixedRoadAlerts();
    renderOfficialRoadAlerts();
    renderAdminPoliceBaseMarkers();
    renderRoadsidePlaceMarkers();
    renderizarAreasDeEscape();
    renderPostosAnp();
    if (routeAlternatives.length) { avaliarAlternativasRotas(); exibirAlternativasDeRota(); }
    atualizarSugestoesAbertas();
  }

  /** catalogos — render roadside place markers. Operações: atualiza o conteúdo da tela, registra eventos. */
  function renderRoadsidePlaceMarkers(targetLayer = roadsidePlaceLayer) {
    if (!targetLayer) return;
    targetLayer.clearLayers();
    if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    const config = {
      restaurant: {label: 'Restaurante', icon: 'restaurant'},
      snack_bar: {label: 'Lanchonete', icon: 'fastfood'},
      cabana: {label: 'Cabana', icon: 'cabin'},
      dealership: {label: 'Concessionária', icon: 'store'},
      tire_shop: {label: 'Borracharia', icon: 'tire_repair'},
      truck_workshop: {label: 'Oficina mecânica para carreta', icon: 'handyman'},
      auto_electrician: {label: 'Autoelétrico', icon: 'electrical_services'},
      truck_accessories: {label: 'Acessórios', icon: 'shopping_bag'},
      road_support_base: {label: 'Base de apoio da rodovia', icon: 'support'},
      weigh_station: {label: 'Balança fixa', icon: 'weigh_scale'},
      truck_gate: {label: 'Portaria de carga ou descarga', icon:'location_on'},
      parking: {label: 'Estacionamento', icon: 'local_parking'}
    };
    const validRows = [...roadsidePlaceRows, ...locaisDescansoSp].filter(row => config[String(row.record_type || '').toLowerCase()] && ['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase()) && restrictionCoordinates(row)?.every(Number.isFinite));
    for (const group of agruparPontosFixos(validRows, restrictionCoordinates)) {
      const groupedMarker = criarMarcadorGrupoFixo(group, 'serviços'); if (groupedMarker) { groupedMarker.addTo(targetLayer); continue; }
      const row = group.rows[0]; const type = String(row.record_type || '').toLowerCase();
      const item = config[type]; const point = restrictionCoordinates(row);
      if (!item || !point || !point.every(Number.isFinite)) continue;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = row.name || item.label;
      const detail = document.createElement('p');
      detail.textContent = [row.road_name, row.km != null && String(row.km).trim() !== '' ? 'KM ' + row.km : '', row.city, row.state_code, row.description].filter(Boolean).join(' · ');
      if (type === 'weigh_station') {
        const days = ["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"];
        const schedule = row.weigh_24h ? 'Previsão 24h' : row.weigh_start && row.weigh_end ? row.weigh_start+'–'+row.weigh_end : 'Horário previsto não informado';
        detail.textContent += ' · '+['Local fixo, operação não confirmada',row.weigh_direction,row.weigh_operator,schedule,
          row.weigh_days?.length ? row.weigh_days.map(d=>days[d]).join(', ') : 'Dias não informados'].filter(Boolean).join(' · ');
      }
      const actions = document.createElement('div'); actions.className = 'map-place-actions';
      const reviewsButton = document.createElement('button'); reviewsButton.type = 'button'; reviewsButton.className = 'btn secondary'; reviewsButton.textContent = 'Ver avaliações';
      const routeButton = document.createElement('button'); routeButton.type = 'button'; routeButton.className = 'btn secondary'; routeButton.textContent = 'Traçar rota até aqui';
      const reviewsPanel = document.createElement('div'); reviewsPanel.className = 'fixed-place-reviews'; reviewsPanel.hidden = true;
      const reviewSummary = document.createElement('strong'); reviewSummary.textContent = 'Avaliações';
      const reviewList = document.createElement('div');
      const reviewForm = document.createElement('form'); reviewForm.className = 'fixed-place-review-form';
      const reviewRating = document.createElement('select'); reviewRating.setAttribute('aria-label','Sua nota');
      for (const [value,label] of [['5','★★★★★ — Muito bom'],['4','★★★★ — Bom'],['3','★★★ — Regular'],['2','★★ — Ruim'],['1','★ — Muito ruim']]) { const option=document.createElement('option'); option.value=value; option.textContent=label; reviewRating.append(option); }
      const reviewComment = document.createElement('textarea'); reviewComment.maxLength=300; reviewComment.rows=2; reviewComment.placeholder='Comentário opcional'; reviewComment.setAttribute('aria-label','Comentário opcional');
      const reviewSave = document.createElement('button'); reviewSave.type='submit'; reviewSave.className='btn'; reviewSave.textContent='Salvar avaliação';
      reviewForm.append(reviewRating, reviewComment, reviewSave); reviewsPanel.append(reviewSummary, reviewList, reviewForm);
      reviewsButton.addEventListener('click', event => { event.stopPropagation(); reviewsPanel.hidden = !reviewsPanel.hidden; if (!reviewsPanel.hidden) void carregarAvaliacoesServico(row, reviewSummary, reviewList, reviewRating, reviewComment); });
      routeButton.addEventListener('click', event => { event.stopPropagation(); routeToFixedPoint(row.name || item.label, point[0], point[1]); });
      reviewForm.addEventListener('submit', event => void salvarAvaliacaoServico(event, row, reviewSummary, reviewList, reviewRating, reviewComment));
      actions.append(reviewsButton, routeButton);
      popup.append(title, detail);
      if (row.place_category) {
        const source = officialSource(row);
        if (source) {
          const link = document.createElement('a'); link.href = source; link.target = '_blank'; link.rel = 'noopener noreferrer';
          link.textContent = 'Fonte: Ministério dos Transportes'; popup.append(link);
        }
      }
      if (type !== 'weigh_station') globalThis.prePerfisGPS?.montar(popup,row);
      popup.append(actions, reviewsPanel);
      registrarPontoEditavel(L.marker(point, {
        icon: L.divIcon({className: 'road-asset-marker road-asset-marker--' + type, html: roadPointIconHtml(item.icon), iconSize: [36,36], iconAnchor: [18,18]}),
        title: row.name || item.label
      }).bindPopup(popup), row).addTo(targetLayer);
    }
  }

  /** catalogos — carregar avaliacoes servico. Operações: pode exibir avisos, atualiza o conteúdo da tela. */
  async function carregarAvaliacoesServico(row, summary, list, ratingInput, commentInput) {
    if (!currentUser || !db) { aviso('Entre na sua conta para consultar e avaliar este local.', 'warn'); abrirPainel('accountPanel'); return; }
    summary.textContent = 'Carregando avaliações…'; list.replaceChildren();
    try {
      const snapshot = await db.collection('roadside_place_reviews').where('place_id', '==', row.id).limit(100).get();
      const reviews = snapshot.docs.map(doc => doc.data());
      const average = reviews.length ? reviews.reduce((sum, item) => sum + Number(item.rating || 0), 0) / reviews.length : 0;
      summary.textContent = reviews.length ? '★ ' + average.toFixed(1).replace('.', ',') + ' de 5 · ' + reviews.length + (reviews.length === 1 ? ' avaliação' : ' avaliações') : 'Ainda sem avaliações';
      reviews.sort((a,b) => (b.updated_at?.toMillis?.() || 0) - (a.updated_at?.toMillis?.() || 0));
      for (const review of reviews) { const item=document.createElement('div'); item.className='fixed-place-review'; const score=document.createElement('strong'); score.textContent='★'.repeat(Math.max(1,Math.min(5,Number(review.rating)||1)))+' · '+Number(review.rating||0)+'/5'; item.append(score); if(review.comment){const comment=document.createElement('p');comment.className='small';comment.textContent=review.comment;item.append(comment);} list.append(item); }
      const own = await db.collection('roadside_place_reviews').doc(row.id + '_' + currentUser.uid).get();
      if (own.exists) { ratingInput.value=String(own.data().rating||5); commentInput.value=own.data().comment||''; }
    } catch (error) { summary.textContent='Avaliações indisponíveis no momento.'; console.warn('Avaliações de serviços indisponíveis:',error.code||error.message); }
  }

  /** catalogos — salvar avaliacao servico. Operações: pode exibir avisos. */
  async function salvarAvaliacaoServico(event, row, summary, list, ratingInput, commentInput) {
    event.preventDefault();
    if (!currentUser || !db) return aviso('Entre na sua conta para avaliar este local.', 'warn');
    const ref=db.collection('roadside_place_reviews').doc(row.id + '_' + currentUser.uid);
    try {
      const existing=await ref.get(); const now=firebase.firestore.FieldValue.serverTimestamp();
      await ref.set({place_id:row.id,user_id:currentUser.uid,rating:Number(ratingInput.value),comment:commentInput.value.trim(),created_at:existing.exists?existing.data().created_at:now,updated_at:now});
      aviso('Avaliação salva.', 'ok'); await carregarAvaliacoesServico(row,summary,list,ratingInput,commentInput);
    } catch (error) { aviso('Não foi possível salvar a avaliação. Tente novamente.', 'error'); console.warn('Falha ao salvar avaliação do serviço:',error.code||error.message); }
  }

  /** catalogos — render admin police base markers. Operações: atualiza o conteúdo da tela. */
  function renderAdminPoliceBaseMarkers() {
    if (!policeLayer || !map) return;
    policeLayer.eachLayer(layer => {
      if (layer.options?.adminPoliceBaseId) policeLayer.removeLayer(layer);
    });
    if (map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    const bounds = map.getBounds().pad(.25);
    for (const row of policeBaseRows) {
      if (!['official', 'verified', 'admin_verified', 'mapped'].includes(String(row.verification_status || '').toLowerCase())) continue;
      const point = restrictionCoordinates(row);
      if (!pontoNaJanelaMapa(point,bounds)) continue;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = row.name || 'Base policial cadastrada';
      const detail = document.createElement('p');
      detail.textContent = [row.road_name, row.km != null && String(row.km).trim() !== '' ? 'KM ' + row.km : '', row.city, row.state_code, row.description].filter(Boolean).join(' · ');
      popup.append(title, detail);
      registrarPontoEditavel(L.marker(point, {
        icon: L.divIcon({className:'police-base-icon', html:roadPointIconHtml('local_police'), iconSize:[34,34], iconAnchor:[17,17]}),
        title: row.name || 'Base policial cadastrada',
        zIndexOffset: 1000,
        adminPoliceBaseId: row.id
      }).bindPopup(popup), row).addTo(policeLayer);
    }
  }

  /* FILA E ACESSO */
/** fila e acesso — registrar usuario no diretorio. */
async function registrarUsuarioNoDiretorio(user) {
    if (!db || !user || !user.uid) return;
    try {
      const ref = db.collection('registered_users').doc(user.uid);
      const existing = await ref.get();
      const now = firebase.firestore.FieldValue.serverTimestamp();
      const profile = {
        uid: user.uid,
        email: String(user.email || '').slice(0, 254),
        display_name: String(user.displayName || '').slice(0, 120),
        updated_at: now,
        last_seen_at: now
      };
      if (!existing.exists) profile.created_at = now;
      await ref.set(profile, {merge: true});
    } catch (error) {
      console.warn('Não foi possível atualizar o diretório de usuários:', error.code || error.message);
    }
  }

  const ADMIN_POINTS_QUEUE_PREFIX = 'gpsAdminPendingPoints:';

  /** fila e acesso — chave fila pontos admin. */
  function chaveFilaPontosAdmin(uid = currentUser?.uid) {
    return uid ? ADMIN_POINTS_QUEUE_PREFIX + uid : null;
  }

  /** fila e acesso — ler fila pontos admin. Operações: lê dados locais. */
  function lerFilaPontosAdmin(uid = currentUser?.uid) {
    const key = chaveFilaPontosAdmin(uid);
    if (!key) return [];
    try {
      const rows = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(rows) ? rows.filter(row => row && row.uid === uid) : [];
    } catch {
      return [];
    }
  }

  /** fila e acesso — salvar fila pontos admin. Operações: grava dados locais. */
  function salvarFilaPontosAdmin(rows, uid = currentUser?.uid) {
    const key = chaveFilaPontosAdmin(uid);
    if (!key) throw new Error('Não há usuário conectado para guardar o cadastro.');
    localStorage.setItem(key, JSON.stringify(rows));
    atualizarResumoPontosAdminPendentes();
  }

  /** fila e acesso — serializar ponto offline. */
  function serializarPontoOffline(value) {
    if (value == null || typeof value !== 'object') return value;
    if (value instanceof firebase.firestore.GeoPoint) {
      return {__gpsOfflineType:'GeoPoint', latitude:value.latitude, longitude:value.longitude};
    }
    if (value instanceof firebase.firestore.Timestamp) {
      return {__gpsOfflineType:'Timestamp', seconds:value.seconds, nanoseconds:value.nanoseconds};
    }
    if (value instanceof Date) return {__gpsOfflineType:'Date', value:value.toISOString()};
    if (Array.isArray(value)) return value.map(serializarPontoOffline);
    const result = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) result[key] = serializarPontoOffline(item);
    }
    return result;
  }

  /** fila e acesso — restaurar ponto offline. */
  function restaurarPontoOffline(value) {
    if (value == null || typeof value !== 'object') return value;
    if (value.__gpsOfflineType === 'GeoPoint') {
      return new firebase.firestore.GeoPoint(Number(value.latitude), Number(value.longitude));
    }
    if (value.__gpsOfflineType === 'Timestamp') {
      return new firebase.firestore.Timestamp(Number(value.seconds), Number(value.nanoseconds) || 0);
    }
    if (value.__gpsOfflineType === 'Date') return new Date(value.value);
    if (Array.isArray(value)) return value.map(restaurarPontoOffline);
    const result = {};
    for (const [key, item] of Object.entries(value)) result[key] = restaurarPontoOffline(item);
    return result;
  }

  /** fila e acesso — enfileirar ponto admin. */
  function enfileirarPontoAdmin(entry) {
    const uid = currentUser?.uid;
    if (!uid) throw new Error('Entre com a conta administrativa para guardar o ponto.');
    const rows = lerFilaPontosAdmin(uid);
    rows.push({...entry, id:criarIdLocal(), uid, queuedAt:Date.now()});
    salvarFilaPontosAdmin(rows, uid);
  }

  /** fila e acesso — atualizar resumo pontos admin pendentes. Operações: atualiza o conteúdo da tela. Elementos: #pendingAdminPointsCard, #pendingAdminPointsSummary, #syncAdminPointsButton. */
  function atualizarResumoPontosAdminPendentes() {
    const card = document.getElementById('pendingAdminPointsCard');
    const summary = document.getElementById('pendingAdminPointsSummary');
    const button = document.getElementById('syncAdminPointsButton');
    if (!card || !summary || !button) return;
    const rows = lerFilaPontosAdmin();
    card.hidden = rows.length === 0;
    if (!rows.length) return;
    const online = navigator.onLine;
    summary.textContent = online
      ? rows.length + (rows.length === 1 ? ' ponto aguardando sincronização.' : ' pontos aguardando sincronização.')
      : rows.length + (rows.length === 1 ? ' ponto guardado neste aparelho.' : ' pontos guardados neste aparelho.') + ' Serão enviados quando a internet voltar.';
    button.disabled = !online || !currentUser;
    button.textContent = online ? 'Sincronizar pontos agora' : 'Aguardando internet…';
  }

  let sincronizacaoPontosAdminEmAndamento = false;
  /** fila e acesso — sincronizar pontos admin pendentes. Operações: pode exibir avisos, atualiza o conteúdo da tela. Elementos: #pendingAdminPointsSummary. */
  async function sincronizarPontosAdminPendentes() {
    if (!currentUser || !db || !navigator.onLine || sincronizacaoPontosAdminEmAndamento) {
      atualizarResumoPontosAdminPendentes();
      return;
    }
    const uid = currentUser.uid;
    const rows = lerFilaPontosAdmin(uid);
    if (!rows.length) {
      atualizarResumoPontosAdminPendentes();
      return;
    }
    sincronizacaoPontosAdminEmAndamento = true;
    const concluidos = new Set();
    try {
      for (const row of rows) {
        if (currentUser?.uid !== uid || !navigator.onLine) break;
        try {
          if (row.kind === 'create' || row.kind === 'update') {
            const record = restaurarPontoOffline(row.record);
            record.updated_at = firebase.firestore.FieldValue.serverTimestamp();
            if (row.kind === 'create') record.created_at = firebase.firestore.FieldValue.serverTimestamp();
            const audit = restaurarPontoOffline(row.audit);
            audit.created_at = firebase.firestore.FieldValue.serverTimestamp();
            const batch = db.batch();
            const recordRef = db.collection(row.collection).doc(row.documentId);
            if (row.kind === 'update') batch.set(recordRef, record, {merge:true});
            else batch.set(recordRef, record);
            batch.set(db.collection('admin_audit_logs').doc(row.auditId), audit);
            await batch.commit();
          } else if (row.kind === 'admin_update_request') {
            const request = restaurarPontoOffline(row.request);
            request.created_at = firebase.firestore.FieldValue.serverTimestamp();
            if (request.proposed_data) request.proposed_data.updated_at = firebase.firestore.FieldValue.serverTimestamp();
            await db.collection('admin_update_requests').doc(row.requestId).set(request);
          } else {
            throw new Error('Tipo de cadastro offline desconhecido.');
          }
          concluidos.add(row.id);
        } catch (error) {
          console.warn('Ponto administrativo aguardando sincronização:', error.code || error.message);
          break;
        }
      }
    } finally {
      if (currentUser?.uid === uid && concluidos.size) {
        salvarFilaPontosAdmin(rows.filter(row => !concluidos.has(row.id)), uid);
      }
      sincronizacaoPontosAdminEmAndamento = false;
      atualizarResumoPontosAdminPendentes();
    }
    if (concluidos.size && currentUser?.uid === uid) {
      aviso(concluidos.size + (concluidos.size === 1
        ? ' ponto sincronizado com sucesso.'
        : ' pontos sincronizados com sucesso.'), 'ok', 7000);
      const colecoes = new Set(rows.filter(row => concluidos.has(row.id)).map(row => row.collection));
      if (colecoes.has('road_restrictions')) await loadOfficialAlerts();
      if (colecoes.has('road_clearances')) await carregarViadutosOficiais();
      if (colecoes.has('road_segments')) await carregarSegmentosAdministrativos();
      await carregarRegistrosAdmin();
    } else if (rows.length) {
      const summary = document.getElementById('pendingAdminPointsSummary');
      if (summary) summary.textContent = 'Os pontos continuam guardados neste aparelho. A sincronização será tentada novamente quando a conexão ou a autorização estiver disponível.';
    }
  }

  /** fila e acesso — carregar acesso admin. Operações: atualiza o conteúdo da tela, grava dados locais, lê dados locais. Elementos: #deleteAdminRecordEdit, #catalogPointEditPanel, #adminMenuButton. */
  async function carregarAcessoAdmin(user) {
    currentAdminUid = user?.uid || null;
    currentAdminRole = null;
    document.getElementById('deleteAdminRecordEdit').hidden = true;
    if(document.getElementById('catalogPointEditPanel')?.classList.contains('is-active')) fecharPaineis(true);
    document.getElementById('catalogPointEditPanel')?.replaceChildren();
    limparDestaqueRegistroAdmin();
    currentAdminIsPrimary = false;
    const menuButton = document.getElementById('adminMenuButton');
    const topAdminButton = document.getElementById('headerAdminButton');
    const status = document.getElementById('adminAccessStatus');
    const workspace = document.getElementById('adminWorkspace');
    menuButton.hidden = true;
    if (topAdminButton) topAdminButton.hidden = true;
    if (workspace) workspace.hidden = true;
    if (document.getElementById('adminPanel')?.classList.contains('is-active')) fecharPaineis(true);
    const homeVoiceButton = document.getElementById('homeVoiceAssistant');
    const navigationAdminButton = document.getElementById('navigationAdminAddPoint');
    const previewAdminButton = document.getElementById('routePreviewAdminAddPoint');
    if (navigationAdminButton) navigationAdminButton.hidden = true;
    if (previewAdminButton) previewAdminButton.hidden = true;
    document.querySelectorAll('[data-point-admin]').forEach(el => { el.hidden=true; });
    const homeVoiceHelp = document.getElementById('homeVoiceHelp');
    const homeVoiceStatus = document.getElementById('homeVoiceStatus');
    if (homeVoiceButton) homeVoiceButton.hidden = true;
    if (homeVoiceHelp) homeVoiceHelp.hidden = true;
    if (homeVoiceStatus) {
      homeVoiceStatus.hidden = true;
      homeVoiceStatus.textContent = '';
    }
    if (!user) {
      menuButton.hidden = true;
      if (topAdminButton) topAdminButton.hidden = true;
      if (status) status.textContent = 'Entre com sua conta para verificar o acesso administrativo.';
      if (workspace) workspace.hidden = true;
      return;
    }
    try {
      const adminRef = db.collection('admin_users').doc(user.uid);
      let snapshot = await adminRef.get();
      if (currentUser?.uid !== user.uid) return;
      if (!snapshot.exists && user.uid === UID_MASTER_PRINCIPAL) {
        await adminRef.set({
          role: 'master',
          is_primary: true,
          created_by: user.uid,
          created_at: firebase.firestore.FieldValue.serverTimestamp()
        });
        snapshot = await adminRef.get();
      }
      if (currentUser?.uid !== user.uid) return;
      const adminData = snapshot.exists ? snapshot.data() : null;
      const role = adminData?.role || null;
      if (!['master', 'admin'].includes(role)) {
        menuButton.hidden = true;
        if (topAdminButton) topAdminButton.hidden = true;
        try { localStorage.removeItem('gpsAdminAccess:' + user.uid); } catch {}
        if (status) status.textContent = 'Verificando acesso administrativo…';
        if (workspace) workspace.hidden = true;
        currentAdminRole = null;
        currentAdminIsPrimary = false;
        return;
      }
      currentAdminRole = role;
      currentAdminIsPrimary = role === 'master' && adminData?.is_primary === true;
      try {
        localStorage.setItem('gpsAdminAccess:' + user.uid, JSON.stringify({
          role, isPrimary:currentAdminIsPrimary, savedAt:Date.now()
        }));
      } catch {}
      menuButton.hidden = false;
      if (topAdminButton) topAdminButton.hidden = false;
      if (homeVoiceButton) {
        homeVoiceButton.hidden = false;
        if (navigationAdminButton) navigationAdminButton.hidden = false;
        if (previewAdminButton) previewAdminButton.hidden = false;
        document.querySelectorAll('[data-point-admin]').forEach(el => { el.hidden=false; });
        const roleLabel = currentAdminIsPrimary ? 'Master principal' : role === 'master' ? 'Master' : 'Administrador';
        homeVoiceButton.setAttribute('aria-label', 'Gravar voz · ' + roleLabel);
      }
      if (homeVoiceHelp) homeVoiceHelp.hidden = false;
      if (status) status.textContent = currentAdminIsPrimary ? 'Acesso: master principal.' : role === 'master' ? 'Acesso: master.' : 'Acesso: administrador.';
      if (workspace) workspace.hidden = false;
      const userArea = document.getElementById('adminUsersArea');
      const userNote = document.getElementById('adminUsersNote');
      const userPolicy = document.getElementById('adminUsersPolicy');
      const masterOption = document.querySelector('#newAdminRole option[value="master"]');
      userArea.hidden = role !== 'master';
      userNote.hidden = role === 'master';
      if (masterOption) masterOption.hidden = !currentAdminIsPrimary;
      document.getElementById('newAdminRole').value = 'admin';
      if (userPolicy) userPolicy.textContent = currentAdminIsPrimary
        ? 'Você pode cadastrar administradores e masters. Somente esta conta principal pode remover contas master.'
        : 'Você pode cadastrar e remover administradores comuns. Contas master não podem remover umas às outras.';
      // Carregar dados administrativos somente ao abrir a seção correspondente.
      renderizarCategoriasRegistrosAdmin();
      await carregarAuditoriaAdmin();
    } catch (error) {
      if (currentUser?.uid !== user.uid) return;
      const errorCode = String(error.code || '').replace(/^firestore\//, '');
      const falhaDeConexao = !navigator.onLine || ['unavailable','deadline-exceeded','network-request-failed'].includes(errorCode);
      let cached = null;
      if (falhaDeConexao) {
        try { cached = JSON.parse(localStorage.getItem('gpsAdminAccess:' + user.uid) || 'null'); } catch {}
      }
      if (falhaDeConexao && ['master','admin'].includes(cached?.role)) {
        currentAdminRole = cached.role;
        currentAdminIsPrimary = cached.role === 'master' && cached.isPrimary === true;
        menuButton.hidden = false;
        if (topAdminButton) topAdminButton.hidden = false;
        if (homeVoiceButton) homeVoiceButton.hidden = false;
        if (homeVoiceHelp) homeVoiceHelp.hidden = false;
        if (navigationAdminButton) navigationAdminButton.hidden = false;
        if (previewAdminButton) previewAdminButton.hidden = false;
        document.querySelectorAll('[data-point-admin]').forEach(el => { el.hidden=false; });
        if (workspace) workspace.hidden = false;
        const userArea = document.getElementById('adminUsersArea');
        if (userArea) userArea.hidden = cached.role !== 'master';
        if (status) status.textContent = 'Acesso administrativo deste aparelho carregado. Sem internet, os novos pontos ficarão pendentes até sincronizar.';
        atualizarResumoPontosAdminPendentes();
        return;
      }
      menuButton.hidden = true;
      if (topAdminButton) topAdminButton.hidden = true;
      if (status) status.textContent = 'Não foi possível validar o acesso. Confira as regras do Firestore.';
      console.warn('Acesso administrativo indisponível:', error.code || error.message);
    }
  }

  /* FILTROS ADMIN */
/** filtros admin — carregar segmentos administrativos. */
async function carregarSegmentosAdministrativos(reutilizar = false) {
    if (!db) return;
    try {
      const snapshot = await lerCatalogoRodoviario('road_segments',db.collection('road_segments').where('verification_status', 'in', ['official', 'verified']).limit(500),reutilizar);
      roadSegmentRows = snapshot.docs.map(doc => ({...doc.data(), id: doc.id, is_road_segment: true, _gpsEditCollection:'road_segments'}))
        .filter(row => ['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase()));
      restrictionRows = [...officialRoadRows, ...roadSegmentRows.map(row => ({...row, surface: row.surface || 'unpaved', is_road_segment: true}))];
      renderRestrictionMarkers();
      agendarCarregamentoCamadasMapa();
    } catch (error) {
      console.warn('Trechos cadastrados indisponíveis:', error.code || error.message);
    }
  }

  const colecoesRegistrosAdmin = [
    ['road_clearances', 'Viaduto'],
    ['road_restrictions', 'Restrição'],
    ['road_segments', 'Trecho sem pavimento']
  ];
  let adminRecordCategories = [];

  // BEGIN ADMIN REGION FILTER
  const adminRegioes = {
    'Norte': ['AC','AP','AM','PA','RO','RR','TO'],
    'Nordeste': ['AL','BA','CE','MA','PB','PE','PI','RN','SE'],
    'Centro-Oeste': ['DF','GO','MT','MS'],
    'Sudeste': ['ES','MG','RJ','SP'],
    'Sul': ['PR','RS','SC']
  };
  const adminUfs = Object.values(adminRegioes).flat().sort();
  const adminFiltroLocal = {regiao:'', uf:''};

  /** filtros admin — ufs registro admin. */
  function ufsRegistroAdmin(row) {
    return [...new Set([row?.state_code, row?.uf, row?.end_state_code]
      .map(value => String(value ?? '').trim().toUpperCase())
      .filter(uf => adminUfs.includes(uf)))];
  }

  /** filtros admin — corresponde filtro local admin. */
  function correspondeFiltroLocalAdmin(row, filtro = adminFiltroLocal) {
    const ufs = ufsRegistroAdmin(row);
    if (filtro.regiao === 'sem-uf') return !ufs.length;
    if (filtro.uf) return ufs.includes(filtro.uf);
    if (filtro.regiao) return ufs.some(uf => (adminRegioes[filtro.regiao] || []).includes(uf));
    return true;
  }
  // END ADMIN REGION FILTER

  /** filtros admin — aplicar filtro local categoria admin. */
  function aplicarFiltroLocalCategoriaAdmin(state) {
    state.rows = (state.allRows || []).filter(row => correspondeFiltroLocalAdmin(row));
  }

  /** filtros admin — chave filtro servidor admin. */
  function chaveFiltroServidorAdmin() {
    return adminFiltroLocal.uf || adminFiltroLocal.regiao || '*';
  }
  /** filtros admin — estados filtro servidor admin. */
  function estadosFiltroServidorAdmin() {
    return adminFiltroLocal.uf ? [adminFiltroLocal.uf] : (adminRegioes[adminFiltroLocal.regiao] || []);
  }
  /** filtros admin — consultar documentos por uf admin. */
  async function consultarDocumentosPorUfAdmin(ref, ufs, campos = ['state_code','uf','end_state_code']) {
    if (!ufs.length) return ref.get();
    // Consultas de campo único evitam dependência de novos índices compostos.
    const parts = await Promise.all(campos.map(campo => ref.where(campo, 'in', ufs).get()));
    const docs = new Map();
    parts.forEach(part => part.docs.forEach(doc => docs.set(doc.id,doc)));
    return {docs:[...docs.values()]};
  }
  let cacheAuditoriaRegionalAdmin = null;

  // As consultas são limitadas no servidor e usam o mesmo cursor de data/ID.
  // Quando há filtro regional, um trecho pode aparecer em ambas as consultas.
  /** filtros admin — comparar docs auditoria. */
  function compararDocsAuditoria(a,b) {
    const x = a.data().created_at, y = b.data().created_at;
    const time = (y?.seconds ?? Math.floor(dataOrdenacaoRegistroAdmin(y)/1000)) - (x?.seconds ?? Math.floor(dataOrdenacaoRegistroAdmin(x)/1000));
    if (time) return time;
    const nano = (y?.nanoseconds ?? 0) - (x?.nanoseconds ?? 0);
    return nano || (a.id === b.id ? 0 : a.id > b.id ? -1 : 1);
  }
  /** filtros admin — consultar pagina auditoria. */
  async function consultarPaginaAuditoria(ref, types, ufs, size, cursor = null) {
    const groups = [];
    const step = ufs.length ? Math.max(1, Math.floor(30 / ufs.length)) : types.length;
    for (let i=0;i<types.length;i+=step) groups.push(types.slice(i,i+step));
    const queries = groups.flatMap(group => {
      const base = ref.where('record_type','in',group);
      return ufs.length ? ['state_code','end_state_code'].map(field => base.where(field,'in',ufs)) : [base];
    });
    const pages = await Promise.all(queries.map(base => {
      let q = base.orderBy('created_at','desc').orderBy(firebase.firestore.FieldPath.documentId(),'desc');
      if (cursor) q = q.startAfter(cursor);
      return q.limit(size+1).get({source:'server'});
    }));
    const docs = new Map();
    pages.forEach(part => part.docs.forEach(doc => docs.set(doc.id,doc)));
    const ordered = [...docs.values()].sort(compararDocsAuditoria);
    const page = ordered.slice(0,size);
    return {docs:page,cursor:page[page.length-1] || cursor,more:ordered.length>size};
  }

  /** filtros admin — atualizar solicitacoes filtro local admin. Elementos: #adminChangeRequests. */
  function atualizarSolicitacoesFiltroLocalAdmin() {
    const host = document.getElementById('adminChangeRequests');
    if (!host) return;
    const cards = [...host.querySelectorAll('[data-admin-request-ufs]')];
    cards.forEach(card => {
      const [state_code, uf, end_state_code] = card.dataset.adminRequestUfs.split(',');
      card.hidden = !correspondeFiltroLocalAdmin({state_code,uf,end_state_code});
      card.style.display = card.hidden ? 'none' : '';
    });
    const empty = host.querySelector('[data-admin-request-empty]');
    if (empty) empty.hidden = cards.some(card => !card.hidden);
  }

  /** filtros admin — montar filtros locais admin. Operações: atualiza o conteúdo da tela, registra eventos. */
  function montarFiltrosLocaisAdmin() {
    for (const id of ['adminAuditRegionFilters','adminRecordsRegionFilters']) {
      const host = document.getElementById(id);
      if (!host) continue;
      if (!host.children.length) {
        const regionLabel = document.createElement('label');
        regionLabel.textContent = 'Região';
        const region = document.createElement('select');
        region.setAttribute('aria-label','Região');
        region.add(new Option('Todas as regiões',''));
        Object.keys(adminRegioes).forEach(name => region.add(new Option(name,name)));
        region.add(new Option('Sem UF identificada','sem-uf'));
        regionLabel.append(region);
        const ufLabel = document.createElement('label');
        ufLabel.textContent = 'Estado (UF)';
        const uf = document.createElement('select');
        uf.setAttribute('aria-label','Estado (UF)');
        ufLabel.append(uf);
        const hint = document.createElement('p');
        hint.className = 'small';
        hint.textContent = 'O filtro vale para auditoria e gerenciamento. Trechos entre estados aparecem nos dois; pontos sem UF ficam em Sem UF identificada.';
        region.addEventListener('change', () => {
          adminFiltroLocal.regiao = region.value;
          adminFiltroLocal.uf = '';
          atualizarFiltroLocalAdmin();
        });
        uf.addEventListener('change', () => {
          adminFiltroLocal.uf = uf.value;
          atualizarFiltroLocalAdmin();
        });
        host.append(regionLabel,ufLabel,hint);
      }
      const [region,uf] = host.querySelectorAll('select');
      region.value = adminFiltroLocal.regiao;
      uf.replaceChildren(new Option('Todos os estados',''));
      const choices = adminFiltroLocal.regiao === 'sem-uf' ? [] :
        adminFiltroLocal.regiao ? adminRegioes[adminFiltroLocal.regiao] : adminUfs;
      [...choices].sort().forEach(code => uf.add(new Option(code,code)));
      uf.disabled = adminFiltroLocal.regiao === 'sem-uf';
      uf.value = adminFiltroLocal.uf;
    }
  }

  /** filtros admin — atualizar filtro local admin. Elementos: #adminRecordsSection, #adminAuditSection. */
  function atualizarFiltroLocalAdmin() {
    montarFiltrosLocaisAdmin();
    adminRecordCategories.forEach(state => {
      state.page = 0;
      aplicarFiltroLocalCategoriaAdmin(state);
      renderizarRegistrosCategoriaAdmin(state);
    });
    adminAuditCategories.forEach(state => {
      state.page = 0;
      aplicarFiltroLocalCategoriaAdmin(state);
      renderizarAuditoriaCategoriaAdmin(state);
    });
    atualizarSolicitacoesFiltroLocalAdmin();
    cacheAuditoriaRegionalAdmin = null;
    const key = chaveFiltroServidorAdmin();
    adminRecordCategories.forEach(state => {
      if (state.serverKey !== key) { state.loaded = false; state.allRows = []; state.rows = []; renderizarRegistrosCategoriaAdmin(state); }
    });
    adminAuditCategories.forEach(state => {
      if (state.serverKey !== key) { state.loaded = false; state.serverPaged = false; state.hasMore = false; state.cursor = null; state.allRows = []; state.rows = []; renderizarAuditoriaCategoriaAdmin(state); }
    });
    if (!document.getElementById('adminRecordsSection')?.hidden) {
      const aberta = adminRecordCategories.find(state => state.details.open);
      if (aberta) void carregarRegistrosCategoriaAdmin(aberta);
    }
    if (!document.getElementById('adminAuditSection')?.hidden) {
      adminAuditCategories.filter(state => state.details.open).forEach(state => void carregarAuditoriaCategoriaAdmin(state));
    }
  }

  /** filtros admin — data ordenacao registro admin. */
  function dataOrdenacaoRegistroAdmin(value) {
    if (!value) return 0;
    if (typeof value.toMillis === 'function') return value.toMillis();
    if (typeof value.toDate === 'function') return value.toDate().getTime() || 0;
    if (typeof value.seconds === 'number') return value.seconds * 1000;
    return Date.parse(value) || 0;
  }

  /** filtros admin — categoria registro admin. */
  function categoriaRegistroAdmin(row) {
    const type = String(row.alert_type || row.record_type || '').toLowerCase();
    const collection = row.collection;
    if (collection === 'road_clearances' || ['restriction','road_clearances','road_restrictions','viaduto'].includes(type)) return 'mapa';
    if (collection === 'road_segments' || ['dirt','mountain_pass','trecho sem pavimento'].includes(type) || row.surface === 'unpaved' || row.surface === 'mountain') return 'gps';
    if (type === 'police_base') return 'policia';
    if (type === 'weigh_station') return 'apoio';
    if (type === 'toll') return 'pedagios';
    if (type === 'restaurant' || type === 'snack_bar') return 'alimentacao';
    if (type === 'radar' || type === 'speed_bump') return 'alertas';
    if (['cabana','dealership','tire_shop','truck_workshop','auto_electrician','truck_accessories','road_support_base','parking','truck_gate'].includes(type)) return 'apoio';
    return 'mapa';
  }

  /** filtros admin — criar toolbar registros categoria admin. Operações: atualiza o conteúdo da tela, registra eventos. */
  function criarToolbarRegistrosCategoriaAdmin(state) {
    const toolbar = document.createElement('div');
    toolbar.className = 'admin-audit-category-toolbar';
    const sizeLabel = document.createElement('label');
    sizeLabel.textContent = 'Registros por página';
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Registros por página · ' + state.definition.title);
    [25, 50, 75, 100].forEach(size => select.add(new Option(String(size), String(size))));
    select.value = String(state.pageSize);
    select.addEventListener('change', () => {
      state.pageSize = Number(select.value);
      state.page = 0;
      renderizarRegistrosCategoriaAdmin(state);
    });
    sizeLabel.append(select);
    const previous = document.createElement('button');
    previous.className = 'btn secondary';
    previous.type = 'button';
    previous.textContent = 'Anterior';
    previous.addEventListener('click', () => {
      if (state.page > 0) { state.page--; renderizarRegistrosCategoriaAdmin(state); }
    });
    const label = document.createElement('span');
    label.className = 'small';
    label.setAttribute('aria-live', 'polite');
    const next = document.createElement('button');
    next.className = 'btn secondary';
    next.type = 'button';
    next.textContent = 'Próxima';
    next.addEventListener('click', () => {
      const pageCount = Math.max(1, Math.ceil(state.rows.length / state.pageSize));
      if (state.page < pageCount - 1) { state.page++; renderizarRegistrosCategoriaAdmin(state); }
    });
    toolbar.append(sizeLabel, previous, label, next);
    state.controls.push({select, previous, label, next});
    return toolbar;
  }

  let destaqueRegistroAdmin = null;

  /** filtros admin — coordenadas registro admin. */
  function coordenadasRegistroAdmin(row) {
    const geometry = row.geometry || row.path || [];
    const line = Array.isArray(geometry) ? geometry.map(pontoParaCampoAdmin).filter(Boolean) : [];
    const start = pontoParaCampoAdmin(row.start_location || row.location || row.coordinates || row) || line[0] || null;
    const end = pontoParaCampoAdmin(row.end_location) || (line.length > 1 ? line[line.length - 1] : null);
    if (!start) return [];
    if (!end) return [start];
    return [start, ...line.slice(1,-1), end];
  }

  /** filtros admin — limpar destaque registro admin. */
  function limparDestaqueRegistroAdmin() {
    if (destaqueRegistroAdmin && map?.hasLayer(destaqueRegistroAdmin)) map.removeLayer(destaqueRegistroAdmin);
    destaqueRegistroAdmin = null;
  }

  /** filtros admin — localizar registro admin. Operações: pode exibir avisos, atualiza o conteúdo da tela, registra eventos, ajusta a área visível do mapa. Elementos: #adminFormStatus. */
  function localizarRegistroAdmin(row, label) {
    if (!temAcessoAoPainelAdmin() || !map) return;
    if (document.body.classList.contains('navigation-mode')) {
      aviso('Encerre a navegação antes de revisar um registro no mapa.', 'warn'); return;
    }
    const points = coordenadasRegistroAdmin(row);
    if (!points.length) { aviso('Registro sem coordenadas válidas. Use Editar para preenchê-las.', 'warn'); return; }
    if (adminRecordEdit && !window.confirm('Descartar a edição anterior para localizar este registro?')) return;
    if (adminRecordEdit) cancelarEdicaoRegistroAdmin();
    adminPinTarget = null;
    adminMapPointDraft = null;
    mapFollowEnabled = false;
    limparDestaqueRegistroAdmin();
    fecharPaineis(true);
    history.replaceState({gpsApp:true,gpsView:'map'}, '', location.href);
    const layer = L.layerGroup().addTo(map);
    destaqueRegistroAdmin = layer;
    const uid = currentUser.uid;
    const isMaster = masterPodeEditarMapa();
    const segment = points.length > 1;
    const line = segment ? L.polyline(points, {color:'#1677e8',weight:8,opacity:.9,interactive:false}).addTo(layer) : null;
    const indexes = segment ? [0,points.length-1] : [0];
    const markers = [];
    let editing = false;
    /** filtros admin — still allowed. */
    const stillAllowed = () => destaqueRegistroAdmin === layer && temAcessoAoPainelAdmin() && currentUser.uid === uid;
    /** filtros admin — popup content. Operações: atualiza o conteúdo da tela, registra eventos, pode exibir avisos. Elementos: #adminFormStatus. */
    function popupContent(marker, index) {
      const box = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = label;
      const hint = document.createElement('p');
      hint.textContent = (segment ? (index === 0 ? 'Início' : 'Fim') : 'Local cadastrado') + ': ' + points[index].lat.toFixed(6) + ', ' + points[index].lng.toFixed(6);
      box.append(title,hint);
      if (row.description) {
        const p = document.createElement('p'); p.textContent = row.description; box.append(p);
      }
      const actions = document.createElement('div');
      actions.className = 'admin-record-actions';
      /** filtros admin — button. Operações: atualiza o conteúdo da tela, registra eventos. */
      const button = (text, action) => {
        const b = document.createElement('button'); b.type='button'; b.className='btn secondary'; b.textContent=text;
        b.addEventListener('click', action); actions.append(b);
      };
      if (isMaster && !editing) button('Ajustar posição', () => {
        if (!stillAllowed() || !masterPodeEditarMapa()) return;
        editing = true;
        markers.forEach(m => { m.dragging.enable(); });
        markers.forEach((m,i) => m.setPopupContent(popupContent(m,indexes[i])));
        aviso(segment ? 'Arraste os marcadores Início e Fim. Depois toque em Revisar e salvar.' : 'Arraste o marcador. Depois toque em Revisar e salvar.', 'ok', 6000);
      });
      button(editing ? 'Revisar e salvar' : 'Editar dados', () => {
        if (!stillAllowed() || (editing && !masterPodeEditarMapa())) return;
        const moved = editing;
        limparDestaqueRegistroAdmin();
        iniciarEdicaoRegistroAdmin(row);
        if (!adminRecordEdit || !moved) return;
        adminRecordEdit.masterMapEditUid = uid;
        const originalPoints = coordenadasRegistroAdmin(row);
        for (const i of indexes) {
          const point = points[i];
          if (point.lat !== originalPoints[i]?.lat || point.lng !== originalPoints[i]?.lng) {
            const target = i === 0 ? 'road' : 'end';
            definirCoordenadasCadastroAdmin(target,point.lat,point.lng);
            void preencherCidadeUfPorCoordenadas(point.lat,point.lng,target);
          }
        }
        setAdminFormStatus(document.getElementById('adminFormStatus'), 'Confira as coordenadas, cidade e UF. Nada será gravado até salvar as alterações.', 'success');
      });
      button('Voltar aos registros', () => {
        if (!stillAllowed()) return;
        if (editing && !window.confirm('Descartar os ajustes no mapa?')) return;
        limparDestaqueRegistroAdmin();
        abrirPainel('adminPanel'); abrirSecaoAdmin('points');
      });
      box.append(actions);
      return box;
    }
    for (const index of indexes) {
      const marker = L.marker(points[index], {draggable:false,zIndexOffset:2000, title:segment ? (index === 0 ? 'Início do trecho' : 'Fim do trecho') : label}).addTo(layer);
      marker.bindTooltip(segment ? (index === 0 ? 'Início' : 'Fim') : 'Registro selecionado', {permanent:true,direction:'top',offset:[0,-30]});
      marker.bindPopup(popupContent(marker,index), {maxWidth:280,autoPan:true,closeOnClick:false});
      marker.on('drag', () => {
        if (!editing || !stillAllowed() || !masterPodeEditarMapa()) { marker.setLatLng(points[index]); return; }
        const p = marker.getLatLng(); points[index] = {lat:p.lat,lng:p.lng};
        line?.setLatLngs(points);
      });
      marker.on('dragend', () => {
        if (!stillAllowed() || !masterPodeEditarMapa()) return;
        marker.setPopupContent(popupContent(marker,index)); marker.openPopup();
      });
      markers.push(marker);
    }
    map.invalidateSize({pan:false});
    if (segment) map.fitBounds(L.latLngBounds(points),{padding:[65,65],maxZoom:17,animate:false});
    else map.setView(points[0],17,{animate:false});
    markers[0].openPopup();
  }

  /* REGISTROS ADMIN */
/** registros admin — criar cartao registro admin. Operações: atualiza o conteúdo da tela, registra eventos. */
function criarCartaoRegistroAdmin(row) {
    const item = document.createElement('div');
    item.className = 'card admin-record';
    const copy = document.createElement('div');
    const title = document.createElement('strong');
    const alertType = tipoAlertaFixo(row);
    const label = alertType === 'radar' ? 'Radar fixo' : alertType === 'speed_bump' ? 'Lombada ou quebra-molas' : row.label;
    title.textContent = label + ': ' + (row.name || row.road_name || row.description || 'Registro sem nome');
    const detail = document.createElement('p');
    detail.className = 'small';
    detail.textContent = [
      row.road_name,
      row.km && 'KM ' + row.km,
      Number(row.speed_limit_kmh) > 0 && Number(row.speed_limit_kmh) + ' km/h',
      row.city && row.state_code && row.city + '/' + row.state_code,
      row.verification_status
    ].filter(Boolean).join(' · ');
    const link = document.createElement('button');
    link.type = 'button'; link.className = 'admin-record-link';
    link.setAttribute('aria-label', 'Localizar no mapa: ' + title.textContent);
    link.append(title);
    link.addEventListener('click', () => localizarRegistroAdmin(row, title.textContent));
    copy.append(link, detail);
    const actions = document.createElement('div');
    actions.className = 'admin-record-actions';
    const edit = document.createElement('button');
    edit.className = 'btn secondary';
    edit.type = 'button';
    edit.textContent = 'Editar';
    edit.addEventListener('click', () => iniciarEdicaoRegistroAdmin(row));
    const remove = document.createElement('button');
    remove.className = 'btn danger';
    remove.type = 'button';
    remove.textContent = 'Excluir';
    remove.addEventListener('click', () => excluirRegistroAdmin(row.collection, row.id, title.textContent));
    actions.append(edit);
    if (masterPodeEditarMapa()) actions.append(remove);
    item.append(copy, actions);
    return item;
  }

  /** registros admin — renderizar registros categoria admin. Operações: atualiza o conteúdo da tela. */
  function renderizarRegistrosCategoriaAdmin(state) {
    const start = state.page * state.pageSize;
    const rows = state.rows.slice(start, start + state.pageSize);
    state.list.replaceChildren();
    if (state.error) state.list.textContent = 'Não foi possível carregar os registros. Abra novamente para tentar.';
    else if (!state.loaded) state.list.textContent = state.loading ? 'Carregando registros…' : 'Abra o quadro para carregar.';
    else if (!state.rows.length) state.list.textContent = 'Nenhum registro deste tipo no filtro selecionado.';
    else rows.forEach(row => state.list.append(criarCartaoRegistroAdmin(row)));
    const pageCount = Math.max(1, Math.ceil(state.rows.length / state.pageSize));
    const label = state.loaded
      ? (state.rows.length ? 'Página ' + (state.page + 1) + ' de ' + pageCount + ' · ' + state.rows.length + ' registro(s)' : 'Sem registros')
      : (state.loading ? 'Carregando…' : 'Abra para carregar');
    state.count.textContent = state.loaded ? state.rows.length + ' registro(s)' : label;
    state.controls.forEach(control => {
      control.select.value = String(state.pageSize);
      control.label.textContent = label;
      control.previous.disabled = !state.loaded || state.loading || state.page <= 0;
      control.next.disabled = !state.loaded || state.loading || state.page >= pageCount - 1;
    });
  }

  /** registros admin — renderizar categorias registros admin. Operações: atualiza o conteúdo da tela, registra eventos. Elementos: #adminRecordCategories. */
  function renderizarCategoriasRegistrosAdmin() {
    const host = document.getElementById('adminRecordCategories');
    montarFiltrosLocaisAdmin();
    if (!host || adminRecordCategories.length) return;
    host.replaceChildren();
    adminRecordCategories = definicoesCategoriasAuditoria.map(definition => {
      const details = document.createElement('details');
      details.className = 'admin-audit-category';
      const summary = document.createElement('summary');
      const title = document.createElement('strong');
      title.textContent = definition.title;
      const count = document.createElement('span');
      count.className = 'admin-audit-category-count';
      count.textContent = 'Abra para carregar';
      summary.append(title, count);
      const content = document.createElement('div');
      content.className = 'admin-audit-category-content';
      const list = document.createElement('div');
      list.setAttribute('aria-live', 'polite');
      const state = {definition,details,count,list,allRows:[],rows:[],page:0,pageSize:25,loaded:false,loading:false,controls:[]};
      content.append(criarToolbarRegistrosCategoriaAdmin(state),list,criarToolbarRegistrosCategoriaAdmin(state));
      details.append(summary,content);
      details.addEventListener('toggle', () => {
        if (details.open) void carregarRegistrosCategoriaAdmin(state);
      });
      host.append(details);
      return state;
    });
  }

  /** registros admin — carregar registros categoria admin. Elementos: #adminRecordsSection. */
  async function carregarRegistrosCategoriaAdmin(state, refresh = false) {
    if (!db || !['master','admin'].includes(currentAdminRole) || adminRecordCategories.some(category => category.loading) || (state.loaded && !refresh)) return;
    state.loading = true;
    state.error = false;
    const key = chaveFiltroServidorAdmin(), ufs = estadosFiltroServidorAdmin(), uid = currentUser?.uid;
    renderizarRegistrosCategoriaAdmin(state);
    try {
      const snapshots = await Promise.all(colecoesRegistrosAdmin.map(([collection]) => {
        const ref = db.collection(collection);
        if (ufs.length) return consultarDocumentosPorUfAdmin(ref, ufs);
        return ['road_clearances', 'road_segments'].includes(collection)
          ? ref.where('verification_status', 'in', ['official', 'verified']).get()
          : ref.get();
      }));
      if (uid !== currentUser?.uid || key !== chaveFiltroServidorAdmin()) return;
      const rows = [];
      snapshots.forEach((snapshot, sourceIndex) => {
        const [collection, defaultLabel] = colecoesRegistrosAdmin[sourceIndex];
        snapshot.docs.forEach(doc => {
          const data = doc.data();
          if (collection !== 'road_restrictions' && !['official','verified'].includes(String(data.verification_status || '').toLowerCase())) return;
          const placeLabels = {police_base:'Base policial',toll:'Pedágio',restaurant:'Restaurante',snack_bar:'Lanchonete',cabana:'Cabana',dealership:'Concessionária',tire_shop:'Borracharia',truck_workshop:'Oficina mecânica para carreta',auto_electrician:'Autoelétrico',truck_accessories:'Acessórios',road_support_base:'Base de apoio da rodovia',truck_gate:'Portaria de carga ou descarga',parking:'Estacionamento',weigh_station:'Balança fixa'};
          rows.push({
            ...data,
            id:doc.id,
            collection,
            label:collection === 'road_segments' && (data.surface === 'mountain' || data.record_type === 'mountain_pass')
              ? 'Trecho de serra' : placeLabels[data.record_type] || defaultLabel
          });
        });
      });
      const orderedRows = rows.sort((a,b) =>
        dataOrdenacaoRegistroAdmin(b.created_at || b.updated_at) - dataOrdenacaoRegistroAdmin(a.created_at || a.updated_at) ||
        String(a.collection + ':' + a.id).localeCompare(String(b.collection + ':' + b.id))
      );
      adminRecordCategories.forEach(category => {
        category.serverKey = key;
        category.allRows = orderedRows.filter(row => categoriaRegistroAdmin(row) === category.definition.id);
        aplicarFiltroLocalCategoriaAdmin(category);
        category.loaded = true;
        category.page = 0;
        category.error = false;
      });
    } catch (error) {
      state.error = true;
      console.warn('Lista administrativa indisponível:', error.code || error.message);
    } finally {
      state.loading = false;
      renderizarCategoriasRegistrosAdmin();
      adminRecordCategories.forEach(renderizarRegistrosCategoriaAdmin);
      if (uid === currentUser?.uid && key !== chaveFiltroServidorAdmin()) {
        const aberta = adminRecordCategories.find(category => category.details.open);
        if (aberta && !document.getElementById('adminRecordsSection')?.hidden) void carregarRegistrosCategoriaAdmin(aberta);
      }
    }
  }

  /** registros admin — carregar registros admin. Elementos: #adminRecordsSection, #adminPanel. */
  async function carregarRegistrosAdmin(invalidar = true) {
    if (!currentAdminRole || !db) return;
    renderizarCategoriasRegistrosAdmin();
    if (invalidar) adminRecordCategories.forEach(state => { state.loaded = false; renderizarRegistrosCategoriaAdmin(state); });
    if (document.getElementById('adminRecordsSection')?.hidden || !document.getElementById('adminPanel')?.classList.contains('is-active')) return;
    const aberta = adminRecordCategories.find(state => state.details.open);
    if (aberta) await carregarRegistrosCategoriaAdmin(aberta, invalidar);
    void carregarSolicitacoesEdicaoAdmin();
  }

  /** registros admin — ponto para campo admin. */
  function pontoParaCampoAdmin(value) {
    if (!value) return null;
    const lat = value.latitude ?? value.lat ?? value[0];
    const lng = value.longitude ?? value.lng ?? value.lon ?? value[1];
    if (lat == null || lng == null || lat === '' || lng === '') return null;
    const coordinates = {lat:Number(lat),lng:Number(lng)};
    return Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lng) && Math.abs(coordinates.lat) <= 90 && Math.abs(coordinates.lng) <= 180 ? coordinates : null;
  }
  /** registros admin — data para campo admin. */
  function dataParaCampoAdmin(value) {
    if (!value) return '';
    const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    /** registros admin — pad. */
    const pad = n => String(n).padStart(2,'0');
    return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'T'+pad(date.getHours())+':'+pad(date.getMinutes());
  }

  /** registros admin — iniciar edicao registro admin. Operações: atualiza o conteúdo da tela. Elementos: #adminRecordType, #cancelAdminRecordEdit, #deleteAdminRecordEdit. */
  function iniciarEdicaoRegistroAdmin(row) {
    if (!['master', 'admin'].includes(currentAdminRole)) return;
    const type = row.collection === 'road_clearances' ? 'viaduto'
      : row.collection === 'road_segments' ? (row.surface === 'mountain' || row.record_type === 'mountain_pass' ? 'mountain_pass' : 'dirt')
      : ['police_base', 'toll', 'restaurant', 'snack_bar', 'cabana', 'dealership', 'tire_shop', 'truck_workshop', 'auto_electrician', 'truck_accessories', 'road_support_base', 'parking','truck_gate', 'weigh_station'].includes(row.record_type) ? row.record_type
      : tipoAlertaFixo(row) || 'restriction';
    adminRecordEdit = {collection: row.collection, id: row.id, original: row, type};
    /** registros admin — set. */
    const set = (id, value) => { const el = document.getElementById(id); if (el) el.value = value == null ? '' : String(value); };
    const categoria = type === 'truck_gate' && tiposEstabelecimento[row.facility_type];
    document.getElementById('adminRecordType').value = categoria ? row.facility_type : type;
    document.getElementById('adminRecordType').disabled = true;
    document.getElementById('cancelAdminRecordEdit').hidden = false;
    document.getElementById('deleteAdminRecordEdit').hidden = !masterPodeEditarMapa();
    atualizarCamposAdmin();
    const point = coordenadasRegistroAdmin(row)[0];
    set('adminName', row.name || '');
    set('adminWeighDirection', row.weigh_direction);
    set('adminWeighOperator', row.weigh_operator);
    set('adminWeighStart', row.weigh_start);
    set('adminWeighEnd', row.weigh_end);
    document.getElementById('adminWeigh24h').checked = row.weigh_24h === true;
    document.querySelectorAll('#adminWeighDays input').forEach(el=>el.checked=(row.weigh_days || []).includes(Number(el.value)));
    set('adminRoadName', row.road_name || '');
    set('adminKm', row.km ?? '');
    set('adminCity', row.city || '');
    set('adminState', row.state_code || '');
    set('adminLat', point?.lat);
    set('adminLng', point?.lng);
    const coordinates = coordenadasRegistroAdmin(row);
    const end = coordinates.length > 1 ? coordinates[coordinates.length-1] : null;
    set('adminEndLat', end?.lat);
    set('adminEndLng', end?.lng);
    set('adminEndCity', row.end_city || '');
    set('adminEndState', row.end_state_code || '');
    set('adminHeight', row.clearance_height_m);
    set('adminWidth', row.clearance_width_m);
    set('adminTollPerAxle', row.toll_price_per_axle ?? '');
    for (let axle = 2; axle <= 9; axle++) set('adminTollAxle' + axle, row.toll_price_by_axle?.[String(axle)]);
    atualizarTarifasPorEixo();
    set(type === 'radar' ? 'adminRadarSpeedLimit' : 'adminSpeedBumpSpeed', row.speed_limit_kmh);
    set('adminRestrictedVehicle', row.restricted_vehicle_type);
    set('adminRestrictedAxles', row.restricted_axles);
    set('adminRestrictedWeight', row.restricted_pbtc_above_t);
    set('adminRestrictionEndKm', row.end_km);
    set('adminMaxHeight', row.max_height_m);
    set('adminMaxWidth', row.max_width_m);
    set('adminMaxLength', row.max_length_m);
    set('adminSurface', row.surface === 'paved' || row.surface === 'unpaved' ? row.surface : '');
    set('adminBlockedStart', row.blocked_hours_start);
    set('adminBlockedEnd', row.blocked_hours_end);
    set('adminValidFrom', dataParaCampoAdmin(row.valid_from));
    set('adminValidUntil', dataParaCampoAdmin(row.valid_until));
    const descricao = row.description || '';
    set('adminDescription', categoria && descricao===categoria ? '' :
      categoria && descricao.startsWith(categoria+' • ') ? descricao.slice(categoria.length+3) : descricao);
    set('adminSource', row.source_url || '');
    void oferecerDadosRadarPrf(row);
    const submit = document.querySelector('#adminRoadForm button[type="submit"]');
    submit.textContent = currentAdminRole === 'master' ? 'Salvar alterações' : 'Enviar para aprovação do master';
    setAdminFormStatus(document.getElementById('adminFormStatus'),
      currentAdminRole === 'master' ? 'Registro carregado para edição. Ao salvar, a alteração será aplicada imediatamente.' : 'Registro carregado para edição. Ao enviar, um master precisará aprovar a alteração.',
      'success');
    abrirPainel('adminPanel');
    abrirSecaoAdmin('road');
    document.getElementById('adminRoadForm').scrollIntoView({behavior: 'smooth', block: 'start'});
  }

  /** registros admin — cancelar edicao registro admin. Elementos: #adminRoadForm, #adminFormStatus. */
  function cancelarEdicaoRegistroAdmin() {
    encerrarEdicaoRegistroAdmin();
    document.getElementById('adminRoadForm').reset();
    atualizarCamposAdmin();
    setAdminFormStatus(document.getElementById('adminFormStatus'), 'Edição cancelada. Nenhuma alteração foi salva.');
  }
  /** registros admin — encerrar edicao registro admin. Operações: atualiza o conteúdo da tela. Elementos: #adminRecordType, #cancelAdminRecordEdit, #deleteAdminRecordEdit. */
  function encerrarEdicaoRegistroAdmin() {
    adminRecordEdit = null;
    document.getElementById('adminRecordType').disabled = false;
    document.getElementById('cancelAdminRecordEdit').hidden = true;
    document.getElementById('deleteAdminRecordEdit').hidden = true;
    const submit = document.querySelector('#adminRoadForm button[type="submit"]');
    submit.textContent = 'Salvar registro verificado';
  }

  /** registros admin — carregar solicitacoes edicao admin. Operações: atualiza o conteúdo da tela, registra eventos. Elementos: #adminChangesHeading, #adminChangesHelp, #adminChangeRequests. */
  async function carregarSolicitacoesEdicaoAdmin() {
    const heading = document.getElementById('adminChangesHeading');
    const help = document.getElementById('adminChangesHelp');
    const host = document.getElementById('adminChangeRequests');
    if (!heading || !host) return;
    const master = currentAdminRole === 'master';
    heading.hidden = !master;
    help.hidden = !master;
    host.replaceChildren();
    if (!master || !db) return;
    try {
      const snapshot = await db.collection('admin_update_requests').where('status', '==', 'pending').limit(50).get();
      if (snapshot.empty) { host.textContent = 'Nenhuma alteração pendente.'; return; }
      snapshot.docs.forEach(doc => {
        const request = doc.data();
        const card = document.createElement('article');
        card.className = 'card admin-record';
        card.dataset.adminRequestUfs = ufsRegistroAdmin(request.proposed_data || {}).join(',');
        const info = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = 'Alteração: ' + (request.record_name || request.target_collection);
        const detail = document.createElement('p');
        detail.className = 'small';
        detail.textContent = 'Solicitada por ' + (request.submitter_name || request.created_by || 'administrador') + ' · ' + (request.target_collection || '') + ' · ' + (request.target_id || '') + ' · ' + (card.dataset.adminRequestUfs || 'Sem UF identificada');
        info.append(title, detail);
        const approve = document.createElement('button');
        approve.className = 'btn';
        approve.type = 'button';
        approve.textContent = 'Aprovar';
        approve.addEventListener('click', () => revisarSolicitacaoEdicaoAdmin(doc.id, true));
        const reject = document.createElement('button');
        reject.className = 'btn danger';
        reject.type = 'button';
        reject.textContent = 'Recusar';
        reject.addEventListener('click', () => revisarSolicitacaoEdicaoAdmin(doc.id, false));
        const actions = document.createElement('div');
        actions.className = 'admin-record-actions';
        actions.append(approve, reject);
        card.append(info, actions);
        host.append(card);
      });
      const empty = document.createElement('p');
      empty.dataset.adminRequestEmpty = 'true';
      empty.className = 'small';
      empty.textContent = 'Nenhuma alteração pendente no filtro selecionado.';
      host.append(empty);
      atualizarSolicitacoesFiltroLocalAdmin();
    } catch (error) {
      host.textContent = 'Não foi possível carregar as alterações pendentes.';
      console.warn('Fila de aprovação indisponível:', error.code || error.message);
    }
  }

  /** registros admin — revisar solicitacao edicao admin. Operações: pode exibir avisos. */
  async function revisarSolicitacaoEdicaoAdmin(requestId, aprovar) {
    if (currentAdminRole !== 'master' || !currentUser) { aviso('Somente masters podem revisar alterações.', 'error'); return; }
    const requestRef = db.collection('admin_update_requests').doc(requestId);
    try {
      await db.runTransaction(async transaction => {
        const requestSnapshot = await transaction.get(requestRef);
        if (!requestSnapshot.exists || requestSnapshot.data().status !== 'pending') throw new Error('Solicitação já revisada.');
        const request = requestSnapshot.data();
        if (!['road_clearances', 'road_restrictions', 'road_segments'].includes(request.target_collection)) throw new Error('Tipo de registro inválido.');
        const recordRef = db.collection(request.target_collection).doc(request.target_id);
        const recordSnapshot = await transaction.get(recordRef);
        if (!recordSnapshot.exists) throw new Error('O registro original não existe mais.');
        if (aprovar) {
          const updated = {...request.proposed_data, updated_at: firebase.firestore.FieldValue.serverTimestamp()};
          transaction.set(recordRef, updated, {merge: true});
          const auditRef = db.collection('admin_audit_logs').doc();
          transaction.set(auditRef, criarRegistroAuditoria('update', request.target_collection, request.target_id, updated, request.record_type));
        }
        transaction.update(requestRef, {
          status: aprovar ? 'approved' : 'rejected',
          reviewed_by: currentUser.uid,
          reviewed_at: firebase.firestore.FieldValue.serverTimestamp()
        });
      });
      aviso(aprovar ? 'Alteração aprovada e aplicada.' : 'Alteração recusada.', 'ok');
      await carregarSolicitacoesEdicaoAdmin();
      await Promise.all([carregarViadutosOficiais(), loadOfficialAlerts(), carregarSegmentosAdministrativos(), carregarRegistrosAdmin()]);
    } catch (error) {
      aviso('Não foi possível revisar esta alteração.', 'error');
      console.warn('Falha ao revisar alteração administrativa:', error.code || error.message);
    }
  }

  const colecoesExclusaoMaster = new Set(['road_clearances','road_restrictions','road_segments','fuel_stations']);
  let exclusaoRegistroAdminEmAndamento = false;

  /** registros admin — excluir registro em edicao admin. Elementos: #deleteAdminRecordEdit. */
  async function excluirRegistroEmEdicaoAdmin() {
    const edit = adminRecordEdit;
    if (!edit || !masterPodeEditarMapa()) return;
    const button = document.getElementById('deleteAdminRecordEdit');
    const row = edit.original;
    button.disabled = true;
    try {
      await excluirRegistroAdmin(edit.collection, edit.id, row.name || row.road_name || row.description || 'este ponto');
    } finally { button.disabled = false; }
  }

  /** registros admin — excluir registro admin. Operações: pode exibir avisos. Elementos: #adminFormStatus, #adminRoadForm. */
  async function excluirRegistroAdmin(collection, id, label) {
    if (!masterPodeEditarMapa() || !db || !colecoesExclusaoMaster.has(collection) || !id || exclusaoRegistroAdminEmAndamento) return false;
    const uid = currentUser.uid;
    if (!window.confirm('Excluir definitivamente "' + label + '"? Confira se é o ponto correto. Somente este registro será removido; a exclusão será registrada na auditoria.')) return false;
    exclusaoRegistroAdminEmAndamento = true;
    try {
      const ref = db.collection(collection).doc(id);
      const roleRef = db.collection('admin_users').doc(uid);
      const auditRef = db.collection('admin_audit_logs').doc();
      await db.runTransaction(async transaction => {
        const role = await transaction.get(roleRef);
        const snapshot = await transaction.get(ref);
        if (!masterPodeEditarMapa() || currentUser.uid !== uid || !role.exists || role.data()?.role !== 'master') throw Object.assign(new Error('Acesso master necessário.'), {code:'master-required'});
        if (!snapshot.exists) throw Object.assign(new Error('Registro não encontrado.'), {code:'record-not-found'});
        const record = snapshot.data();
        transaction.set(auditRef, criarRegistroAuditoria('delete', collection, id, record, record.record_type || record.alert_type));
        transaction.delete(ref);
      });
    } catch (error) {
      const code = String(error.code || '').split('/').pop();
      const messages = {
        'master-required':'O servidor não confirmou sua permissão de master.',
        'record-not-found':'Registro não encontrado. Atualize a lista.',
        'audit-location-invalid':'Coordenadas inválidas para auditoria. Corrija a localização antes de excluir.',
        'permission-denied':'O Firestore recusou a exclusão ou a auditoria. Confira as regras publicadas.',
        'unavailable':'Firestore indisponível. Confira a conexão.',
        'deadline-exceeded':'Tempo de resposta do servidor excedido.',
        'resource-exhausted':'O Firestore atingiu um limite de utilização. Não foi possível confirmar a exclusão. Verifique a cota do projeto antes de tentar novamente.'
      };
      const msg = messages[code] || 'Falha na exclusão. Código: ' + (code || 'erro interno') + '.';
      aviso(msg,'error',9000);
      if (adminRecordEdit?.collection === collection && adminRecordEdit?.id === id) setAdminFormStatus(document.getElementById('adminFormStatus'), msg, 'error');
      console.warn('Exclusão administrativa recusada:', error.code || error.message);
      return false;
    } finally { exclusaoRegistroAdminEmAndamento = false; }
    if (adminRecordEdit?.collection === collection && adminRecordEdit?.id === id) {
      encerrarEdicaoRegistroAdmin();
      document.getElementById('adminRoadForm').reset();
      atualizarCamposAdmin();
      abrirPainel('adminPanel'); abrirSecaoAdmin('points', true, false);
    }
    limparDestaqueRegistroAdmin();
    aviso('Registro removido e ação incluída na auditoria.', 'ok');
    try {
      if (collection === 'road_segments') await carregarSegmentosAdministrativos();
      if (collection === 'road_restrictions') await loadOfficialAlerts();
      if (collection === 'road_clearances') await carregarViadutosOficiais();
      if (collection === 'fuel_stations') { voltarListaPostos(); await carregarPostosCombustivel(); }
      await carregarRegistrosAdmin();
      await atualizarAuditoriasAdmin();
    } catch (error) {
      console.warn('Registro excluído, mas a atualização da lista falhou:', error.code || error.message);
      aviso('Registro excluído. Atualize o mapa para recarregar a lista.', 'warn');
    }
    return true;
  }

  /* AUDITORIA */
/** auditoria — criar registro auditoria. */
function criarRegistroAuditoria(action, entityCollection, recordId, record, typeOverride) {
    const coords = coordenadasRegistroAdmin(record);
    const start = coords[0];
    if (!start) throw Object.assign(new Error('O registro de auditoria precisa conter uma localização válida.'), {code:'audit-location-invalid'});
    const point = new firebase.firestore.GeoPoint(start.lat,start.lng);
    const end = coords.length > 1 ? coords[coords.length - 1] : null;
    return {
      actor_uid: currentUser.uid,
      actor_name: String(currentUser.displayName || '').slice(0, 120),
      actor_email: String(currentUser.email || '').slice(0, 254),
      action: action,
      entity_collection: entityCollection,
      record_id: String(recordId).slice(0, 128),
      record_type: String(typeOverride || record.alert_type || (record.surface === 'unpaved' ? 'trecho sem pavimento' : entityCollection)).slice(0, 80),
      record_name: String(record.name || record.road_name || record.description || 'Registro do mapa').slice(0, 160),
      location: point,
      ...(end ? {end_location: new firebase.firestore.GeoPoint(end.lat,end.lng)} : {}),
      ...(record.end_city ? {end_city: String(record.end_city).slice(0, 80)} : {}),
      ...(record.end_state_code ? {end_state_code: String(record.end_state_code).slice(0, 2)} : {}),
      ...(record.road_name ? {road_name: String(record.road_name).slice(0, 60)} : {}),
      ...(record.km ? {km: String(record.km).slice(0, 24)} : {}),
      ...(record.city ? {city: String(record.city).slice(0, 80)} : {}),
      ...(record.state_code ? {state_code: String(record.state_code).slice(0, 2)} : {}),
      created_at: firebase.firestore.FieldValue.serverTimestamp()
    };
  }

  const definicoesCategoriasAuditoria = [
    {id:'mapa', title:'Mapa e rodovias', types:['viaduto','restriction','road_clearances','road_restrictions','escape_area']},
    {id:'policia', title:'Bases policiais', types:['police_base']},
    {id:'gps', title:'GPS · trechos de terra e serra', types:['dirt','mountain_pass','trecho sem pavimento','road_segments']},
    {id:'postos', title:'Postos de combustível', types:['fuel_stations','posto de combustível','fuel']},
    {id:'alimentacao', title:'Restaurantes e lanchonetes', types:['restaurant','snack_bar']},
    {id:'pedagios', title:'Pedágios', types:['toll']},
    {id:'alertas', title:'Radares e lombadas', types:['radar','speed_bump']},
    {id:'apoio', title:'Serviços de apoio', types:['cabana','dealership','tire_shop','truck_workshop','auto_electrician','truck_accessories','road_support_base','parking','truck_gate','weigh_station']}
  ];

  /** auditoria — criar toolbar auditoria categoria. Operações: atualiza o conteúdo da tela, registra eventos. */
  function criarToolbarAuditoriaCategoria(state) {
    const toolbar = document.createElement('div');
    toolbar.className = 'admin-audit-category-toolbar';
    const sizeLabel = document.createElement('label');
    sizeLabel.textContent = 'Ações por página';
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Ações por página · ' + state.definition.title);
    [25, 50, 75, 100].forEach(size => select.add(new Option(String(size), String(size))));
    select.value = String(state.pageSize);
    select.addEventListener('change', () => {
      state.pageSize = Number(select.value);
      state.page = 0;
      if (state.serverPaged) void carregarAuditoriaCategoriaAdmin(state,true);
      else renderizarAuditoriaCategoriaAdmin(state);
    });
    sizeLabel.append(select);
    const previous = document.createElement('button');
    previous.className = 'btn secondary';
    previous.type = 'button';
    previous.textContent = 'Anterior';
    previous.addEventListener('click', () => {
      if (state.page > 0) { state.page--; renderizarAuditoriaCategoriaAdmin(state); }
    });
    const label = document.createElement('span');
    label.className = 'small';
    label.setAttribute('aria-live', 'polite');
    const next = document.createElement('button');
    next.className = 'btn secondary';
    next.type = 'button';
    next.textContent = 'Próxima';
    next.addEventListener('click', () => {
      const count = Math.max(1, Math.ceil(state.rows.length / state.pageSize));
      if (state.page < count - 1) { state.page++; renderizarAuditoriaCategoriaAdmin(state); }
      else if (state.serverPaged && state.hasMore) void carregarProximaPaginaAuditoria(state);
    });
    toolbar.append(sizeLabel, previous, label, next);
    state.controls.push({select, previous, label, next});
    return toolbar;
  }

  /** auditoria — criar cartao auditoria ponto. Operações: atualiza o conteúdo da tela. */
  function criarCartaoAuditoriaPonto(row, events) {
    const card = document.createElement('article');
    card.className = 'admin-audit-record admin-audit-point';
    const heading = document.createElement('strong');
    heading.className = 'admin-audit-point-title';
    heading.textContent = row.record_name || 'Ponto do mapa';
    const pointInfo = document.createElement('p');
    pointInfo.className = 'small';
    const lat = Number(row.location && row.location.latitude);
    const lng = Number(row.location && row.location.longitude);
    const coordinates = Number.isFinite(lat) && Number.isFinite(lng) ? lat.toFixed(6) + ', ' + lng.toFixed(6) : 'coordenadas indisponíveis';
    const endLat = Number(row.end_location && row.end_location.latitude);
    const endLng = Number(row.end_location && row.end_location.longitude);
    const end = Number.isFinite(endLat) && Number.isFinite(endLng) ? ' · fim ' + endLat.toFixed(6) + ', ' + endLng.toFixed(6) : '';
    pointInfo.textContent = 'Ponto: ' + [row.record_type || row.entity_collection, row.road_name, row.km && 'KM ' + row.km, row.city, row.state_code, row.end_state_code && 'UF final: ' + row.end_state_code, coordinates + end].filter(Boolean).join(' · ');
    const eventList = document.createElement('div');
    eventList.className = 'admin-audit-point-events';
    for (const eventRow of events) {
      const event = document.createElement('div');
      event.className = 'admin-audit-point-event';
      const action = document.createElement('strong');
      action.textContent = {insert:'Incluído', update:'Alterado', delete:'Excluído'}[eventRow.action] || 'Ação';
      const actor = document.createElement('p');
      actor.textContent = 'Responsável: ' + (eventRow.actor_name || 'Nome não informado') + (eventRow.actor_email ? ' · ' + eventRow.actor_email : '');
      const uid = document.createElement('p');
      uid.className = 'small';
      uid.textContent = 'UID: ' + (eventRow.actor_uid || '—');
      const time = document.createElement('p');
      time.className = 'small';
      const date = eventRow.created_at?.toDate ? eventRow.created_at.toDate() : null;
      time.textContent = 'Horário: ' + (date ? date.toLocaleString('pt-BR') : 'aguardando sincronização');
      event.append(action, actor, uid, time);
      eventList.append(event);
    }
    card.append(heading, pointInfo, eventList);
    return card;
  }

  /** auditoria — renderizar auditoria categoria admin. Operações: atualiza o conteúdo da tela. */
  function renderizarAuditoriaCategoriaAdmin(state) {
    state.list.replaceChildren();
    const pageCount = Math.max(1, Math.ceil(state.rows.length / state.pageSize));
    state.page = Math.max(0, Math.min(state.page, pageCount - 1));
    const start = state.page * state.pageSize;
    const pageRows = state.rows.slice(start, start + state.pageSize);
    const grouped = new Map();
    pageRows.forEach(row => {
      const key = String(row.entity_collection || '') + ':' + String(row.record_id || row.id);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(row);
    });
    for (const events of grouped.values()) state.list.append(criarCartaoAuditoriaPonto(events[0], events));
    if (state.error) state.list.textContent = 'Não foi possível carregar esta auditoria. Confira a conexão e tente novamente.';
    else if (state.loaded && !state.rows.length) state.list.textContent = 'Nenhuma ação desta categoria no filtro selecionado.';
    state.count.textContent = state.error ? 'Falha ao carregar' : state.loaded ? state.rows.length + ' ação(ões)' + (state.hasMore ? ' carregadas · há mais' : '') : state.loading ? 'Carregando…' : 'Abra para carregar';
    state.controls.forEach(control => {
      control.select.value = String(state.pageSize);
      control.label.textContent = state.rows.length
        ? 'Página ' + (state.page + 1) + (state.hasMore ? ' · mais disponíveis' : ' de ' + pageCount) + ' · ' + pageRows.length + ' ação(ões)'
        : 'Sem ações';
      control.previous.disabled = state.loading || state.error || state.page === 0;
      control.next.disabled = state.loading || state.error || (state.page >= pageCount - 1 && !state.hasMore);
      control.select.disabled = state.loading || state.error;
    });
  }

  /** auditoria — carregar auditoria categoria admin. Elementos: #adminAuditSection. */
  async function carregarAuditoriaCategoriaAdmin(state, forcar = false) {
    if (state.loading || (state.loaded && !forcar)) return;
    state.loading = true;
    state.loaded = false;
    state.error = false;
    state.allRows = [];
    state.rows = [];
    state.page = 0;
    state.serverPaged = false; state.hasMore = false; state.cursor = null;
    const key = chaveFiltroServidorAdmin(), ufs = estadosFiltroServidorAdmin(), uid = currentUser?.uid;
    renderizarAuditoriaCategoriaAdmin(state);
    try {
      const ref = db.collection('admin_audit_logs');
      let snapshot;
      if (key !== 'sem-uf') {
        try {
          const page = await consultarPaginaAuditoria(ref,state.definition.types,ufs,state.pageSize);
          if (uid !== currentUser?.uid || key !== chaveFiltroServidorAdmin()) return;
          state.serverKey = key; state.serverPaged = true; state.hasMore = page.more; state.cursor = page.cursor;
          state.allRows = page.docs.map(doc => ({id:doc.id,...doc.data()}));
          aplicarFiltroLocalCategoriaAdmin(state); state.loaded = true;
          return;
        } catch (error) {
          if (!String(error.code).endsWith('failed-precondition')) throw error;
          console.warn('Índice da paginação ainda indisponível; usando consulta anterior.',error.message);
        }
      }
      if (uid !== currentUser?.uid || key !== chaveFiltroServidorAdmin()) return;
      if (ufs.length) {
        if (!cacheAuditoriaRegionalAdmin || cacheAuditoriaRegionalAdmin.key !== key || cacheAuditoriaRegionalAdmin.uid !== uid) {
          const promise = consultarDocumentosPorUfAdmin(ref,ufs,['state_code','end_state_code']);
          cacheAuditoriaRegionalAdmin = {key,uid,promise};
          promise.catch(() => { if (cacheAuditoriaRegionalAdmin?.promise === promise) cacheAuditoriaRegionalAdmin = null; });
        }
        snapshot = await cacheAuditoriaRegionalAdmin.promise;
      } else snapshot = await ref.where('record_type', 'in', state.definition.types).get();
      if (uid !== currentUser?.uid || key !== chaveFiltroServidorAdmin()) return;
      state.serverKey = key;
      state.allRows = snapshot.docs.map(doc => ({id:doc.id, ...doc.data()})).filter(row => state.definition.types.includes(row.record_type));
      /** auditoria — timestamp. */
      const timestamp = value => value?.toMillis?.() ?? (value?.toDate?.().getTime() || (value ? Date.parse(value) : 0) || 0);
      state.allRows.sort((a, b) => timestamp(b.created_at) - timestamp(a.created_at));
      aplicarFiltroLocalCategoriaAdmin(state);
      state.loaded = true;
    } catch (error) {
      state.loaded = false;
      state.error = true;
      console.warn('Auditoria da categoria indisponível:', state.definition.id, error.code || error.message);
    } finally {
      state.loading = false;
      renderizarAuditoriaCategoriaAdmin(state);
      if (uid === currentUser?.uid && key !== chaveFiltroServidorAdmin() && state.details.open && !document.getElementById('adminAuditSection')?.hidden) void carregarAuditoriaCategoriaAdmin(state);
    }
  }

  /** auditoria — carregar proxima pagina auditoria. Operações: pode exibir avisos. Elementos: #adminAuditSection. */
  async function carregarProximaPaginaAuditoria(state) {
    if (state.loading || !state.serverPaged || !state.hasMore || !['master','admin'].includes(currentAdminRole)) return;
    const key = chaveFiltroServidorAdmin(), uid = currentUser?.uid;
    state.loading = true;
    renderizarAuditoriaCategoriaAdmin(state);
    try {
      const page = await consultarPaginaAuditoria(db.collection('admin_audit_logs'),state.definition.types,estadosFiltroServidorAdmin(),state.pageSize,state.cursor);
      if (uid !== currentUser?.uid || key !== chaveFiltroServidorAdmin()) return;
      const ids = new Set(state.allRows.map(row => row.id));
      state.allRows.push(...page.docs.filter(doc => !ids.has(doc.id)).map(doc => ({id:doc.id,...doc.data()})));
      state.cursor = page.cursor; state.hasMore = page.more;
      aplicarFiltroLocalCategoriaAdmin(state);
      if (state.page+1 < Math.ceil(state.rows.length/state.pageSize)) state.page++;
    } catch(error) {
      console.warn('Próxima página indisponível:',error.code || error.message);
      aviso('Não foi possível carregar a próxima página da auditoria. Tente novamente.', 'warn');
    } finally {
      state.loading = false; renderizarAuditoriaCategoriaAdmin(state);
      if (uid === currentUser?.uid && key !== chaveFiltroServidorAdmin() && state.details.open && !document.getElementById('adminAuditSection')?.hidden) void carregarAuditoriaCategoriaAdmin(state);
    }
  }

  /** auditoria — renderizar categorias auditoria admin. Operações: atualiza o conteúdo da tela, registra eventos. Elementos: #adminAuditCategories. */
  function renderizarCategoriasAuditoriaAdmin() {
    const host = document.getElementById('adminAuditCategories');
    montarFiltrosLocaisAdmin();
    if (!host || adminAuditCategories.length) return;
    host.replaceChildren();
    adminAuditCategories = definicoesCategoriasAuditoria.map(definition => {
      const details = document.createElement('details');
      details.className = 'admin-audit-category';
      const summary = document.createElement('summary');
      const title = document.createElement('strong');
      title.textContent = definition.title;
      const count = document.createElement('span');
      count.className = 'admin-audit-category-count';
      count.textContent = 'Abra para carregar';
      summary.append(title, count);
      const content = document.createElement('div');
      content.className = 'admin-audit-category-content';
      const list = document.createElement('div');
      list.setAttribute('aria-live', 'polite');
      const state = {definition, details, count, list, allRows:[], rows:[], page:0, pageSize:25, loaded:false, loading:false, error:false, controls:[]};
      content.append(criarToolbarAuditoriaCategoria(state), list, criarToolbarAuditoriaCategoria(state));
      details.append(summary, content);
      details.addEventListener('toggle', () => {
        if (details.open) void carregarAuditoriaCategoriaAdmin(state);
      });
      host.append(details);
      return state;
    });
  }

  /** auditoria — atualizar auditorias admin. */
  async function atualizarAuditoriasAdmin() {
    if (!db || !['master', 'admin'].includes(currentAdminRole)) return;
    renderizarCategoriasAuditoriaAdmin();
    cacheAuditoriaRegionalAdmin = null;
    adminAuditCategories.forEach(state => { state.loaded = false; });
    await Promise.all(adminAuditCategories.filter(state => state.details.open)
      .map(state => carregarAuditoriaCategoriaAdmin(state, true)));
  }

  /** auditoria — carregar auditoria admin. */
  async function carregarAuditoriaAdmin() {
    if (!db || !['master', 'admin'].includes(currentAdminRole)) return;
    renderizarCategoriasAuditoriaAdmin();
  }

  /* PORTARIAS E CADASTRO PELO MAPA */

// Tipos de estabelecimento compartilham o registro de entrada já usado nos dois aplicativos.
const tiposEstabelecimento = Object.freeze({farm:'Fazenda',warehouse:'Armazém / Silo',mill:'Usina'});

const iconesEntrada = {farm:'🚜',warehouse:'🏭',mill:'⚙️',truck_gate:'🚛'};
document.addEventListener('DOMContentLoaded', () => {
  for (const option of document.querySelectorAll('#adminRecordType option')) {
    const icon = iconesEntrada[option.value];
    if (icon) option.textContent = icon + ' ' + option.textContent;
  }
});

/** Cada toque guarda uma cópia da posição até a escolha da categoria. */
function menuDePontos(local = null, selecionado = null) {
  if (!temAcessoAoPainelAdmin()) return;
  const uid = currentUser?.uid;
  const menu = document.getElementById('pointActions');
  const lista = menu.querySelector('.point-actions');
  lista.replaceChildren();
  menu.querySelector('h2').textContent = local ? 'Adicionar neste local' : 'Adicionar ponto';
  function opcao(icone, texto, acao) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'btn secondary full';
    botao.textContent = icone + ' ' + texto;
    botao.setAttribute('aria-label', texto);
    botao.onclick = () => {
      menu.close();
      if (uid && currentUser?.uid === uid && temAcessoAoPainelAdmin()) acao();
    };
    lista.append(botao);
  }
  opcao('⛽', 'Cadastrar posto de combustível', () => abrirCadastroDireto('fuel', local));
  opcao('🚛', 'Cadastrar portaria de carga ou descarga', () => abrirCadastroDireto('truck_gate', local));
  for (const [tipo,nome] of Object.entries(tiposEstabelecimento)) {
    opcao(iconesEntrada[tipo], 'Cadastrar ' + nome, () => abrirCadastroDireto(tipo,local));
  }
  if (!local) opcao('🎙️', 'Gravar voz', iniciarAssistenteVozAdmin);
  opcao('🛣️', 'Outros pontos da rodovia', () => abrirCadastroDireto('road', local));
  if (selecionado && masterPodeEditarMapa()) opcao('✏️', 'Editar ponto existente', () => abrirEdicaoPontoMapa(selecionado));
  if (!menu.open) menu.showModal();
}

/** Reutiliza as permissões, o GPS, a marcação no mapa e a auditoria dos formulários. */
function abrirCadastroDireto(tipo, local = null) {
  if (!temAcessoAoPainelAdmin()) return;
  if (adminRecordEdit) {
    if (!confirm('Descartar a edição anterior para iniciar um novo cadastro?')) return;
    cancelarEdicaoRegistroAdmin();
  }
  const pagina = tipo === 'fuel' ? 'fuel' : 'road';
  const form = document.getElementById(pagina === 'fuel' ? 'adminFuelStationForm' : 'adminRoadForm');
  if (Array.from(form.querySelectorAll('input, textarea')).some(el => el.value && el.value !== el.defaultValue && !['checkbox','radio','hidden'].includes(el.type))
      && !confirm('Substituir o rascunho anterior por este novo cadastro?')) return;
  form.reset();
  adminPinTarget = null;
  adminMapPointDraft = local ? {lat:local.lat, lng:local.lng} : null;
  if (pagina === 'road') {
    document.getElementById('adminRecordType').value = (tipo === 'truck_gate' || tiposEstabelecimento[tipo]) ? tipo : '';
    atualizarCamposAdmin();
  }
  abrirPainel('adminPanel');
  abrirSecaoAdmin(pagina);
  if (!local) document.getElementById(pagina === 'road' ? 'adminFormStatus' : 'adminFuelStatus').textContent =
    'Use sua localização atual ou marque a entrada no mapa.';
}

/** Seleciona a coordenada verificada da portaria como destino, preservando origem e paradas. */
function escolherPortaria() {
  const menu = document.getElementById('gateOptions');
  const lista = menu.querySelector('.point-actions');
  const filtro = menu.querySelector('input');
  const entradas = roadsidePlaceRows.filter(row => row.record_type === 'truck_gate' &&
    row.verification_status === 'verified' && restrictionCoordinates(row)?.every(Number.isFinite));
  function exibir() {
    lista.replaceChildren();
    const termos = normalizarTextoDeBusca(filtro.value).split(/\s+/);
    for (const row of entradas) {
      const titulo = [row.name, row.city, row.state_code, row.description].filter(Boolean).join(' · ');
      if (!termos.every(t => normalizarTextoDeBusca(titulo).includes(t))) continue;
      const botao = document.createElement('button');
      botao.className = 'btn secondary full';
      botao.type = 'button';
      botao.textContent = titulo;
      botao.onclick = () => {
        menu.close();
        const campo = document.getElementById('destinationInput');
        clearTimeout(suggestionTimer);
        suggestionController?.abort();
        campo.value = [row.name, row.city, row.state_code].filter(Boolean).join(' · ');
        const coordinates = restrictionCoordinates(row);
        selectedFixedRouteDestination = null;
        selectedRoutePointCoordinates.set(campo.id, coordinates);
        document.getElementById('destinationSuggestions').classList.remove('open');
        sincronizarBotaoLimparCampo(campo);
        void mostrarDestinoPesquisa({name:campo.value, value:campo.value, coordinates}, campo);
      };
      lista.append(botao);
    }
    if (!lista.childElementCount) lista.textContent = 'Nenhuma portaria encontrada nos dados carregados.';
  }
  filtro.value = '';
  filtro.oninput = exibir;
  exibir();
  menu.showModal();
}

/** Extrai apenas o destino explícito. O foco da câmera (@) não identifica uma entrada. */
function coordenadaCompartilhada(texto) {
  if (!texto || texto.length>8192) return null;
  const par = valor => {
    const m = valor.trim().match(/^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)(?:\s*\([^()]*\))?$/);
    if (!m) return null;
    const lat=Number(m[1]), lng=Number(m[2]);
    return lat>=-34 && lat<=6 && lng>=-74 && lng<=-28 ? [lat,lng] : null;
  };
  const links=texto.match(/(?:https:\/\/|geo:)[^\s<>"]+/g);
  if (!links) return par(texto);
  if (links.length!==1) return null;
  try {
    const url=new URL(links[0]);
    if (url.protocol==='geo:') return par(url.searchParams.get('q')??url.pathname.split(';')[0]);
    const path=decodeURIComponent(url.pathname);
    if (url.protocol!=='https:' || url.username || url.password || url.port) return null;
    if (!['maps.google.com','maps.google.com.br'].includes(url.hostname) &&
        !(['www.google.com','google.com','google.com.br','www.google.com.br'].includes(url.hostname) && /^\/maps(?:\/|$)/.test(path))) return null;
    for (const key of ['destination','daddr','query','q']) {
      const valores=url.searchParams.getAll(key);
      if (valores.length) return valores.length===1 ? par(valores[0]) : null;
    }
    if (path.startsWith('/maps/dir/')) {
      const partes=path.slice(10).split(/\/(?:@|data=)/)[0].split('/');
      return partes.length>=2 ? par(partes.at(-1)) : null;
    }
    const pins=[...path.matchAll(/!3d(-?[\d.]+)!4d(-?[\d.]+)(?=!|\/|$)/g)];
    if (pins.length) return pins.length===1 ? par(pins[0][1]+','+pins[0][2]) : null;
    return par(path.match(/^\/maps\/(?:place|search)\/([^/]+)/)?.[1].replaceAll('+',' ')||'');
  } catch { return null; }
}

/** Não inicia viagem nem publica portaria. Preserva origem e paradas. */
function importarLocalMapa() {
  dismissMainMenu();
  if (document.body.classList.contains('navigation-mode')) return aviso('Estacione e encerre a navegação primeiro.','warn');
  const texto=prompt('Cole as coordenadas ou o link completo do Google Maps. Para link curto, abra no navegador e copie o endereço expandido.');
  if (!texto) return;
  const coordinates=coordenadaCompartilhada(texto);
  if (!coordinates) return aviso('Ponto não identificado. Copie as coordenadas do alfinete no Google Maps.','warn');
  const nome=coordinates.join(', ');
  if (!confirm('Usar '+nome+' como destino? Confira a entrada do caminhão antes de seguir.')) return;
  const campo=document.getElementById('destinationInput');
  clearTimeout(suggestionTimer);
  suggestionController?.abort();
  selectedFixedRouteDestination=null;
  selectedRoutePointCoordinates.set(campo.id,coordinates);
  campo.value=nome;
  document.getElementById('destinationSuggestions').classList.remove('open');
  sincronizarBotaoLimparCampo(campo);
  expandirBuscaDeRota();
  void mostrarDestinoPesquisa({name:nome,value:nome,coordinates},campo);
}
/* USUARIOS E CADASTRO */
/** usuarios e cadastro — aplicar ponto long press ao formulario admin. Operações: atualiza o conteúdo da tela. */
function aplicarPontoLongPressAoFormularioAdmin(page) {
    if (!adminMapPointDraft || !['road', 'fuel'].includes(page)) return;
    const point = adminMapPointDraft;
    adminMapPointDraft = null;
    const prefix = page === 'fuel' ? 'adminFuel' : 'admin';
    const latitude = document.getElementById(prefix + 'Lat');
    const longitude = document.getElementById(prefix + 'Lng');
    if (!latitude || !longitude) return;
    definirCoordenadasCadastroAdmin(page, point.lat, point.lng);
    const status = document.getElementById(page === 'fuel' ? 'adminFuelStatus' : 'adminFormStatus');
    if (status) status.textContent = 'Ponto marcado pelo toque longo. Identificando cidade e UF…';
    preencherCidadeUfPorCoordenadas(point.lat, point.lng, page).then(found => {
      if (!status || found === null) return;
      status.textContent = found
        ? 'Ponto, cidade e UF preenchidos automaticamente. Confira antes de salvar.'
        : 'Ponto marcado; confira cidade e UF no formulário antes de salvar.';
    });
  }

  /** usuarios e cadastro — abrir secao admin. Operações: atualiza o conteúdo da tela. Elementos: #adminWorkspace, #adminQuickLinks, #adminMainNote. */
  function abrirSecaoAdmin(page, registrarHistorico = true, carregarDados = true) {
    if (!temAcessoAoPainelAdmin()) return;
    const workspace = document.getElementById('adminWorkspace');
    if (!workspace) return;
    if (page === 'home' && registrarHistorico && history.state?.gpsView === 'adminSubpage') {
      history.back();
      return;
    }
    if (page !== 'home' && registrarHistorico
        && !(history.state?.gpsView === 'adminSubpage' && history.state?.adminPage === page)) {
      history.pushState({...(history.state || {}), gpsApp:true, gpsView:'adminSubpage', adminPage:page}, '', location.href);
    }
    const home = page === 'home';
    const pageInfo = {
      road:['adminRoadSection','Cadastro de rodovia'],
      fuel:['adminFuelSection','Postos de combustível'],
      users:['adminUsersSection','Acessos administrativos'],
      audit:['adminAuditSection','Auditoria por região e categoria'],
      points:['adminRecordsSection','Gerenciar pontos']
    };
    const [targetId, title] = pageInfo[page] || [null,''];
    document.getElementById('adminQuickLinks').hidden = !home;
    document.getElementById('adminMainNote').hidden = !home;
    document.getElementById('adminSubpageHeader').hidden = home;
    document.getElementById('adminSubpageTitle').textContent = title;
    Array.from(workspace.children).filter(node => node.classList?.contains('admin-section-card'))
      .forEach(section => { section.hidden = home || section.id !== targetId; });
    if (page === 'audit') void atualizarAuditoriasAdmin();
    if (page === 'points') { renderizarCategoriasRegistrosAdmin(); if (carregarDados) void carregarRegistrosAdmin(false); }
    if (page === 'users') { void carregarListaUsuariosCadastrados(); void carregarListaAdministradores(); }
    aplicarPontoLongPressAoFormularioAdmin(page);
  }

  /** usuarios e cadastro — carregar lista usuarios cadastrados. Operações: atualiza o conteúdo da tela. Elementos: #newAdminUser. */
  async function carregarListaUsuariosCadastrados() {
    const select = document.getElementById('newAdminUser');
    if (!select || currentAdminRole !== 'master') return;
    select.replaceChildren(new Option('Carregando usuários…', ''));
    try {
      const snapshot = await db.collection('registered_users').limit(500).get();
      const users = snapshot.docs.map(doc => ({uid: doc.id, ...doc.data()}))
        .sort((a, b) => String(a.display_name || a.email || a.uid).localeCompare(String(b.display_name || b.email || b.uid), 'pt-BR'));
      select.replaceChildren(new Option(users.length ? 'Selecione um usuário cadastrado' : 'Nenhum usuário listado ainda', ''));
      for (const user of users) {
        const option = document.createElement('option');
        option.value = user.uid;
        option.textContent = [user.display_name, user.email, 'UID: ' + user.uid].filter(Boolean).join(' · ');
        select.append(option);
      }
    } catch (error) {
      select.replaceChildren(new Option('Não foi possível carregar a lista', ''));
      console.warn('Diretório de usuários indisponível:', error.code || error.message);
    }
  }

  /** usuarios e cadastro — carregar lista administradores. Operações: atualiza o conteúdo da tela, registra eventos. Elementos: #adminUsersList. */
  async function carregarListaAdministradores() {
    const host = document.getElementById('adminUsersList');
    host.replaceChildren();
    if (currentAdminRole !== 'master') return;
    try {
      const snapshot = await db.collection('admin_users').get();
      for (const doc of snapshot.docs) {
        const row = doc.data();
        const item = document.createElement('div');
        item.className = 'card admin-record';
        const text = document.createElement('span');
        text.textContent = `${doc.id} · ${row.role || 'sem função'}`;
        item.append(text);
        const podeRemover = doc.id !== currentAdminUid && (
          row.role === 'admin' || (currentAdminIsPrimary && row.role === 'master' && row.is_primary !== true)
        );
        if (podeRemover) {
          const remove = document.createElement('button');
          remove.className = 'btn danger';
          remove.type = 'button';
          remove.textContent = 'Remover';
          remove.addEventListener('click', () => removerAdministrador(doc.id, row.role));
          item.append(remove);
        }
        host.append(item);
      }
      if (!snapshot.size) host.textContent = 'Nenhum administrador cadastrado.';
    } catch (error) {
      host.textContent = 'A lista de administradores só fica disponível para o administrador principal.';
      console.warn('Lista de administradores indisponível:', error.code);
    }
  }

  /** usuarios e cadastro — adicionar administrador. Operações: pode exibir avisos. Elementos: #newAdminUid, #newAdminUser, #newAdminRole. */
  async function adicionarAdministrador() {
    if (currentAdminRole !== 'master') return;
    const uidInput = document.getElementById('newAdminUid');
    const userSelect = document.getElementById('newAdminUser');
    const uid = (userSelect && userSelect.value ? userSelect.value : uidInput.value).trim();
    const role = document.getElementById('newAdminRole').value;
    if (!uid || uid.length > 128 || /\s/.test(uid)) { aviso('Informe um UID Firebase válido.', 'warn'); return; }
    if (role === 'master' && !currentAdminIsPrimary) { aviso('Somente a conta master principal pode criar outras contas master.', 'error'); return; }
    try {
      const target = db.collection('admin_users').doc(uid);
      if ((await target.get()).exists) { aviso('Esse UID já tem uma função administrativa.', 'warn'); return; }
      await target.set({role, is_primary: false, created_by: currentAdminUid, created_at: firebase.firestore.FieldValue.serverTimestamp()});
      uidInput.value = '';
      if (userSelect) userSelect.value = '';
      aviso(role === 'master' ? 'Conta master adicionada.' : 'Administrador adicionado.', 'ok');
      await carregarListaAdministradores();
    } catch (error) {
      aviso('Não foi possível adicionar. Confirme se as regras administrativas já estão ativas.', 'error');
      console.warn('Cadastro de administrador recusado:', error.code);
    }
  }

  /** usuarios e cadastro — remover administrador. Operações: pode exibir avisos. */
  async function removerAdministrador(uid, role) {
    if (currentAdminRole !== 'master' || uid === currentAdminUid) return;
    if (role === 'master' && !currentAdminIsPrimary) { aviso('Somente a conta principal pode remover outra conta master.', 'error'); return; }
    if (!['admin', 'master'].includes(role)) return;
    if (!confirm(`Remover esta conta ${role === 'master' ? 'master' : 'administradora'}? Ela perderá o acesso correspondente.`)) return;
    try {
      await db.collection('admin_users').doc(uid).delete();
      await carregarListaAdministradores();
      aviso('Acesso administrativo removido.', 'ok');
    } catch (error) {
      aviso('Não foi possível remover esse acesso.', 'error');
      console.warn('Remoção de administrador recusada:', error.code);
    }
  }

  /** usuarios e cadastro — marcar ponto admin. Operações: pode exibir avisos. */
  function marcarPontoAdmin(target) {
    if (!['master', 'admin'].includes(currentAdminRole)) return;
    adminPinTarget = target;
    fecharPaineis();
    aviso(target === 'end' ? 'Toque no mapa para marcar o fim do trecho.' : 'Toque no mapa para marcar o ponto.');
  }

  const adminGeocodeSequence = {};
  const adminGeocodeControllers = {};
  function prefixoCadastroAdmin(target) {
    return target === 'fuel' ? 'adminFuel' : target === 'end' ? 'adminEnd' : 'admin';
  }
  function invalidarGeocodificacaoAdmin(target) {
    adminGeocodeControllers[target]?.abort();
    adminGeocodeSequence[target] = (adminGeocodeSequence[target] || 0) + 1;
  }
  function limparCidadeUfAdmin(target) {
    const prefix = prefixoCadastroAdmin(target);
    document.getElementById(prefix + 'City').value = '';
    document.getElementById(prefix + 'State').value = '';
  }
  function coordenadasCadastroAdmin(target) {
    const prefix = prefixoCadastroAdmin(target);
    const valores = ['Lat','Lng'].map(sufixo => document.getElementById(prefix + sufixo).value.trim());
    if (valores.some(v => !v)) return null;
    const [lat,lng] = valores.map(Number);
    return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat)<=90 && Math.abs(lng)<=180 ? [lat,lng] : null;
  }
  function definirCoordenadasCadastroAdmin(target, latitude, longitude) {
    const prefix = prefixoCadastroAdmin(target);
    const anterior = coordenadasCadastroAdmin(target);
    invalidarGeocodificacaoAdmin(target);
    if (!anterior || Math.abs(anterior[0]-Number(latitude))>0.000001 || Math.abs(anterior[1]-Number(longitude))>0.000001) {
      limparCidadeUfAdmin(target);
    }
    document.getElementById(prefix + 'Lat').value = Number(latitude).toFixed(6);
    document.getElementById(prefix + 'Lng').value = Number(longitude).toFixed(6);
  }
  const ADMIN_UFS = {
    acre:'AC',alagoas:'AL',amapa:'AP',amazonas:'AM',bahia:'BA',ceara:'CE',
    'distrito federal':'DF','espirito santo':'ES',goias:'GO',maranhao:'MA',
    'mato grosso':'MT','mato grosso do sul':'MS','minas gerais':'MG',para:'PA',
    paraiba:'PB',parana:'PR',pernambuco:'PE',piaui:'PI','rio de janeiro':'RJ',
    'rio grande do norte':'RN','rio grande do sul':'RS',rondonia:'RO',roraima:'RR',
    'santa catarina':'SC','sao paulo':'SP',sergipe:'SE',tocantins:'TO'
  };
  /** usuarios e cadastro — sigla uf admin. */
  function siglaUfAdmin(address) {
    const values = [address.state_code,address.statecode,address['ISO3166-2-lvl4'],address['ISO3166-2-lvl6'],address.state];
    for (const value of values) {
      const raw = String(value || '').trim().toUpperCase().replace(/^BR[-:]/,'');
      if (Object.values(ADMIN_UFS).includes(raw)) return raw;
      const name = ADMIN_UFS[normalizarTextoDeBusca(value)];
      if (name) return name;
    }
    return '';
  }
  /** usuarios e cadastro — preencher cidade uf por coordenadas. Operações: faz uma consulta de rede. */
  async function preencherCidadeUfPorCoordenadas(latitude, longitude, target = 'road') {
    invalidarGeocodificacaoAdmin(target);
    const requestId = adminGeocodeSequence[target];
    const controller = new AbortController();
    adminGeocodeControllers[target] = controller;
    const prefix = prefixoCadastroAdmin(target);
    const atual = () => {
      const coords = coordenadasCadastroAdmin(target);
      return requestId === adminGeocodeSequence[target] && !controller.signal.aborted &&
        coords && Math.abs(coords[0]-Number(latitude))<=0.00001 && Math.abs(coords[1]-Number(longitude))<=0.00001;
    };
    if (!atual()) return null;
    const cityInput = document.getElementById(prefix + 'City');
    const stateInput = document.getElementById(prefix + 'State');
    const originalCity = cityInput.value, originalState = stateInput.value;
    const catalog = await carregarCatalogoMunicipios().catch(() => []);
    if (!atual()) return null;
    // O catálogo valida nome e UF, não a geometria do limite municipal.
    if (!catalog.length) return false;
    const query = new URLSearchParams({lat:String(latitude),lon:String(longitude)});
    const providers = [
      ['https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=10&accept-language=pt-BR&'+query, data=>[data.address || {}]],
      ['https://photon.komoot.io/reverse?lang=pt&limit=1&'+query, data=>(data.features || []).map(item=>item.properties || {})]
    ];
    for (const [url, extract] of providers) {
      if (!atual()) return null;
      try {
        const response = await fetch(url,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(7000)])});
        if (!response.ok) continue;
        const addresses = extract(await response.json());
        if (!atual()) return null;
        for (const address of addresses) {
          if (address.country_code && String(address.country_code).toLowerCase() !== 'br') continue;
          if (address.countrycode && String(address.countrycode).toLowerCase() !== 'br') continue;
          const uf = siglaUfAdmin(address);
          const names = [address.municipality,address.city,address.town,address.village,address.county].filter(Boolean);
          if (!uf || !names.length) continue;
          const municipio = names.map(name=>catalog.find(item=>item.uf===uf && item.busca===normalizarTextoDeBusca(name))).find(Boolean);
          if (!municipio) continue;
          if (!atual()) return null;
          // Cidade e UF formam um par. Não sobrescreva uma revisão manual concorrente
          // nem combine um município digitado com uma UF incompatível.
          if (cityInput.value !== originalCity || stateInput.value !== originalState) return false;
          if (originalCity.trim() && normalizarTextoDeBusca(originalCity) !== municipio.busca ||
              originalState.trim() && originalState.trim().toUpperCase() !== uf) return false;
          cityInput.value = String(municipio.nome).slice(0,80);
          stateInput.value = uf;
          return true;
        }
      } catch (error) {
        if (!atual()) return null;
        console.warn('Consulta de município indisponível:', error);
      }
    }
    return atual() ? false : null;
  }
  /** usuarios e cadastro — usar local exato admin. Operações: pode exibir avisos, atualiza o conteúdo da tela. */
  function usarLocalExatoAdmin(target) {
    if (!['master', 'admin'].includes(currentAdminRole)) {
      aviso('Acesso administrativo necessário.', 'error');
      return;
    }
    if (!navigator.geolocation) {
      aviso('Este navegador não disponibiliza localização. Use o mapa para marcar o ponto.', 'error');
      return;
    }
    const statusId = target === 'fuel' ? 'adminFuelStatus' : 'adminFormStatus';
    const status = document.getElementById(statusId);
    status.textContent = 'Obtendo sua localização exata…';
    const uid = currentUser?.uid;
    const ticket = (adminGeocodeSequence[target] || 0)+1;
    adminGeocodeSequence[target] = ticket;
    const ativo = () => uid && currentUser?.uid === uid && temAcessoAoPainelAdmin() &&
      adminGeocodeSequence[target] === ticket && !adminPinTarget;
    // Aproveite apenas a leitura recente e precisa do mapa no momento do toque.
    const precisa = p => p?.coords && Number.isFinite(p.coords.latitude) && Number.isFinite(p.coords.longitude) &&
      p.coords.accuracy > 0 && p.coords.accuracy <= 20 && Math.abs(Date.now()-p.timestamp) <= 5000;
    function marcar(position) {
      if (!ativo()) return;
      if (!precisa(position)) {
        status.textContent = 'Aguarde um sinal de GPS com precisão de até 20 m ou marque a entrada no mapa.';
        return;
      }
      const latitude = position.coords.latitude.toFixed(6);
      const longitude = position.coords.longitude.toFixed(6);
      definirCoordenadasCadastroAdmin(target, latitude, longitude);
      if (map) map.setView([Number(latitude), Number(longitude)], Math.max(map.getZoom(), 16), {animate: true});
      if (['road', 'fuel', 'end'].includes(target)) {
        status.textContent = target === 'end'
          ? 'Ponto final preenchido. Identificando cidade e UF…'
          : 'Localização preenchida. Identificando cidade e UF…';
        preencherCidadeUfPorCoordenadas(latitude, longitude, target).then(localEncontrado => {
          if (localEncontrado === null) return;
          status.textContent = localEncontrado
            ? 'Localização, cidade e UF preenchidas. Confira antes de salvar.'
            : 'Coordenadas preenchidas; não identifiquei cidade e UF automaticamente. Confira os campos antes de salvar.';
        });
      }
    }
    if (precisa(ultimaPosicaoGps)) return marcar(ultimaPosicaoGps);
    navigator.geolocation.getCurrentPosition(marcar, error => {
      if (!ativo()) return;
      if (error.code !== 1 && precisa(ultimaPosicaoGps)) return marcar(ultimaPosicaoGps);
      status.textContent = error.code === 1
        ? 'Permita o acesso à localização nas configurações do navegador/aplicativo ou marque o ponto no mapa.'
        : 'Não foi possível obter o GPS agora. Tente novamente ou marque o ponto no mapa.';
    }, {enableHighAccuracy: true, timeout: 15000, maximumAge: 0});
  }

  
  // Coordenadas digitadas: invalidar a localização anterior ao editar e consultar
  // somente ao concluir a edição do campo, não em cada tecla.
  for (const target of ['road','end','fuel']) {
    const prefix = prefixoCadastroAdmin(target);
    const status = document.getElementById(target === 'fuel' ? 'adminFuelStatus' : 'adminFormStatus');
    for (const suffix of ['Lat','Lng']) {
      const field = document.getElementById(prefix + suffix);
      field.addEventListener('input', () => {
        invalidarGeocodificacaoAdmin(target);
        limparCidadeUfAdmin(target);
        status.textContent = 'Coordenadas alteradas; confira município e UF.';
      });
      field.addEventListener('change', async () => {
        if (!temAcessoAoPainelAdmin()) return;
        const coords = coordenadasCadastroAdmin(target);
        if (!coords) return;
        status.textContent = 'Identificando município e UF…';
        const found = await preencherCidadeUfPorCoordenadas(...coords,target);
        if (found !== null) status.textContent = found ?
          'Município e UF sugeridos. Confira antes de salvar.' :
          'Não foi possível confirmar município e UF automaticamente. Confira ou preencha manualmente.';
      });
    }
    document.getElementById(target === 'fuel' ? 'adminFuelStationForm' : 'adminRoadForm')
      .addEventListener('reset', () => invalidarGeocodificacaoAdmin(target));
  }
/* CADASTRO POR VOZ */
/** cadastro por voz — iniciar assistente voz admin. Operações: atualiza o conteúdo da tela, pode exibir avisos. Elementos: #homeVoiceStatus. */
function iniciarAssistenteVozAdmin() {
    if (!['master', 'admin'].includes(currentAdminRole)) {
      const status = document.getElementById('homeVoiceStatus');
      if (status) {
        status.hidden = false;
        status.textContent = 'Entre com uma conta de administrador ou master para gravar um ponto.';
      }
      aviso('Acesso administrativo necessário para gravar um ponto.', 'error');
      return;
    }
    iniciarPreenchimentoVozAdmin('road', {fromHome: true, autoDetectTarget: true});
  }

  /** cadastro por voz — iniciar preenchimento voz admin. Operações: atualiza o conteúdo da tela, pode exibir avisos. Elementos: #adminVoiceTranscript. */
  function iniciarPreenchimentoVozAdmin(target = 'road', options = {}) {
    const fromHome = options?.fromHome === true;
    const status = document.getElementById(fromHome ? 'homeVoiceStatus' : target === 'fuel' ? 'adminFuelVoiceStatus' : 'adminVoiceStatus');
    /** cadastro por voz — feedback. Operações: atualiza o conteúdo da tela, pode exibir avisos. */
    const feedback = (message, type = 'ok') => {
      if (status) {
        status.hidden = false;
        status.textContent = message;
      }
      aviso(message, type, 7000);
    };
    if (!['master', 'admin'].includes(currentAdminRole)) {
      feedback('Acesso administrativo necessário para gravar um ponto.', 'error');
      return;
    }
    const button = document.getElementById(fromHome ? 'homeVoiceAssistant' : target === 'fuel' ? 'adminFuelVoiceButton' : 'adminVoiceButton');
    if (!button) {
      feedback('Não encontrei o botão de gravação. Atualize a tela e tente novamente.', 'error');
      return;
    }
    const recognition = criarReconhecimentoVoz();
    if (!recognition) {
      feedback('O reconhecimento de voz não está disponível neste navegador. Tente abrir o aplicativo atualizado ou digite os dados manualmente.', 'error');
      return;
    }
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = false;
    let resultadoRecebido = false;
    let falhaCaptura = false;
    button.disabled = true;
    button.classList.add('is-recording');
    if (status) {
      status.hidden = false;
      status.textContent = 'Preparando o microfone…';
    }
    recognition.onstart = () => {
      if (status) status.textContent = 'Gravando agora. Diga o que deseja cadastrar; a localização será capturada no início da gravação.';
      aviso('Gravando: descreva o ponto. Vou usar sua localização do início da gravação.', 'ok', 7000);
    };
    const recordingStartedAt = Date.now();
    const last = ultimaPosicaoGps;
    const recent = last && Math.abs(recordingStartedAt - Number(last.timestamp)) <= 5000 && Number(last.coords?.accuracy) <= 50 ? last : null;
    const positionAtRecordingStart = new Promise(resolve => {
      if (recent) { resolve(recent); return; }
      if (!navigator.geolocation) { resolve(null); return; }
      navigator.geolocation.getCurrentPosition(position => resolve(position), () => resolve(null), {enableHighAccuracy: true, timeout: 15000, maximumAge: 3000});
    });
    recognition.onresult = async event => {
      if (resultadoRecebido) return;
      resultadoRecebido = true;
      const transcript = Array.from(event.results || [], result => result[0]?.transcript || '').join(' ').trim();
      if (!transcript) {
        feedback('Não consegui entender o áudio. Toque em “Gravar voz” para gravar novamente ou preencha manualmente.', 'error');
        return;
      }
      if (status) status.textContent = 'Áudio capturado. Preparando os campos para conferência…';
      const activeTarget = options?.autoDetectTarget && !detectarPedagioPorVoz(transcript) && !/\b(?:viaduto|passarela|ponte baixa|posto policial|posto da prf|posto de pesagem)\b/i.test(transcript) && /\bposto(?:\s+(?:de\s+)?(?:combust[ií]vel|gasolina))?\b/i.test(transcript) ? 'fuel' : target;
      const form = document.getElementById(activeTarget === 'fuel' ? 'adminFuelStationForm' : 'adminRoadForm');
      if (fromHome) {
        const hasDraft = Array.from(form.querySelectorAll('input, textarea')).some(field => !['checkbox','radio','hidden'].includes(field.type) && field.value.trim() && field.value !== field.defaultValue);
        const isEditing = activeTarget === 'road' && Boolean(adminRecordEdit);
        if ((hasDraft || isEditing) && !window.confirm('Há informações ainda não salvas no formulário. Substituí-las pelos novos dados falados?')) {
          if (status) status.textContent = 'Captura cancelada. As informações anteriores foram mantidas.';
          return;
        }
        form.reset();
        adminMapPointDraft = null;
        adminPinTarget = null;
        if (activeTarget === 'road') {
          encerrarEdicaoRegistroAdmin();
          atualizarCamposAdmin();
          document.getElementById('adminVoiceTranscript').value = transcript;
        }
      } else if (activeTarget === 'road') {
        document.getElementById('adminVoiceTranscript').value = transcript;
      }
      const parsed = preencherFormularioAdminPorTexto(transcript, activeTarget, options?.autoDetectTarget === true);
      let resultMessage;
      try {
        // Captura sempre a posição do início da fala para não depender de o usuário dizer “aqui”.
        const position = await positionAtRecordingStart;
        if (!position || !Number.isFinite(position.coords.latitude) || !Number.isFinite(position.coords.longitude) || position.coords.accuracy > 100) throw new Error('GPS preciso não disponível.');
        const prefix = activeTarget === 'fuel' ? 'adminFuel' : 'admin';
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        definirCoordenadasCadastroAdmin(activeTarget === 'fuel' ? 'fuel' : 'road',latitude,longitude);
        if (map) { try { map.setView([latitude, longitude], Math.max(map.getZoom(), 16), {animate: true}); } catch {} }
        if (status) status.textContent = 'Ponto localizado. Identificando a cidade e a sigla do estado…';
        const geocodeTarget = activeTarget === 'fuel' ? 'fuel' : 'road';
        const cidadeUfPreenchida = await preencherCidadeUfPorCoordenadas(latitude, longitude, geocodeTarget);
        const mensagemCidadeUf = cidadeUfPreenchida
          ? ' Cidade e sigla do estado preenchidas.'
          : ' Não consegui identificar a cidade e o estado automaticamente; confira esses campos no formulário.';
        resultMessage = parsed + ' Localização capturada no início da gravação.' + mensagemCidadeUf + ' Confira o ponto; nada foi salvo ainda.';
      } catch {
        resultMessage = parsed + ' Não consegui obter o GPS no início da gravação. Use “Usar minha localização atual” ou marque o ponto no mapa; nada foi salvo.';
      }
      if (fromHome) {
        abrirPainel('adminPanel');
        abrirSecaoAdmin(activeTarget === 'fuel' ? 'fuel' : 'road');
        const panelStatus = document.getElementById(activeTarget === 'fuel' ? 'adminFuelVoiceStatus' : 'adminVoiceStatus');
        if (panelStatus) panelStatus.textContent = resultMessage;
        form.scrollIntoView({behavior: 'smooth', block: 'start'});
      } else if (status) {
        status.textContent = resultMessage;
      }
    };
    recognition.onerror = event => {
      falhaCaptura = true;
      const mensagens = {
        'not-allowed': 'Permita o uso do microfone nas configurações do aplicativo ou do navegador.',
        'service-not-allowed': 'O serviço de reconhecimento de voz está bloqueado. Confira a permissão do microfone.',
        'audio-capture': 'Não encontrei um microfone disponível. Confira as permissões do aparelho.',
        'no-speech': 'Não detectei fala. Toque em “Gravar voz” e tente falar novamente.',
        'network': 'A transcrição precisa de internet. Verifique a conexão e tente novamente.',
        'aborted': 'A gravação foi interrompida. Toque em “Gravar voz” para tentar de novo.'
      };
      feedback(mensagens[event.error] || 'Não consegui transcrever. Verifique a permissão do microfone e tente novamente.', 'error');
    };
    recognition.onend = () => {
      button.disabled = false;
      button.classList.remove('is-recording');
      if (!resultadoRecebido && !falhaCaptura && status) {
        status.textContent = 'A gravação terminou sem captar fala. Toque em “Gravar voz” para tentar novamente.';
      }
    };
    try { recognition.start(); }
    catch (error) {
      falhaCaptura = true;
      button.disabled = false;
      button.classList.remove('is-recording');
      feedback('Não foi possível iniciar o microfone. Confira a permissão de gravação e tente novamente.', 'error');
      console.warn('Falha ao iniciar reconhecimento de voz:', error);
    }
  }

  /** cadastro por voz — extrair altura viaduto por voz. */
  function extrairAlturaViadutoPorVoz(texto) {
    const normal = normalizarTextoDeBusca(texto).replace(/\s+/g, ' ');
    const unidades = {zero:0,um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,onze:11,doze:12,treze:13,quatorze:14,catorze:14,quinze:15,dezesseis:16,dezessete:17,dezoito:18,dezenove:19,vinte:20,trinta:30,quarenta:40,cinquenta:50,sessenta:60,setenta:70,oitenta:80,noventa:90};
    const palavras = Object.keys(unidades).sort((a,b)=>b.length-a.length).join('|');
    const inteiro = '(?:\\d{1,2}|(?:'+palavras+')(?:\\s+e\\s+(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove))?)';
    const numero = '(?:\\d{1,2}(?:[,.]\\d{1,2})?|(?:'+palavras+'))';
    /** cadastro por voz — ler. */
    const ler = s => {
      if (/^\d/.test(s)) return Number(s.replace(',','.'));
      return s.split(/\s+e\s+/).reduce((sum,p)=>sum+(unidades[p]??NaN),0);
    };
    const medida = '(?<metros>'+numero+')(?:\\s*(?:metros?|m)\\s*(?:e\\s*)?(?<centimetros>'+inteiro+')\\s*(?:centimetros?|cm)?\\b|\\s*(?:virgula|ponto|e)\\s*(?<decimal>'+inteiro+')\\b|\\s*(?:metros?|m)\\b)?';
    const patterns = [
      '\\baltura(?:\\s+(?:livre|maxima|do viaduto))?\\s*(?:(?:de|e|tem|mede|igual a)\\s*)*'+medida,
      '\\b(?:viaduto|passarela|ponte baixa)\\s+(?:(?:com|de|tem|mede|possui)\\s+)?'+medida,
      '\\b'+medida+'\\s*(?:de\\s+)?altura\\b'
    ];
    for (const pattern of patterns) {
      const match = normal.match(new RegExp(pattern,'i'));
      if (!match?.groups) continue;
      const {metros,centimetros,decimal} = match.groups;
      let valor = ler(metros);
      if (centimetros !== undefined) valor += ler(centimetros)/100;
      if (decimal !== undefined) {
        const d = ler(decimal);
        valor += d / (decimal.startsWith('0') || d >= 10 ? 100 : 10);
      }
      if (Number.isFinite(valor) && valor >= .1 && valor <= 30) return Math.round(valor*100)/100;
    }
    return null;
  }

  /** cadastro por voz — detectar pedagio por voz. */
  function detectarPedagioPorVoz(texto) {
    const s = normalizarTextoDeBusca(texto);
    return /\b(?:pedagios?|pedajios?|pedagio[s]?|pe de agio|pra[cç]a de cobranca|free[ -]?flow|portagem)\b/.test(s);
  }

  /** cadastro por voz — calcular tarifas por eixo. */
  function calcularTarifasPorEixo(valor) {
    if (valor == null || String(valor).trim() === '') return null;
    const numero = Number(String(valor).replace(',', '.'));
    if (!Number.isFinite(numero) || numero < 0 || Math.abs(numero*100-Math.round(numero*100)) > .000001) return null;
    const centavos = Math.round(numero * 100);
    if (!Number.isSafeInteger(centavos*9)) return null;
    return Object.fromEntries(Array.from({length:8}, (_,i)=>[String(i+2), centavos*(i+2)/100]));
  }

  /** cadastro por voz — atualizar tarifas por eixo. Elementos: #adminTollPerAxle. */
  function atualizarTarifasPorEixo(preencher = true) {
    const base = document.getElementById('adminTollPerAxle');
    const tarifas = calcularTarifasPorEixo(base.value);
    base.setCustomValidity(base.value !== '' && !tarifas ? 'Informe um valor válido com até duas casas decimais.' : '');
    for (let axle=2; axle<=9; axle++) {
      const field = document.getElementById('adminTollAxle'+axle);
      field.readOnly = Boolean(tarifas);
      if (tarifas && preencher) field.value = tarifas[String(axle)].toFixed(2);
    }
    // Ao apagar a tarifa fixa, os totais permanecem editáveis para revisão manual.
  }

  /** cadastro por voz — preencher formulario admin por texto. Elementos: #adminFuelName, #adminRecordType, #adminRoadName. */
  function preencherFormularioAdminPorTexto(transcript, target = 'road', autoDetect = false) {
    if (target === 'fuel') {
      transcript = transcript.replace(/\bposto\s+de\s+(?:gasolina|diesel|combust[ií]veis)\b/i, 'posto');
      const name = transcript.match(/\bposto(?:\s+de\s+combust[ií]vel)?\s+(?:(?:com\s+)?(?:o\s+)?nome|chamado|chamada|denominado|denominada)\s+(.+?)(?=\s+(?:(?:e\s+)?[ée]\s+)?(?:aqui|neste local|nesse local|neste ponto|nesse ponto|nessa localiza[cç][aã]o|nesta localiza[cç][aã]o)\b|[,.;]|$)/i)?.[1]
        || transcript.match(/\bposto(?:\s+de\s+combust[ií]vel)?\s+(.+?)(?=\s+(?:(?:e\s+)?[ée]\s+)?(?:aqui|neste local|nesse local|neste ponto|nesse ponto|nessa localiza[cç][aã]o|nesta localiza[cç][aã]o)\b|[,.;]|$)/i)?.[1];
      if (name) {
        const cleanedName = name.replace(/^(?:com\s+)?(?:o\s+)?nome\s+/i, '').replace(/^(?:chamado|chamada|denominado|denominada)\s+/i, '').trim();
        document.getElementById('adminFuelName').value = cleanedName.slice(0, 120);
      }
      return name ? 'Nome do posto preenchido.' : 'Não identifiquei o nome do posto; confira ou digite no campo.';
    }
    const normalized = transcript.toLocaleLowerCase('pt-BR');
    const typeRules = [
      [/\b(balan[cç]a(?:s)?(?:\s+fixa)?|posto(?:s)?\s+de\s+pesagem|pesagem\s+de\s+caminh[oõ]es)\b/, "weigh_station"],
      [/\b(base policial|posto policial|pol[ií]cia rodovi[aá]ria|posto da prf|base da prf|prf)\b/, 'police_base'],
      [/\b(ped[aá]gio|ped[aá]gios|pra[cç]a de ped[aá]gio)\b/, 'toll'],
      [/\b(restaurante|restaurantes)\b/, 'restaurant'],
      [/\b(lanchonete|lanchonetes)\b/, 'snack_bar'],
      [/\b(cabana|cabanas)\b/, 'cabana'],
      [/\b(concession[aá]ria|concession[aá]rias)\b/, 'dealership'],
      [/\b(borracharia|borracharias)\b/, 'tire_shop'],
      [/\b(autoel[eé]tric[oa]s?|autoel[eé]tricas?)\b/, 'auto_electrician'],
      [/\b(acess[oó]rios(?:\s+(?:para\s+)?caminh[aã]o|\s+automotivos?)?)\b/, 'truck_accessories'],
      [/\b(oficina(?:s)?(?:\s+(?:mec[aâ]nica(?:s)?|para\s+(?:caminh[aã]o|carreta(?:s)?)))?|mec[aâ]nica(?:s)?\s+(?:de|para)\s+(?:caminh[aã]o|carreta(?:s)?))\b/, 'truck_workshop'],
      [/\b(base(?:s)?\s+de\s+apoio(?:\s+da\s+rodovia)?|apoio\s+rodovi[aá]rio)\b/, 'road_support_base'],
      [/\bfazenda\b/, 'farm'],
      [/\b(?:armaz[eé]m|silo)\b/, 'warehouse'],
      [/\busina\b/, 'mill'],
      [/\bportaria\b/, 'truck_gate'],
      [/\b(estacionamento(?:s)?|pátio(?:s)? para caminhão|parada(?:s)? para caminhão)\b/, 'parking'],
      [/\b(radar|radar fixo)\b/, 'radar'],
      [/\b(lombada|quebra[- ]molas?)\b/, 'speed_bump'],
      [/\b(viaduto|passarela|ponte baixa)\b/, 'viaduto'],
      [/\b(serra|serras|trecho de serra|in[ií]cio da serra|in[ií]cio de serra|fim da serra|fim de serra)\b/, 'mountain_pass'],
      [/\b(in[ií]cio|come[cç]o)?\s*(?:da?\s+)?estrada\s+de\s+terra\b|\b(terra|estrada de ch[aã]o|sem pavimento|sem pavimenta[cç][aã]o|n[aã]o pavimentad[oa]|trecho de ch[aã]o)\b/, 'dirt'],
      [/\b(restri[cç][aã]o|proibido|proibi[cç][aã]o|limite de altura|limite de peso)\b/, 'restriction']
    ];
    const matchedType = detectarPedagioPorVoz(transcript) ? [null,'toll'] : /\b(?:viaduto|passarela|ponte baixa)\b/.test(normalized) ? [null,'viaduto'] : typeRules.find(([pattern]) => pattern.test(normalized));
    if (matchedType || autoDetect) document.getElementById('adminRecordType').value = matchedType?.[1] || '';
    atualizarCamposAdmin();

    const road = transcript.match(/\b(BR\s*[- ]?\s*\d{1,4}|MT\s*[- ]?\s*\d{1,4}|SP\s*[- ]?\s*\d{1,4})\b/i)?.[0];
    if (road) document.getElementById('adminRoadName').value = road.toUpperCase().replace(/\s+/g, '');
    const km = transcript.match(/\b(?:km|quil[oô]metro)\s*(\d{1,4}(?:[,.]\d{1,2})?)\b/i)?.[1];
    if (km) document.getElementById('adminKm').value = 'KM ' + km.replace(',', '.');
    const state = transcript.match(/\b(MT|MS|SP|GO|PR|SC|RS|MG|RJ|ES|BA|TO|PA|RO|AC|AM|RR|AP|MA|PI|CE|RN|PB|PE|AL|SE|DF)\b/i)?.[1];
    if (state) document.getElementById('adminState').value = state.toUpperCase();
    const city = transcript.match(/\b(?:em|perto de|pr[oó]ximo a|na cidade de)\s+([A-ZÀ-Ú][A-Za-zÀ-ÿ' -]{2,40}?)(?=\s+(?:no|na|pela|pela|sentido|com|de|do|da|BR|MT|SP|KM)\b|[,.;]|$)/i)?.[1]?.trim();
    if (city) document.getElementById('adminCity').value = city;

    const typeLabel = {weigh_station:'Balança fixa',truck_gate:'Portaria de carga ou descarga',viaduto: 'Viaduto', restriction: 'Restrição', dirt: 'Trecho sem pavimento', mountain_pass: 'Trecho de serra', radar: 'Radar fixo', speed_bump: 'Lombada', toll: 'Pedágio', police_base: 'Base policial', restaurant: 'Restaurante', snack_bar: 'Lanchonete', cabana: 'Cabana', dealership: 'Concessionária', tire_shop: 'Borracharia', truck_workshop: 'Oficina mecânica para carreta', auto_electrician: 'Autoelétrico', truck_accessories: 'Acessórios', road_support_base: 'Base de apoio da rodovia', parking: 'Estacionamento'}[document.getElementById('adminRecordType').value];
    const cleanedName = transcript.replace(/^(?:adicionar|cadastrar|registrar|tem|existe)\s+/i, '').trim();
    document.getElementById('adminName').value = (typeLabel ? typeLabel + ' — ' + cleanedName : cleanedName).slice(0, 120);
    document.getElementById('adminDescription').value = transcript.slice(0, 500);

    const num = '(\\d{1,2}(?:[,.]\\d{1,2})?)';
    const height = document.getElementById('adminRecordType').value === 'viaduto' ? extrairAlturaViadutoPorVoz(transcript) : null;
    const width = transcript.match(new RegExp('largura(?: livre)?(?: de)?\\s*' + num, 'i'))?.[1];
    if (height != null) document.getElementById('adminHeight').value = height.toFixed(2);
    if (width) document.getElementById('adminWidth').value = width.replace(',', '.');
    const radarSpeedWords = {dez:10, vinte:20, trinta:30, quarenta:40, cinquenta:50, sessenta:60, setenta:70, oitenta:80, noventa:90, cem:100};
    const radarSpeedPhrase = transcript.match(/\bradar(?:\s+fixo)?\s+(?:de\s+)?(\d{1,3}|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem)\b/i)?.[1];
    const spokenSpeed = transcript.match(/(?:limite(?:\s+de\s+velocidade)?|velocidade)(?:\s+de caminh[aã]o)?(?:\s+de)?\s*(\d{1,3})\s*(?:km\/h|quil[oô]metros? por hora)?/i)?.[1];
    const type = document.getElementById('adminRecordType').value;
    if (type === 'toll') {
      const preco = transcript.match(/(?:r\$\s*)?(\d{1,5}(?:[,.]\d{1,2})?)\s*(?:reais?|real)?\s*(?:por|a cada|cada)\s+eixo\b/i)?.[1];
      if (preco != null && calcularTarifasPorEixo(preco)) {
        document.getElementById('adminTollPerAxle').value = preco.replace(',', '.');
        atualizarTarifasPorEixo();
      }
    }
    const speed = type === 'radar'
      ? (radarSpeedPhrase ? (Number(radarSpeedPhrase) || radarSpeedWords[radarSpeedPhrase.toLocaleLowerCase('pt-BR')]) : spokenSpeed)
      : type === 'speed_bump' ? spokenSpeed : null;
    if (speed) document.getElementById(type === 'radar' ? 'adminRadarSpeedLimit' : 'adminSpeedBumpSpeed').value = speed;
    const maxHeight = transcript.match(/altura m[aá]xima(?: de)?\s*(\d{1,2}(?:[,.]\d{1,2})?)/i)?.[1];
    const maxWidth = transcript.match(/largura m[aá]xima(?: de)?\s*(\d{1,2}(?:[,.]\d{1,2})?)/i)?.[1];
    const maxLength = transcript.match(/comprimento m[aá]ximo(?: de)?\s*(\d{1,2}(?:[,.]\d{1,2})?)/i)?.[1];
    if (maxHeight) document.getElementById('adminMaxHeight').value = maxHeight.replace(',', '.');
    if (maxWidth) document.getElementById('adminMaxWidth').value = maxWidth.replace(',', '.');
    if (maxLength) document.getElementById('adminMaxLength').value = maxLength.replace(',', '.');
    const surface = /\b(asfalto|pavimentad[oa])\b/i.test(transcript) ? 'paved' : /\b(terra|ch[aã]o|sem pavimento|sem pavimenta[cç][aã]o|n[aã]o pavimentad[oa])\b/i.test(transcript) ? 'unpaved' : '';
    if (surface) document.getElementById('adminSurface').value = surface;
    const inicioTrecho = /\b(?:in[ií]cio|come[cç]o|come[cç]ando)\b/i.test(transcript);
    let restrictedAxles = null;
    if (type === 'restriction') {
      const axleWords = {dois:2, duas:2, tres:3, três:3, quatro:4, cinco:5, seis:6, sete:7, oito:8, nove:9, dez:10};
      const axleMatch = normalized.match(/\b(\d{1,2}|dois|duas|tres|três|quatro|cinco|seis|sete|oito|nove|dez)\s+eixos?\b/i);
      if (axleMatch) {
        restrictedAxles = Number(axleMatch[1]) || axleWords[axleMatch[1].toLocaleLowerCase('pt-BR')] || null;
        if (restrictedAxles != null) document.getElementById('adminRestrictedAxles').value = String(restrictedAxles);
      }
      if (/\bcarretas?|cavalo mec[aâ]nico|combina[cç][aã]o articulada\b/i.test(normalized)) {
        document.getElementById('adminRestrictedVehicle').value = 'articulated';
      } else if (/\bcaminh[aã]o(?:s)? r[ií]gido(?:s)?\b/i.test(normalized)) {
        document.getElementById('adminRestrictedVehicle').value = 'rigid';
      }
    }
    if (inicioTrecho && type === 'dirt') {
      document.getElementById('adminName').value = 'Início do trecho sem pavimento';
    } else if (inicioTrecho && type === 'restriction') {
      document.getElementById('adminName').value = restrictedAxles
        ? 'Início da restrição para carreta — ' + restrictedAxles + ' eixos'
        : 'Início da restrição para carreta';
    }
    if (!type) return 'Não identifiquei o tipo de ponto. Selecione o tipo antes de salvar.';
    if (type === 'toll') return 'Pedágio identificado. Confira as tarifas antes de salvar.';
    return type === 'viaduto' ? (height != null ? 'Altura reconhecida: '+height.toFixed(2).replace('.', ',')+' m. Confira a medida na sinalização.' : 'Não identifiquei a altura. Informe a medida antes de salvar.') : 'Campos sugeridos a partir da fala. Confira tipo, medidas e descrição.';
  }

  /** cadastro por voz — atualizar campos admin. Operações: atualiza o conteúdo da tela. Elementos: #adminRecordType, #adminViaductFields, #adminTollFields. */
  function atualizarCamposAdmin() {
    const type = document.getElementById('adminRecordType').value;
    const portaria = type === 'truck_gate' || !!tiposEstabelecimento[type];
    document.getElementById('adminRoadForm').classList.toggle('gate-form',portaria);
    document.getElementById('adminRoadSectionTitle').textContent = portaria ? (tiposEstabelecimento[type] || 'Portaria de carga ou descarga') : 'Cadastro de rodovia';
    document.querySelector('#adminPointLocation > label').textContent = portaria ? 'Onde fica a entrada de caminhões?' : 'Localização no mapa';
    document.getElementById('adminViaductFields').hidden = type !== 'viaduto';
    document.getElementById('adminTollFields').hidden = type !== 'toll';
    if (type === 'toll') atualizarTarifasPorEixo(false);
    document.getElementById('adminRestrictionFields').hidden = type !== 'restriction';
    document.getElementById('adminRadarFields').hidden = type !== 'radar';
    document.getElementById('adminWeighFields').hidden = type !== 'weigh_station';
    document.getElementById('adminSpeedBumpFields').hidden = type !== 'speed_bump';
    const isSegmentType = ['dirt', 'mountain_pass'].includes(type);
    document.getElementById('adminEndPointGroup').hidden = !isSegmentType && type !== 'restriction';
    const endPointLabel = document.getElementById('adminEndPointLabel');
    if (endPointLabel) endPointLabel.textContent = type === 'restriction' ? 'Fim da restrição (opcional)' : type === 'mountain_pass' ? 'Fim da serra' : 'Fim do trecho sem pavimento';
    const nameInput = document.getElementById('adminName');
    const namePlaceholders = {farm:'Nome da fazenda',warehouse:'Nome do armazém ou silo',mill:'Nome da usina',truck_gate:'Empresa e entrada de caminhões',weigh_station:"Ex.: Balança fixa na BR-163",viaduto:'Ex.: Viaduto sobre a BR-163', restriction:'Ex.: Restrição de tráfego para carretas', dirt:'Ex.: Início de trecho sem pavimento', mountain_pass:'Ex.: Início da serra na rodovia', radar:'Ex.: Radar fixo na BR-163', speed_bump:'Ex.: Lombada na rodovia', toll:'Ex.: Praça de pedágio', police_base:'Ex.: Base da Polícia Rodoviária Federal', restaurant:'Ex.: Restaurante para caminhoneiros', snack_bar:'Ex.: Lanchonete na rodovia', cabana:'Ex.: Cabana ou hospedagem', dealership:'Ex.: Concessionária de caminhões', tire_shop:'Ex.: Borracharia para carretas', truck_workshop:'Ex.: Oficina mecânica para carreta', auto_electrician:'Ex.: Autoelétrico para caminhões', truck_accessories:'Ex.: Loja de acessórios para caminhões', road_support_base:'Ex.: Base de apoio na rodovia', parking:'Ex.: Estacionamento para caminhões'};
    if (nameInput) nameInput.placeholder = namePlaceholders[type] || 'Nome ou descrição do ponto';
    document.getElementById('adminRadarSpeedLimit').required = type === 'radar';
    document.getElementById('adminRadarPrf').hidden = true;
    document.getElementById('adminSpeedBumpSpeed').required = false;
    document.getElementById('adminMaxHeight').required = false;
    document.getElementById('adminMaxWidth').required = false;
    document.getElementById('adminMaxLength').required = false;
    document.getElementById('adminHeight').required = type === 'viaduto';
    document.getElementById('adminWidth').required = false;
    document.getElementById('adminEndLat').required = isSegmentType;
    document.getElementById('adminEndLng').required = isSegmentType;
    atualizarAcoesRascunhoTrecho();
  }

  const CAMPOS_RASCUNHO_TRECHO = [
    'adminName','adminRoadName','adminKm','adminCity','adminState','adminLat','adminLng',
    'adminEndLat','adminEndLng','adminEndCity','adminEndState','adminDescription','adminSource','adminSurface'
  ];
  const CAMPOS_RASCUNHO_RESTRICAO = [
    ...CAMPOS_RASCUNHO_TRECHO,'adminRestrictedVehicle','adminRestrictedAxles','adminRestrictedWeight',
    'adminRestrictionEndKm','adminMaxHeight','adminMaxWidth','adminMaxLength',
    'adminBlockedStart','adminBlockedEnd','adminValidFrom','adminValidUntil'
  ];
  let rascunhoTrechoCarregado = null;

  /* RASCUNHOS E ENVIO */
/** rascunhos e envio — chave rascunho trecho. */
function chaveRascunhoTrecho(type = 'dirt') {
    if (!currentUser?.uid) return null;
    return type === 'restriction' ? 'gpsRestrictionDraft:' + currentUser.uid : 'gpsUnpavedDraft:' + currentUser.uid;
  }

  /** rascunhos e envio — obter rascunho trecho. Operações: lê dados locais. */
  function obterRascunhoTrecho(type = 'dirt') {
    const key = chaveRascunhoTrecho(type);
    if (!key) return null;
    try {
      const draft = JSON.parse(localStorage.getItem(key) || 'null');
      return draft?.version === 1 && draft.fields ? draft : null;
    } catch {
      return null;
    }
  }

  /** rascunhos e envio — atualizar acoes rascunho trecho. Operações: atualiza o conteúdo da tela. Elementos: #saveUnpavedDraftButton, #unpavedDraftCard, #unpavedDraftSummary. */
  function atualizarAcoesRascunhoTrecho() {
    const saveButton = document.getElementById('saveUnpavedDraftButton');
    const dirtCard = document.getElementById('unpavedDraftCard');
    const dirtSummary = document.getElementById('unpavedDraftSummary');
    const dirtResume = document.getElementById('resumeUnpavedDraftButton');
    const restrictionCard = document.getElementById('restrictionDraftCard');
    const restrictionSummary = document.getElementById('restrictionDraftSummary');
    const restrictionResume = document.getElementById('resumeRestrictionDraftButton');
    if (!saveButton || !dirtCard || !dirtSummary || !dirtResume || !restrictionCard || !restrictionSummary || !restrictionResume) return;

    const type = document.getElementById('adminRecordType')?.value;
    saveButton.hidden = !(['dirt','restriction'].includes(type) && !adminRecordEdit);
    saveButton.textContent = rascunhoTrechoCarregado === type
      ? 'Salvar progresso no rascunho e liberar o formulário'
      : type === 'restriction'
        ? 'Guardar início da restrição e liberar o formulário'
        : 'Guardar início do trecho e liberar o formulário';

    const dirtDraft = obterRascunhoTrecho('dirt');
    dirtCard.hidden = !dirtDraft;
    if (dirtDraft) {
      const savedAt = new Date(Number(dirtDraft.savedAt) || Date.now()).toLocaleString('pt-BR');
      dirtSummary.textContent = rascunhoTrechoCarregado === 'dirt'
        ? 'Rascunho aberto (' + savedAt + '). Informe o ponto final e salve o trecho quando chegar ao fim.'
        : 'Início salvo em rascunho (' + savedAt + '). Você pode continuar outros cadastros e retomar depois para informar o ponto final.';
      dirtResume.hidden = rascunhoTrechoCarregado === 'dirt';
    } else dirtResume.hidden = true;

    const restrictionDraft = obterRascunhoTrecho('restriction');
    restrictionCard.hidden = !restrictionDraft;
    if (restrictionDraft) {
      const savedAt = new Date(Number(restrictionDraft.savedAt) || Date.now()).toLocaleString('pt-BR');
      restrictionSummary.textContent = rascunhoTrechoCarregado === 'restriction'
        ? 'Rascunho aberto (' + savedAt + '). Confira os critérios e informe o fim da restrição, se houver, antes de salvar.'
        : 'Início e critérios salvos em rascunho (' + savedAt + '). Você pode continuar outros cadastros e retomar depois.';
      restrictionResume.hidden = rascunhoTrechoCarregado === 'restriction';
    } else restrictionResume.hidden = true;
  }

  /** rascunhos e envio — salvar rascunho trecho. Operações: pode exibir avisos, grava dados locais. Elementos: #adminRecordType, #adminFormStatus, #adminLat. */
  async function salvarRascunhoTrecho() {
    if (!['master','admin'].includes(currentAdminRole) || !currentUser) {
      aviso('Acesso administrativo necessário para salvar o rascunho.', 'error');
      return;
    }
    const type = document.getElementById('adminRecordType').value;
    if (!['dirt','restriction'].includes(type) || adminRecordEdit) {
      aviso('Selecione um novo trecho sem pavimento ou uma nova restrição para salvar o rascunho.', 'error');
      return;
    }
    const status = document.getElementById('adminFormStatus');
    const latText = document.getElementById('adminLat').value.trim();
    const lngText = document.getElementById('adminLng').value.trim();
    const lat = latText === '' ? NaN : Number(latText);
    const lng = lngText === '' ? NaN : Number(lngText);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setAdminFormStatus(status, 'Marque o ponto inicial antes de guardar o rascunho.', 'error');
      return;
    }
    const existingDraft = obterRascunhoTrecho(type);
    if (existingDraft && rascunhoTrechoCarregado !== type
        && !window.confirm('Já existe um rascunho deste tipo neste aparelho. Substituir esse rascunho pelo atual?')) return;
    const saveButton = document.getElementById('saveUnpavedDraftButton');
    saveButton.disabled = true;
    setAdminFormStatus(status, 'Guardando o início e os dados deste rascunho no aparelho…');
    try {
      if (!document.getElementById('adminCity').value || !document.getElementById('adminState').value) {
        await preencherCidadeUfPorCoordenadas(lat, lng, 'road');
      }
      const endLatText = document.getElementById('adminEndLat').value.trim();
      const endLngText = document.getElementById('adminEndLng').value.trim();
      const endLat = endLatText === '' ? NaN : Number(endLatText);
      const endLng = endLngText === '' ? NaN : Number(endLngText);
      if (Number.isFinite(endLat) && Number.isFinite(endLng)
          && (!document.getElementById('adminEndCity').value || !document.getElementById('adminEndState').value)) {
        await preencherCidadeUfPorCoordenadas(endLat, endLng, 'end');
      }
      const fields = {};
      const fieldIds = type === 'restriction' ? CAMPOS_RASCUNHO_RESTRICAO : CAMPOS_RASCUNHO_TRECHO;
      for (const id of fieldIds) fields[id] = document.getElementById(id)?.value || '';
      localStorage.setItem(chaveRascunhoTrecho(type), JSON.stringify({version:1, kind:type, owner:currentUser.uid, savedAt:Date.now(), fields}));
      document.getElementById('adminRoadForm').reset();
      encerrarEdicaoRegistroAdmin();
      rascunhoTrechoCarregado = null;
      atualizarCamposAdmin();
      setAdminFormStatus(status, type === 'restriction'
        ? 'Início e critérios da restrição guardados em rascunho. O formulário está livre para outro cadastro.'
        : 'Início do trecho guardado em rascunho. O formulário está livre para outro cadastro.');
      aviso(type === 'restriction'
        ? 'Restrição guardada separadamente. Você pode fazer outro cadastro e retomá-la depois.'
        : 'Trecho sem pavimento guardado separadamente. Você pode fazer outro cadastro e retomá-lo depois.', 'ok', 8000);
    } catch (error) {
      setAdminFormStatus(status, 'Não consegui guardar o rascunho neste aparelho. Verifique o espaço disponível.', 'error');
      console.warn('Falha ao salvar rascunho da rodovia:', error);
    } finally {
      saveButton.disabled = false;
      atualizarAcoesRascunhoTrecho();
    }
  }

  /** rascunhos e envio — retomar rascunho rodovia. Operações: pode exibir avisos. Elementos: #adminRoadForm, #adminRecordType, #adminFormStatus. */
  function retomarRascunhoRodovia(type) {
    const draft = obterRascunhoTrecho(type);
    if (!draft) {
      atualizarAcoesRascunhoTrecho();
      aviso('Não há rascunho deste tipo salvo neste aparelho.', 'warn');
      return;
    }
    const form = document.getElementById('adminRoadForm');
    const hasCurrentData = Array.from(form.querySelectorAll('input, textarea'))
      .some(field => String(field.value || '').trim());
    if (hasCurrentData && !window.confirm('Retomar o rascunho vai substituir os dados que estão no formulário. Continuar?')) return;
    form.reset();
    encerrarEdicaoRegistroAdmin();
    document.getElementById('adminRecordType').value = type;
    const fieldIds = type === 'restriction' ? CAMPOS_RASCUNHO_RESTRICAO : CAMPOS_RASCUNHO_TRECHO;
    for (const id of fieldIds) {
      const field = document.getElementById(id);
      if (field) field.value = String(draft.fields[id] || '');
    }
    rascunhoTrechoCarregado = type;
    atualizarCamposAdmin();
    setAdminFormStatus(document.getElementById('adminFormStatus'), type === 'restriction'
      ? 'Rascunho da restrição retomado. Confira os critérios e informe o fim, se necessário; nada foi enviado ao banco.'
      : 'Rascunho do trecho retomado. Marque o ponto final quando chegar ao fim; nada foi enviado ao banco ainda.');
    form.scrollIntoView({behavior:'smooth', block:'start'});
    atualizarAcoesRascunhoTrecho();
  }

  /** rascunhos e envio — retomar rascunho trecho. */
  function retomarRascunhoTrecho() { retomarRascunhoRodovia('dirt'); }
  /** rascunhos e envio — retomar rascunho restricao. */
  function retomarRascunhoRestricao() { retomarRascunhoRodovia('restriction'); }

  /** rascunhos e envio — excluir rascunho rodovia. Operações: pode exibir avisos. */
  function excluirRascunhoRodovia(type) {
    const key = chaveRascunhoTrecho(type);
    if (!key || !obterRascunhoTrecho(type)) return;
    if (!window.confirm('Excluir o rascunho salvo deste aparelho?')) return;
    localStorage.removeItem(key);
    if (rascunhoTrechoCarregado === type) rascunhoTrechoCarregado = null;
    atualizarAcoesRascunhoTrecho();
    aviso('Rascunho excluído deste aparelho.', 'ok');
  }

  /** rascunhos e envio — excluir rascunho trecho. */
  function excluirRascunhoTrecho() { excluirRascunhoRodovia('dirt'); }
  /** rascunhos e envio — excluir rascunho restricao. */
  function excluirRascunhoRestricao() { excluirRascunhoRodovia('restriction'); }

  /** rascunhos e envio — set admin form status. Operações: atualiza o conteúdo da tela. */
  function setAdminFormStatus(element, message, type = 'info') {
    if (!element) return;
    element.textContent = message;
    element.classList.remove('admin-form-status--success', 'admin-form-status--error');
    if (type === 'success') element.classList.add('admin-form-status', 'admin-form-status--success');
    else if (type === 'error') element.classList.add('admin-form-status', 'admin-form-status--error');
    else element.classList.remove('admin-form-status');
  }

  const adminRoadForm = document.getElementById('adminRoadForm');
  const adminRoadStatus = document.getElementById('adminFormStatus');
  /** rascunhos e envio — limpar sucesso ao iniciar novo registro. */
  function limparSucessoAoIniciarNovoRegistro() {
    if (adminRoadStatus?.classList.contains('admin-form-status--success')) {
      setAdminFormStatus(adminRoadStatus, '');
    }
  }
  adminRoadForm?.addEventListener('input', limparSucessoAoIniciarNovoRegistro);
  adminRoadForm?.addEventListener('change', limparSucessoAoIniciarNovoRegistro);

  document.getElementById('adminFuelStationForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = document.getElementById('adminFuelStatus');
    const submitButton = form.querySelector('button[type="submit"]');
    if (!['master', 'admin'].includes(currentAdminRole) || !currentUser) {
      setAdminFormStatus(status, 'Acesso administrativo necessário.', 'error');
      return;
    }
    const latText = document.getElementById('adminFuelLat').value.trim();
    const lngText = document.getElementById('adminFuelLng').value.trim();
    const lat = latText === '' ? NaN : Number(latText);
    const lng = lngText === '' ? NaN : Number(lngText);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setAdminFormStatus(status, 'Toque em “Usar minha localização atual” ou marque o posto no mapa antes de salvar.', 'error');
      return;
    }
    if (!document.getElementById('adminFuelCity').value || !document.getElementById('adminFuelState').value) {
      setAdminFormStatus(status, 'Identificando cidade e UF do posto…');
      await preencherCidadeUfPorCoordenadas(lat, lng, 'fuel');
    }
    const name = document.getElementById('adminFuelName').value.trim().slice(0, 120);
    const city = document.getElementById('adminFuelCity').value.trim();
    const stateCode = document.getElementById('adminFuelState').value.trim().toUpperCase();
    submitButton.disabled = true;
    setAdminFormStatus(status, 'Conferindo o cadastro interno e os postos mapeados neste local…');
    try {
      const [savedSnapshot, osmResult] = await Promise.all([
        consultaPostosFaixaLatitude(lat-.001,lat+.001).limit(201).get({source:'server'}),
        buscarPostoOSMProximo(lat, lng).then(value => ({value})).catch(error => ({error}))
      ]);
      if (savedSnapshot.docs.length >= 201) throw new Error('Consulta de duplicidades muito ampla; tente novamente sem cadastrar outro ponto.');
      const postoOSM = osmResult.value || null;
      const osmMatches = postoOSM ? await db.collection('fuel_stations').where('osm_id','==',String(postoOSM.item.id)).limit(101).get({source:'server'}) : null;
      if (osmMatches && osmMatches.docs.length >= 101) throw new Error('Muitos registros com o mesmo identificador OSM. Revise o cadastro.');
      const candidatos = new Map([...savedSnapshot.docs,...(osmMatches?.docs || [])].map(doc => [doc.id,{id:doc.id,...doc.data()}]));
      const postosSalvos = [...candidatos.values()].filter(row => row.verification_status === 'verified' && Number.isFinite(row.location?.latitude) && Number.isFinite(row.location?.longitude));
      const erroOSM = Boolean(osmResult.error);
      const idOSM = postoOSM ? String(postoOSM.item.type) + '_' + String(postoOSM.item.id) : '';
      const cadastroOSM = postoOSM
        ? postosSalvos.find(row => row.osm_type === String(postoOSM.item.type) && row.osm_id === String(postoOSM.item.id))
        : null;
      const cadastroProximo = cadastroOSM || postosSalvos
        .map(row => ({
          row,
          distance: distanciaMetrosPostos(lat, lng, row.location.latitude, row.location.longitude)
        }))
        .filter(candidate => candidate.distance <= 80)
        .sort((a, b) => a.distance - b.distance)[0]?.row || null;

      if (cadastroProximo) {
        const distancia = distanciaMetrosPostos(lat, lng, cadastroProximo.location.latitude, cadastroProximo.location.longitude);
        const nomeExistente = cadastroProximo.name || 'Posto cadastrado';
        const infoOSM = postoOSM
          ? ' Encontrei também os dados do OpenStreetMap' + (postoOSM.distance <= 120 ? ' a ' + Math.round(postoOSM.distance) + ' m.' : '.') + ' Se confirmar, vou anexá-los ao mesmo cadastro.'
          : '';
        const reutilizar = window.confirm(
          'Já existe “' + nomeExistente + '” na base própria, a aproximadamente ' + Math.round(distancia) + ' m deste ponto.' +
          infoOSM + '\n\nOK: atualizar e aproveitar esse cadastro, sem criar outro.\nCancelar: informar que é outro posto.'
        );
        if (reutilizar) {
          setAdminFormStatus(status, 'Atualizando o cadastro existente…');
          const info = postoOSM ? metadadosPostoOSM(postoOSM.item) : null;
          const nomeAtualizado = name || info?.name || cadastroProximo.name;
          await persistirPostoCombustivel(
            db.collection('fuel_stations').doc(cadastroProximo.id),
            cadastroProximo.location.latitude,
            cadastroProximo.location.longitude,
            nomeAtualizado,
            info?.data || null,
            city,
            stateCode
          );
          setAdminFormStatus(status, 'Cadastro existente atualizado. Nenhum posto duplicado foi criado.', 'success');
          form.reset();
          await carregarPostosCombustivel();
          return;
        }
        const confirmarSeparado = window.confirm(
          'Confirma que este é realmente outro posto, diferente de “' + nomeExistente + '”, e deseja cadastrar um novo ponto?'
        );
        if (!confirmarSeparado) {
          setAdminFormStatus(status, 'Cadastro cancelado; nenhum posto foi alterado.');
          return;
        }
      }

      if (postoOSM && !cadastroProximo) {
        const info = metadadosPostoOSM(postoOSM.item);
        const nomeEncontrado = name || info.name || 'Posto mapeado';
        const importar = window.confirm(
          'Encontrei “' + nomeEncontrado + '” no OpenStreetMap, a aproximadamente ' +
          Math.round(postoOSM.distance) + ' m.\n\nOK: importar as informações e guardar este posto no banco do GPS.\nCancelar: informar que é outro posto.'
        );
        if (importar) {
          setAdminFormStatus(status, 'Salvando as informações encontradas no banco do GPS…');
          const id = 'osm_' + idOSM;
          const ref = db.collection('fuel_stations').doc(id);
          await persistirPostoCombustivel(ref, postoOSM.lat, postoOSM.lng, nomeEncontrado, info.data, city, stateCode);
          setAdminFormStatus(status, 'Posto encontrado e salvo no banco do GPS. Não foi criado um ponto duplicado.', 'success');
          form.reset();
          await carregarPostosCombustivel();
          return;
        }
        const confirmarSeparado = window.confirm(
          'Confirma que o posto mapeado é outro estabelecimento e deseja salvar o ponto informado manualmente?'
        );
        if (!confirmarSeparado) {
          status.textContent = 'Cadastro cancelado; nenhum posto foi alterado.';
          return;
        }
      } else if (!postoOSM && erroOSM && !cadastroProximo) {
        const continuar = window.confirm(
          'Não consegui consultar o OpenStreetMap agora. A busca no banco próprio não encontrou um posto próximo. Deseja continuar com o cadastro manual?'
        );
        if (!continuar) {
          setAdminFormStatus(status, 'Cadastro cancelado; a verificação externa não foi concluída.');
          return;
        }
      } else if (!postoOSM && !cadastroProximo) {
        const continuar = window.confirm(
          'Não encontrei um posto cadastrado ou mapeado até 120 m deste ponto. Deseja confirmar o cadastro de um novo posto?'
        );
        if (!continuar) {
          setAdminFormStatus(status, 'Cadastro cancelado.');
          return;
        }
      }

      setAdminFormStatus(status, 'Salvando novo posto…');
      const ref = db.collection('fuel_stations').doc();
      await persistirPostoCombustivel(ref, lat, lng, name || '', null, city, stateCode);
      setAdminFormStatus(status, name
        ? 'Posto “' + name + '” cadastrado no banco do GPS.'
        : 'Local do posto cadastrado no banco do GPS.', 'success');
      form.reset();
      await carregarPostosCombustivel();
    } catch (error) {
      const codigoErro = String(error.code || 'erro-desconhecido').replace(/^firestore\//, '');
      const mensagemErro = codigoErro === 'permission-denied'
        ? 'O Firestore recusou o cadastro (' + codigoErro + '). Publique as regras atuais do arquivo firestore.rules no Firebase e tente novamente.'
        : 'Não foi possível salvar o posto (' + codigoErro + '). Confira a conexão e tente novamente.';
      setAdminFormStatus(status, mensagemErro, 'error');
      console.warn('Falha na verificação ou cadastro do posto:', error.code || error.message);
    } finally {
      submitButton.disabled = false;
    }
  });

  document.getElementById('adminRecordType').addEventListener('change', atualizarCamposAdmin);
  document.getElementById('adminTollPerAxle').addEventListener('input', () => atualizarTarifasPorEixo());
  document.getElementById('adminRoadForm').addEventListener('reset', () => queueMicrotask(() => atualizarTarifasPorEixo(false)));
  atualizarCamposAdmin();
  document.getElementById('adminRoadForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!['master', 'admin'].includes(currentAdminRole) || !currentUser) { aviso('Acesso administrativo necessário.', 'error'); return; }
    const escolhido = document.getElementById('adminRecordType').value;
    const categoria = tiposEstabelecimento[escolhido];
    const type = categoria ? 'truck_gate' : escolhido;
    if (adminRecordEdit?.masterMapEditUid && (!masterPodeEditarMapa() || currentUser.uid !== adminRecordEdit.masterMapEditUid)) return aviso('Apenas masters podem salvar esta edição.', 'error');
    const submittedAsNewRecord = !adminRecordEdit;
    const latText = document.getElementById('adminLat').value.trim();
    const lngText = document.getElementById('adminLng').value.trim();
    const lat = latText === '' ? NaN : Number(latText);
    const lng = lngText === '' ? NaN : Number(lngText);
    const status = document.getElementById('adminFormStatus');
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) { setAdminFormStatus(status, 'Use sua localização atual ou marque o ponto no mapa antes de salvar.', 'error'); return; }
    const name = document.getElementById('adminName').value.trim();
    const original = adminRecordEdit?.original || null;
    const common = {
      name,
      road_name: document.getElementById('adminRoadName').value.trim(),
      km: document.getElementById('adminKm').value.trim(),
      city: document.getElementById('adminCity').value.trim(),
      state_code: document.getElementById('adminState').value.trim().toUpperCase(),
      description: document.getElementById('adminDescription').value.trim(),
      source_url: document.getElementById('adminSource').value.trim(),
      verification_status: 'verified',
      created_by: original?.created_by || currentUser.uid,
      created_at: original?.created_at || firebase.firestore.FieldValue.serverTimestamp(),
      updated_at: firebase.firestore.FieldValue.serverTimestamp()
    };
    /** rascunhos e envio — optional number. */
    const optionalNumber = id => document.getElementById(id).value === '' ? null : Number(document.getElementById(id).value);
    let collection;
    if (categoria) {
      common.facility_type = escolhido;
      common.description = [categoria,common.description].filter(Boolean).join(' • ');
      if (common.description.length>500) return setAdminFormStatus(status,'Encurte a descrição do estabelecimento.','error');
    }
    let record = {...common};
    if (type === 'truck_gate' && (!name || !common.city || !Object.values(ADMIN_UFS).includes(common.state_code) ||
        lat < -34 || lat > 6 || lng < -74 || lng > -28)) {
      setAdminFormStatus(status, 'Informe a empresa, o município, a UF e marque a entrada no Brasil.', 'error');
      return;
    }
    if (type === 'viaduto') {
      const height = optionalNumber('adminHeight');
      const width = optionalNumber('adminWidth');
      if (!Number.isFinite(height) || height <= 0) { setAdminFormStatus(status, 'Informe a altura livre do viaduto.', 'error'); return; }
      if (width != null && (!Number.isFinite(width) || width <= 0)) { setAdminFormStatus(status, 'Informe uma largura válida ou deixe o campo em branco.', 'error'); return; }
      collection = 'road_clearances';
      record = {...record, location: new firebase.firestore.GeoPoint(lat, lng), clearance_height_m: height, clearance_width_m: width};
    } else if (type === 'restriction') {
      collection = 'road_restrictions';
      record = {...record, location: new firebase.firestore.GeoPoint(lat, lng)};
      const vehicle = document.getElementById('adminRestrictedVehicle').value;
      const axles = optionalNumber('adminRestrictedAxles');
      const weight = optionalNumber('adminRestrictedWeight');
      if (vehicle && !['all','articulated','rigid'].includes(vehicle)) { setAdminFormStatus(status, 'Selecione um veículo válido.', 'error'); return; }
      if (axles != null && (!Number.isInteger(axles) || axles < 2 || axles > 20)) { setAdminFormStatus(status, 'Informe de 2 a 20 eixos.', 'error'); return; }
      if (weight != null && (!Number.isFinite(weight) || weight <= 0)) { setAdminFormStatus(status, 'Informe um PBTC positivo em toneladas.', 'error'); return; }
      if (vehicle) record.restricted_vehicle_type = vehicle;
      if (axles != null) record.restricted_axles = axles;
      if (weight != null) record.restricted_pbtc_above_t = weight;
      const finalKm = document.getElementById('adminRestrictionEndKm').value.trim();
      if (finalKm) record.end_km = finalKm;
      const endLat = document.getElementById('adminEndLat').value.trim();
      const endLng = document.getElementById('adminEndLng').value.trim();
      if (endLat || endLng) {
        if (!endLat || !endLng || !Number.isFinite(Number(endLat)) || !Number.isFinite(Number(endLng)) || Math.abs(Number(endLat)) > 90 || Math.abs(Number(endLng)) > 180) { setAdminFormStatus(status, 'Marque um ponto final válido ou deixe as duas coordenadas vazias.', 'error'); return; }
        record.end_location = new firebase.firestore.GeoPoint(Number(endLat), Number(endLng));
        record.end_city = document.getElementById('adminEndCity').value.trim();
        record.end_state_code = document.getElementById('adminEndState').value.trim().toUpperCase();
        for (const key of ['geometry','path']) {
          if (Array.isArray(original?.[key]) && original[key].length > 1) {
            const middle = original[key].slice(1,-1).map(pontoParaCampoAdmin).filter(Boolean);
            record[key] = [record.location,...middle.map(p=>new firebase.firestore.GeoPoint(p.lat,p.lng)),record.end_location];
          }
        }
      }
      for (const [field, id] of [['max_height_m','adminMaxHeight'], ['max_width_m','adminMaxWidth'], ['max_length_m','adminMaxLength']]) {
        const value = optionalNumber(id); if (value != null) record[field] = value;
      }
      const surface = document.getElementById('adminSurface').value;
      if (surface) record.surface = surface;
      const start = document.getElementById('adminBlockedStart').value;
      const end = document.getElementById('adminBlockedEnd').value;
      if (!!start !== !!end) { setAdminFormStatus(status, 'Preencha os dois horários ou deixe ambos vazios.', 'error'); return; }
      if (start) { record.blocked_hours_start = start; record.blocked_hours_end = end; }
      const validFrom = document.getElementById('adminValidFrom').value;
      const validUntil = document.getElementById('adminValidUntil').value;
      if (validFrom && validUntil && new Date(validFrom) > new Date(validUntil)) { setAdminFormStatus(status, 'O fim da vigência deve ser posterior ao início.', 'error'); return; }
      for (const [field, id] of [['valid_from','adminValidFrom'], ['valid_until','adminValidUntil']]) {
        const value = document.getElementById(id).value;
        if (value) record[field] = firebase.firestore.Timestamp.fromDate(new Date(value));
      }
    } else if (type === 'weigh_station') {
      const allDay = document.getElementById('adminWeigh24h').checked;
      const start = document.getElementById('adminWeighStart').value, end = document.getElementById('adminWeighEnd').value;
      const days = Array.from(document.querySelectorAll('#adminWeighDays input:checked'), el=>Number(el.value));
      if (!allDay && (!!start !== !!end || ((start || end) && !days.length))) { setAdminFormStatus(status, 'Informe os dois horários e os dias, ou deixe o horário desconhecido.', 'error'); return; }
      collection = 'road_restrictions';
      record = {...record, record_type:type, location:new firebase.firestore.GeoPoint(lat,lng),
        weigh_direction:document.getElementById('adminWeighDirection').value.trim(),
        weigh_operator:document.getElementById('adminWeighOperator').value.trim(),
        weigh_24h:allDay, weigh_start:allDay?'':start, weigh_end:allDay?'':end, weigh_days:days};
    } else if (type === 'police_base') {
      collection = 'road_restrictions';
      record = {...record, record_type:'police_base', location:new firebase.firestore.GeoPoint(lat, lng)};
    } else if (['restaurant', 'snack_bar', 'cabana', 'dealership', 'tire_shop', 'truck_workshop', 'auto_electrician', 'truck_accessories', 'road_support_base', 'parking','truck_gate'].includes(type)) {
      collection = 'road_restrictions';
      record = {...record, record_type: type, location: new firebase.firestore.GeoPoint(lat, lng)};
    } else if (type === 'toll') {
      const base = optionalNumber('adminTollPerAxle');
      if (base != null && !calcularTarifasPorEixo(base)) { setAdminFormStatus(status, 'Informe um valor por eixo válido, ou deixe o campo vazio.', 'error'); return; }
      if (base != null) atualizarTarifasPorEixo();
      const prices = {...(original?.toll_price_by_axle || {})};
      for (let axle = 2; axle <= 9; axle++) {
        const value = optionalNumber('adminTollAxle' + axle);
        if (value != null && (!Number.isFinite(value) || value < 0)) { setAdminFormStatus(status, 'Informe tarifas válidas, zero ou maior.', 'error'); return; }
        if (value != null) prices[String(axle)] = value;
      }
      collection = 'road_restrictions';
      record = {
        ...record,
        record_type: 'toll',
        location: new firebase.firestore.GeoPoint(lat, lng),
        toll_price_per_axle: base,
        ...(Object.keys(prices).length ? {toll_price_by_axle: prices} : {})
      };
    } else if (type === 'radar' || type === 'speed_bump') {
      const speedLimit = optionalNumber(type === 'radar' ? 'adminRadarSpeedLimit' : 'adminSpeedBumpSpeed');
      if (type === 'radar' && (!speedLimit || speedLimit < 1 || speedLimit > 200)) {
        setAdminFormStatus(status, 'Informe um limite para caminhões entre 1 e 200 km/h.', 'error');
        return;
      }
      if (speedLimit != null && (speedLimit < 1 || speedLimit > 200)) {
        setAdminFormStatus(status, 'A velocidade precisa ficar entre 1 e 200 km/h.', 'error');
        return;
      }
      collection = 'road_restrictions';
      record = {
        ...record,
        alert_type: type,
        location: new firebase.firestore.GeoPoint(lat, lng),
        ...(speedLimit != null ? {speed_limit_kmh: speedLimit} : {})
      };
    } else {
      const endLatText = document.getElementById('adminEndLat').value.trim();
      const endLngText = document.getElementById('adminEndLng').value.trim();
      const endLat = endLatText === '' ? NaN : Number(endLatText);
      const endLng = endLngText === '' ? NaN : Number(endLngText);
      if (!Number.isFinite(endLat) || !Number.isFinite(endLng) || Math.abs(endLat) > 90 || Math.abs(endLng) > 180) { setAdminFormStatus(status, 'Use sua localização atual ou marque o ponto final no mapa.', 'error'); return; }
      collection = 'road_segments';
      record = {
        ...record,
        surface: type === 'mountain_pass' ? 'mountain' : 'unpaved',
        ...(type === 'mountain_pass' ? {record_type: 'mountain_pass'} : {}),
        start_location: new firebase.firestore.GeoPoint(lat, lng),
        end_location: new firebase.firestore.GeoPoint(endLat, endLng),
        end_city: document.getElementById('adminEndCity').value.trim(),
        end_state_code: document.getElementById('adminEndState').value.trim().toUpperCase(),
        geometry: [new firebase.firestore.GeoPoint(lat, lng), ...coordenadasRegistroAdmin(original || {}).slice(1,-1).map(p => new firebase.firestore.GeoPoint(p.lat,p.lng)), new firebase.firestore.GeoPoint(endLat, endLng)]
      };
    }
    setAdminFormStatus(status, 'Salvando registro…');
    let registroGravado = false;
    let pontoEnfileiradoOffline = false;
    try {
      if (adminRecordEdit) {
        if (collection !== adminRecordEdit.collection) throw new Error('O tipo do registro não pode ser alterado durante a edição.');
        const editedRecord = {...record};
        if (type === 'restriction') {
          for (const field of ['max_height_m', 'max_width_m', 'max_length_m', 'surface', 'blocked_hours_start', 'blocked_hours_end', 'valid_from', 'valid_until', 'restricted_vehicle_type', 'restricted_axles', 'restricted_pbtc_above_t', 'end_km', 'end_location', 'end_city', 'end_state_code']) {
            if (!(field in editedRecord)) editedRecord[field] = null;
          }
        }
        if (type === 'radar' || type === 'speed_bump') editedRecord.speed_limit_kmh = record.speed_limit_kmh ?? null;
        if (currentAdminRole === 'admin') {
          const requestRef = db.collection('admin_update_requests').doc();
          const requestData = {
            target_collection: collection,
            target_id: adminRecordEdit.id,
            proposed_data: editedRecord,
            record_type: type,
            record_name: name || adminRecordEdit.original.name || adminRecordEdit.original.road_name || 'Registro sem nome',
            submitter_name: String(currentUser.displayName || currentUser.email || '').slice(0, 120),
            created_by: currentUser.uid,
            status: 'pending',
            created_at: firebase.firestore.FieldValue.serverTimestamp()
          };
          if (!navigator.onLine) {
            const savedRequest = {...requestData, proposed_data:{...requestData.proposed_data}};
            delete savedRequest.created_at;
            delete savedRequest.proposed_data.updated_at;
            enfileirarPontoAdmin({kind:'admin_update_request', requestId:requestRef.id, request:serializarPontoOffline(savedRequest)});
            pontoEnfileiradoOffline = true;
            setAdminFormStatus(status, 'Alteração guardada neste aparelho. Será enviada para aprovação quando a internet voltar.', 'success');
          } else {
            await requestRef.set(requestData);
            setAdminFormStatus(status, 'Alteração enviada. Ela será aplicada após aprovação de um master.', 'success');
          }
          registroGravado = true;
        } else {
          const ref = db.collection(collection).doc(adminRecordEdit.id);
          const auditRef = db.collection('admin_audit_logs').doc();
          const updated = {...editedRecord, updated_at: firebase.firestore.FieldValue.serverTimestamp()};
          const auditRecord = criarRegistroAuditoria('update', collection, adminRecordEdit.id, updated, type);
          if (!navigator.onLine) {
            const savedRecord = {...updated};
            delete savedRecord.updated_at;
            const savedAudit = {...auditRecord};
            delete savedAudit.created_at;
            enfileirarPontoAdmin({
              kind:'update', collection, documentId:ref.id, auditId:auditRef.id,
              record:serializarPontoOffline(savedRecord), audit:serializarPontoOffline(savedAudit)
            });
            pontoEnfileiradoOffline = true;
            setAdminFormStatus(status, 'Alteração guardada neste aparelho e aguardando sincronização.', 'success');
          } else {
            const batch = db.batch();
            batch.set(ref, updated, {merge: true});
            batch.set(auditRef, auditRecord);
            await batch.commit();
            setAdminFormStatus(status, 'Alteração aplicada e registrada na auditoria.', 'success');
          }
          registroGravado = true;
        }
      } else {
        const recordRef = db.collection(collection).doc();
        const auditRef = db.collection('admin_audit_logs').doc();
        const auditRecord = criarRegistroAuditoria('insert', collection, recordRef.id, record, type);
        if (!navigator.onLine) {
          const savedRecord = {...record};
          delete savedRecord.created_at;
          delete savedRecord.updated_at;
          const savedAudit = {...auditRecord};
          delete savedAudit.created_at;
          enfileirarPontoAdmin({
            kind:'create', collection, documentId:recordRef.id, auditId:auditRef.id,
            record:serializarPontoOffline(savedRecord), audit:serializarPontoOffline(savedAudit)
          });
          pontoEnfileiradoOffline = true;
          setAdminFormStatus(status, 'Ponto guardado neste aparelho e aguardando sincronização.', 'success');
        } else {
          const batch = db.batch();
          batch.set(recordRef, record);
          batch.set(auditRef, auditRecord);
          await batch.commit();
          setAdminFormStatus(status, type === 'toll'
            ? 'Pedágio salvo com sucesso e registro incluído na auditoria.'
            : 'Registro salvo e a inclusão foi registrada na auditoria.', 'success');
        }
        registroGravado = true;
      }
      event.target.reset();
      encerrarEdicaoRegistroAdmin();
      document.getElementById('adminMaxHeight').value = '';
      document.getElementById('adminMaxWidth').value = '';
      document.getElementById('adminMaxLength').value = '';
      document.getElementById('adminRadarSpeedLimit').value = '';
      document.getElementById('adminSpeedBumpSpeed').value = '';
      if (['dirt','restriction'].includes(type) && submittedAsNewRecord) {
        const draftKey = chaveRascunhoTrecho(type);
        if (draftKey) localStorage.removeItem(draftKey);
        if (rascunhoTrechoCarregado === type) rascunhoTrechoCarregado = null;
      }
      atualizarAcoesRascunhoTrecho();
      atualizarCamposAdmin();
      atualizarResumoPontosAdminPendentes();
      if (!pontoEnfileiradoOffline) {
        if (collection === 'road_clearances') await carregarViadutosOficiais();
        if (collection === 'road_restrictions') await loadOfficialAlerts();
        if (collection === 'road_segments') await carregarSegmentosAdministrativos();
        await carregarRegistrosAdmin();
      }
    } catch (error) {
      const codigoErro = String(error.code || 'erro-desconhecido').replace(/^firestore\//, '');
      const nomeRegistro = type === 'toll' ? 'pedágio' : 'registro';
      if (registroGravado) {
        setAdminFormStatus(status, 'O ' + nomeRegistro + ' foi salvo, mas a lista não atualizou (' + codigoErro + '). Atualize a Administração.', 'success');
      } else if (codigoErro === 'permission-denied') {
        setAdminFormStatus(status, 'O Firestore recusou salvar o ' + nomeRegistro + ' (permission-denied). Publique as regras atuais do arquivo firestore.rules e tente novamente.', 'error');
      } else {
        setAdminFormStatus(status, 'Falha ao salvar o ' + nomeRegistro + ' (' + codigoErro + '). Confira a conexão e tente novamente.', 'error');
      }
      console.warn('Registro administrativo recusado:', error.code || error.message);
    }
  });

  // Base histórica INTERMAT (julho/2021). Apenas referência visual:
  // não alimentar bloqueios de rota ou avisos de piso confirmado com dados antigos.
  let catalogoTerraMt = null;
  let consultaTerraMt = null;
  let ultimaJanelaTerraMt = '';
  const LIMITE_TERRA_MT = [[-18.2,-61.7],[-8.6,-50.3]];

  /* ESTRADAS E CAMADAS */
/** estradas e camadas — atualizar estradas terra mt. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: ./dados/estradas-terra-mt-intermat.json. */
function atualizarEstradasTerraMt() {
    if (!map || !dirtRoadReferenceMtLayer) return;
    const visivel = map.hasLayer(dirtRoadReferenceMtLayer) && map.getZoom() >= 9 &&
      map.getBounds().intersects(L.latLngBounds(LIMITE_TERRA_MT));
    if (!visivel) {
      dirtRoadReferenceMtLayer.clearLayers();
      ultimaJanelaTerraMt = '';
      return;
    }
    if (!catalogoTerraMt) {
      consultaTerraMt ??= fetch('./dados/estradas-terra-mt-intermat.json',{signal:AbortSignal.timeout(12000)})
        .then(response => {
          if (!response.ok) throw new Error('HTTP '+response.status);
          return response.json();
        }).then(data => {
          if (!Array.isArray(data.segments)) throw new Error('Catálogo inválido');
          catalogoTerraMt = [];
          for (const row of data.segments) {
            if (!['Federal não pavimentada','Estadual não pavimentada'].includes(row.classification) ||
                !Array.isArray(row.paths)) continue;
            for (const path of row.paths) {
              if (!Array.isArray(path) || path.length < 2 || !path.every(p =>
                Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
                p[0] >= -62 && p[0] <= -50 && p[1] >= -19 && p[1] <= -7)) continue;
              const line = path.map(([lng,lat]) => [lat,lng]);
              catalogoTerraMt.push({row,line,bounds:L.latLngBounds(line)});
            }
          }
          atualizarEstradasTerraMt(); atualizarEstradasTerraRs(); atualizarEstradasTerraPr(); atualizarEstradasTerraSc();
        }).catch(error => {
          consultaTerraMt = null;
          console.warn('Referência de estradas MT indisponível:',error.message);
        });
      return;
    }
    const bounds = map.getBounds().pad(.12);
    const key = [map.getZoom(),bounds.getSouth(),bounds.getWest(),bounds.getNorth(),bounds.getEast()]
      .map(n => Number(n).toFixed(3)).join(',');
    if (key === ultimaJanelaTerraMt) return;
    ultimaJanelaTerraMt = key;
    dirtRoadReferenceMtLayer.clearLayers();
    for (const item of catalogoTerraMt) {
      if (!bounds.intersects(item.bounds)) continue;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = item.row.road || 'Rodovia sem pavimento';
      const detail = document.createElement('p');
      detail.textContent = item.row.classification + ' · INTERMAT / MT · julho de 2021.';
      const note = document.createElement('p');
      note.textContent = 'Referência histórica: o trecho pode ter sido pavimentado. Confirme o piso e as condições atuais antes de viajar.';
      popup.append(title,detail,note);
      L.polyline(item.line,{color:'#b45309',weight:4,opacity:.85,dashArray:'4 8',smoothFactor:1.5})
        .bindPopup(popup).addTo(dirtRoadReferenceMtLayer);
    }
  }


  // Referência visual DAER-RS: não altera roteamento nem comprova o piso atual.
  let catalogoTerraRs = null, consultaTerraRs = null, ultimaJanelaTerraRs = '';
  /** estradas e camadas — atualizar estradas terra rs. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: ./dados/estradas-terra-rs-daer.json. */
  function atualizarEstradasTerraRs() {
    if (!map || !dirtRoadReferenceRsLayer) return;
    if (!map.hasLayer(dirtRoadReferenceRsLayer) || map.getZoom() < 9 ||
        !map.getBounds().intersects(L.latLngBounds([[-34,-58],[-27,-49]]))) {
      dirtRoadReferenceRsLayer.clearLayers(); ultimaJanelaTerraRs = ''; return;
    }
    if (!catalogoTerraRs) {
      consultaTerraRs ??= fetch('./dados/estradas-terra-rs-daer.json',{signal:AbortSignal.timeout(12000)})
        .then(r => { if (!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
        .then(data => {
          if (!Array.isArray(data.segments)) throw new Error('Catálogo inválido');
          const items = [];
          for (const row of data.segments) {
            if (row.classification !== 'Revestimento primário – referência DAER' || !Array.isArray(row.paths)) continue;
            for (const path of row.paths) {
              if (!Array.isArray(path) || path.length < 2 || !path.every(p => Array.isArray(p) &&
                Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0]>=-58 && p[0]<=-49 && p[1]>=-34 && p[1]<=-27)) continue;
              const line = path.map(([lng,lat])=>[lat,lng]);
              items.push({row,line,bounds:L.latLngBounds(line)});
            }
          }
          catalogoTerraRs=items; atualizarEstradasTerraRs();
        }).catch(e=>{consultaTerraRs=null; console.warn('Referência DAER indisponível:',e.message);});
      return;
    }
    const bounds=map.getBounds().pad(.12);
    const key=[map.getZoom(),bounds.getSouth(),bounds.getWest(),bounds.getNorth(),bounds.getEast()].map(n=>Number(n).toFixed(3)).join(',');
    if (key===ultimaJanelaTerraRs) return;
    ultimaJanelaTerraRs=key; dirtRoadReferenceRsLayer.clearLayers();
    for (const item of catalogoTerraRs) {
      if (!bounds.intersects(item.bounds)) continue;
      const popup=document.createElement('div'), title=document.createElement('strong'), detail=document.createElement('p'), note=document.createElement('p');
      title.textContent=item.row.road || 'Trecho de referência DAER';
      detail.textContent=[item.row.classification,item.row.code,item.row.start,item.row.end].filter(Boolean).join(' · ');
      note.textContent='Base DAER-RS consultada em 15/12/2026. Data de atualização do traçado não confirmada. O piso pode ter mudado; confirme condições e acesso antes de viajar.';
      popup.append(title,detail,note);
      L.polyline(item.line,{color:'#b45309',weight:4,opacity:.85,dashArray:'4 8',smoothFactor:1.5}).bindPopup(popup).addTo(dirtRoadReferenceRsLayer);
    }
  }

  // Referência visual IAT/DER-PR: não altera roteamento nem comprova o piso atual.
  let catalogoTerraPr = null, consultaTerraPr = null, ultimaJanelaTerraPr = '';
  /** estradas e camadas — atualizar estradas terra pr. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: ./dados/estradas-terra-pr-iat.json. */
  function atualizarEstradasTerraPr() {
    if (!map || !dirtRoadReferencePrLayer) return;
    if (!map.hasLayer(dirtRoadReferencePrLayer) || map.getZoom() < 9 ||
        !map.getBounds().intersects(L.latLngBounds([[-27,-55],[-22,-48]]))) {
      dirtRoadReferencePrLayer.clearLayers(); ultimaJanelaTerraPr = ''; return;
    }
    if (!catalogoTerraPr) {
      consultaTerraPr ??= fetch('./dados/estradas-terra-pr-iat.json',{signal:AbortSignal.timeout(12000)})
        .then(r => { if (!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
        .then(data => {
          if (!Array.isArray(data.segments)) throw new Error('Catálogo inválido');
          const items = [];
          for (const row of data.segments) {
            if (row.classification !== 'Não pavimentado – referência IAT/DER' || !Array.isArray(row.paths)) continue;
            for (const path of row.paths) {
              if (!Array.isArray(path) || path.length < 2 || !path.every(p => Array.isArray(p) &&
                Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0]>=-55 && p[0]<=-48 && p[1]>=-27 && p[1]<=-22)) continue;
              const line = path.map(([lng,lat])=>[lat,lng]);
              items.push({row,line,bounds:L.latLngBounds(line)});
            }
          }
          catalogoTerraPr=items; atualizarEstradasTerraPr();
        }).catch(e=>{consultaTerraPr=null; console.warn('Referência IAT/DER indisponível:',e.message);});
      return;
    }
    const bounds=map.getBounds().pad(.12);
    const key=[map.getZoom(),bounds.getSouth(),bounds.getWest(),bounds.getNorth(),bounds.getEast()].map(n=>Number(n).toFixed(3)).join(',');
    if (key===ultimaJanelaTerraPr) return;
    ultimaJanelaTerraPr=key; dirtRoadReferencePrLayer.clearLayers();
    for (const item of catalogoTerraPr) {
      if (!bounds.intersects(item.bounds)) continue;
      const popup=document.createElement('div'), title=document.createElement('strong'), detail=document.createElement('p'), note=document.createElement('p');
      title.textContent=item.row.road || 'Trecho de referência IAT/DER';
      detail.textContent=[item.row.classification,item.row.code,item.row.start,item.row.end].filter(Boolean).join(' · ');
      note.textContent='Base IAT/DER-PR consultada em 15/12/2026. Data de atualização do traçado não confirmada. O piso pode ter mudado; confirme condições e acesso antes de viajar.';
      popup.append(title,detail,note);
      L.polyline(item.line,{color:'#b45309',weight:4,opacity:.85,dashArray:'4 8',smoothFactor:1.5}).bindPopup(popup).addTo(dirtRoadReferencePrLayer);
    }
  }

  // Referência visual SIE/SC: não altera roteamento nem comprova o piso atual.
  let catalogoTerraSc = null, consultaTerraSc = null, ultimaJanelaTerraSc = '';
  /** estradas e camadas — atualizar estradas terra sc. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: ./dados/estradas-terra-sc-sie.json. */
  function atualizarEstradasTerraSc() {
    if (!map || !dirtRoadReferenceScLayer) return;
    if (!map.hasLayer(dirtRoadReferenceScLayer) || map.getZoom() < 9 ||
        !map.getBounds().intersects(L.latLngBounds([[-30,-54],[-25,-48]]))) {
      dirtRoadReferenceScLayer.clearLayers(); ultimaJanelaTerraSc = ''; return;
    }
    if (!catalogoTerraSc) {
      consultaTerraSc ??= fetch('./dados/estradas-terra-sc-sie.json',{signal:AbortSignal.timeout(12000)})
        .then(r => { if (!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
        .then(data => {
          if (!Array.isArray(data.segments)) throw new Error('Catálogo inválido');
          const items = [];
          for (const row of data.segments) {
            if (row.classification !== 'Não pavimentado – referência SIE/SC' || !Array.isArray(row.paths)) continue;
            for (const path of row.paths) {
              if (!Array.isArray(path) || path.length < 2 || !path.every(p => Array.isArray(p) &&
                Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0]>=-54 && p[0]<=-48 && p[1]>=-30 && p[1]<=-25)) continue;
              const line = path.map(([lng,lat])=>[lat,lng]);
              items.push({row,line,bounds:L.latLngBounds(line)});
            }
          }
          catalogoTerraSc=items; atualizarEstradasTerraSc();
        }).catch(e=>{consultaTerraSc=null; console.warn('Referência SIE/SC indisponível:',e.message);});
      return;
    }
    const bounds=map.getBounds().pad(.12);
    const key=[map.getZoom(),bounds.getSouth(),bounds.getWest(),bounds.getNorth(),bounds.getEast()].map(n=>Number(n).toFixed(3)).join(',');
    if (key===ultimaJanelaTerraSc) return;
    ultimaJanelaTerraSc=key; dirtRoadReferenceScLayer.clearLayers();
    for (const item of catalogoTerraSc) {
      if (!bounds.intersects(item.bounds)) continue;
      const popup=document.createElement('div'), title=document.createElement('strong'), detail=document.createElement('p'), note=document.createElement('p');
      title.textContent=item.row.road || 'Trecho de referência SIE/SC';
      detail.textContent=[item.row.classification,item.row.surface_description,item.row.code,item.row.start,item.row.end].filter(Boolean).join(' · ');
      note.textContent='Base SIE/SC consultada em 15/12/2026. Classificação SIE 2024. O piso pode ter mudado; confirme condições e acesso antes de viajar.';
      popup.append(title,detail,note);
      L.polyline(item.line,{color:'#b45309',weight:4,opacity:.85,dashArray:'4 8',smoothFactor:1.5}).bindPopup(popup).addTo(dirtRoadReferenceScLayer);
    }
  }

  /** estradas e camadas — agendar carregamento camadas mapa. Operações: agenda uma ação. */
  function agendarCarregamentoCamadasMapa() {
    clearTimeout(mapOverlayTimer);
    mapOverlayTimer = setTimeout(() => { void carregarCamadasMapa(); }, 1100);
  }

  /** estradas e camadas — carregar camadas mapa. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: https. */
  async function carregarCamadasMapa() {
    if (!map || !policeLayer || !dirtRoadLayer) return;
    if (map.getZoom() < MIN_ZOOM_PONTOS_MAPA) {
      policeLayer.clearLayers();
      dirtRoadLayer.clearLayers();
      return;
    }
    renderAdminPoliceBaseMarkers();
    const now = Date.now();
    if (now - mapOverlayLastQuery < 10000) return;
    mapOverlayLastQuery = now;
    mapOverlayController?.abort();
    const controller = new AbortController();
    mapOverlayController = controller;
    const bounds = map.getBounds();
    const bbox = [bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()]
      .map(value => value.toFixed(4)).join(',');
    const surface = 'unpaved|dirt|earth|ground|gravel|fine_gravel|compacted|sand|mud|laterite';
    const query = `[out:json][timeout:20];(nwr(${bbox})["amenity"="police"];way(${bbox})["highway"]["surface"~"^(${surface})$",i];);out center geom 1000;`;
    try {
      const response = await fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(query), {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)])
      });
      if (!response.ok) throw new Error('Consulta de mapa indisponível');
      const data = await response.json();
      if (controller.signal.aborted || mapOverlayController !== controller) return;
      const bases = L.layerGroup();
      const terra = L.layerGroup();
      for (const item of data.elements || []) {
        const tags = item.tags || {};
        if (tags.amenity === 'police') {
          const point = item.lat != null ? item : item.center;
          if (!point || !Number.isFinite(Number(point.lat)) || !Number.isFinite(Number(point.lon))) continue;
          const catalogRow=aplicarCorrecaoCatalogo({id:item.type+'/'+item.id,record_type:'police_base',name:tags.name||'Base policial mapeada',latitude:Number(point.lat),longitude:Number(point.lon)},'osm-policia');
          if(!catalogRow) continue;
          const catalogPoint=restrictionCoordinates(catalogRow);
          if (policeBaseRows.some(row => {
            const q = restrictionCoordinates(row);
            return ['official','verified','admin_verified','mapped'].includes(String(row.verification_status||'').toLowerCase()) &&
              q && distanciaBasesPoliciaisMetros(catalogPoint,q) <= 150;
          })) continue;
          const popup = document.createElement('div');
          const title = document.createElement('strong');
          title.textContent = catalogRow.name || 'Base policial mapeada';
          popup.append(title);
          const subtype = tags.police || tags.amenity;
          if (subtype) {
            const description = document.createElement('p');
            description.textContent = `Tipo: ${subtype}`;
            popup.append(description);
          }
          registrarPontoEditavel(L.marker(catalogPoint, {
            icon: L.divIcon({className: 'police-base-icon', html: roadPointIconHtml('local_police'), iconSize: [34,34], iconAnchor: [17,17]}),
            title: catalogRow.name || 'Base policial mapeada'
          }).bindPopup(popup),catalogRow).addTo(bases);
          continue;
        }
        if (item.type !== 'way' || !Array.isArray(item.geometry) || item.geometry.length < 2) continue;
        const points = item.geometry.map(point => [Number(point.lat), Number(point.lon)])
          .filter(point => point.every(Number.isFinite));
        if (points.length < 2) continue;
        const popup = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = tags.name || 'Estrada sem pavimento mapeada';
        const description = document.createElement('p');
        description.textContent = `Piso: ${tags.surface || 'não pavimentado'}${tags.highway ? ' · Via: ' + tags.highway : ''}`;
        popup.append(title, description);
        L.polyline(points, {color: '#d97706', weight: 5, opacity: .95, dashArray: '8 7'})
          .bindPopup(popup).addTo(terra);
      }
      policeLayer.clearLayers();
      dirtRoadLayer.clearLayers();
      bases.eachLayer(layer => policeLayer.addLayer(layer));
      terra.eachLayer(layer => dirtRoadLayer.addLayer(layer));
      renderAdminPoliceBaseMarkers();
      const boundsNow = map.getBounds();
      for (const row of roadSegmentRows) {
        const line = (row.geometry || row.path || []).map(value => [Number(value.latitude ?? value.lat), Number(value.longitude ?? value.lng)])
          .filter(value => value.every(Number.isFinite));
        if (line.length < 2 || !line.some(([lat, lng]) => boundsNow.contains([lat, lng]))) continue;
        const popup = document.createElement('div');
        const title = document.createElement('strong');
        const isMountain = row.surface === 'mountain' || row.record_type === 'mountain_pass';
        title.textContent = row.name || row.road_name || (isMountain ? 'Trecho de serra cadastrado' : 'Trecho sem pavimento cadastrado');
        const detail = document.createElement('p');
        detail.textContent = [row.description, row.road_name, row.km && 'KM ' + row.km].filter(Boolean).join(' · ');
        popup.append(title, detail);
        registrarPontoEditavel(L.polyline(line, {color: isMountain ? '#7e57c2' : '#d97706', weight: 7, opacity: .95, dashArray: isMountain ? '4 6' : '9 7'})
          .bindPopup(popup), row).addTo(dirtRoadLayer);
        // One pictogram per visible registered segment; keep the line and editing interaction.
        const segmentPoint = line.find(point => boundsNow.contains(point));
        if (segmentPoint && map.getZoom() >= MIN_ZOOM_PONTOS_MAPA) {
          const kind = isMountain ? 'mountain' : 'dirt';
          const symbol = isMountain ? 'mountain_pass' : 'dirt';
          registrarPontoEditavel(L.marker(segmentPoint,{title:title.textContent,icon:L.divIcon({className:'road-asset-marker road-asset-marker--' + kind,html:roadPointIconHtml(symbol),iconSize:[36,36],iconAnchor:[18,18]})}).bindPopup(popup.cloneNode(true)),row).addTo(dirtRoadLayer);
        }
      }
    } catch (error) {
      if (error.name !== 'AbortError') console.warn('Camadas de bases e pavimento indisponíveis:', error.message);
    }
  }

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
          definirCoordenadasCadastroAdmin('fuel',latlng.lat,latlng.lng);
          abrirPainel('adminPanel');
          abrirSecaoAdmin('fuel');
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
        definirCoordenadasCadastroAdmin(target === 'end' ? 'end' : 'road',latlng.lat,latlng.lng);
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
         if (!temAcessoAoPainelAdmin() || !['mouse','touch','pen'].includes(event.pointerType)) return;
         const point = map.mouseEventToLatLng(event);
         longPressStart = {x:event.clientX, y:event.clientY, latlng:point, selected};
         longPressTimer = setTimeout(() => {
           if (!longPressStart) return;
           const {selected,latlng} = longPressStart;
           cancelarToqueLongo();
           if (!temAcessoAoPainelAdmin()) return;
           suppressLongPressClick = true;
           menuDePontos(latlng, selected);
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
         event.preventDefault();
         if (suppressLongPressClick) return;
         cancelarToqueLongo();
         menuDePontos(map.mouseEventToLatLng(event), pontoEditavelDoEvento(event));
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

    /* POSTOS */
/** postos — marcar ponto posto admin. Operações: pode exibir avisos. */
function marcarPontoPostoAdmin() {
      if (!['master', 'admin'].includes(currentAdminRole)) {
        aviso('Acesso administrativo necessário.', 'error');
        return;
      }
      adminPinTarget = 'fuel';
      fecharPaineis();
      aviso('Toque no mapa no local do posto para marcar as coordenadas.', 'ok');
    }

    /** postos — distancia metros postos. */
    function distanciaMetrosPostos(latA, lngA, latB, lngB) {
      return L.latLng(latA, lngA).distanceTo(L.latLng(latB, lngB));
    }

    /** postos — metadados posto osm. */
    function metadadosPostoOSM(item) {
      const tags = item.tags || {};
      const endereco = [
        tags['addr:street'],
        tags['addr:housenumber'],
        tags['addr:suburb'],
        tags['addr:city'],
        tags['addr:state'],
        tags['addr:postcode']
      ].filter(Boolean).join(', ').slice(0, 240);
      const combustiveis = Object.keys(tags)
        .filter(key => key.startsWith('fuel:') && tags[key] === 'yes')
        .map(key => key.slice(5).replaceAll('_', ' '))
        .join(', ').slice(0, 160);
      const nomesServicos = {
        toilets: 'banheiro',
        shower: 'chuveiro',
        restaurant: 'restaurante',
        shop: 'loja',
        car_wash: 'lavagem',
        compressed_air: 'ar para pneus',
        atm: 'caixa eletrônico'
      };
      const servicos = Object.keys(nomesServicos)
        .filter(key => tags[key] === 'yes')
        .map(key => nomesServicos[key])
        .join(', ').slice(0, 200);
      const dados = {
        source: 'openstreetmap',
        osm_type: String(item.type || ''),
        osm_id: String(item.id || '')
      };
      const opcionais = {
        osm_brand: String(tags.brand || '').slice(0, 120),
        osm_operator: String(tags.operator || '').slice(0, 120),
        osm_address: endereco,
        osm_phone: String(tags.phone || tags['contact:phone'] || '').slice(0, 60),
        osm_opening_hours: String(tags.opening_hours || '').slice(0, 120),
        osm_fuel_types: combustiveis,
        osm_services: servicos
      };
      for (const [key, value] of Object.entries(opcionais)) {
        if (value) dados[key] = value;
      }
      return {
        name: String(tags.name || tags.brand || tags.operator || '').trim().slice(0, 120),
        data: dados
      };
    }

    /** postos — buscar postos osmproximos. Operações: agenda uma ação, faz uma consulta de rede. */
    async function buscarPostosOSMProximos(lat, lng, raioMetros = 120) {
      const latTexto = Number(lat).toFixed(6);
      const lngTexto = Number(lng).toFixed(6);
      const raio = Math.max(1, Math.min(500, Math.round(Number(raioMetros) || 120)));
      const query = '[out:json][timeout:10];(node(around:' + raio + ',' + latTexto + ',' + lngTexto + ')["amenity"="fuel"];way(around:' + raio + ',' + latTexto + ',' + lngTexto + ')["amenity"="fuel"];relation(around:' + raio + ',' + latTexto + ',' + lngTexto + ')["amenity"="fuel"];);out center tags;';
      const endpoints = [
        'https://overpass-api.de/api/interpreter',
        'https://overpass.private.coffee/api/interpreter'
      ];
      let resultado = null;
      let ultimoErro = null;
      for (const endpoint of endpoints) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        try {
          const response = await fetch(endpoint + '?data=' + encodeURIComponent(query), {
            signal: controller.signal,
            headers: {'Accept': 'application/json'}
          });
          if (!response.ok) throw new Error('HTTP ' + response.status);
          const dados = await response.json();
          if (!Array.isArray(dados.elements)) throw new Error('Resposta inválida do OpenStreetMap.');
          resultado = dados;
          break;
        } catch (error) {
          ultimoErro = error;
          console.warn('Consulta de postos falhou em uma fonte OpenStreetMap:', error.message || error);
        } finally {
          clearTimeout(timeout);
        }
      }
      if (!resultado) throw ultimoErro || new Error('Fontes de consulta indisponíveis.');
      return resultado.elements.map(item => {
        const ponto = item.center || item;
        if (!Number.isFinite(Number(ponto.lat)) || !Number.isFinite(Number(ponto.lon))) return null;
        return {
          item,
          lat: Number(ponto.lat),
          lng: Number(ponto.lon),
          distance: distanciaMetrosPostos(lat, lng, Number(ponto.lat), Number(ponto.lon))
        };
      }).filter(item => item && item.distance <= raio)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 12);
    }

    /** postos — buscar posto osmproximo. */
    async function buscarPostoOSMProximo(lat, lng) {
      return (await buscarPostosOSMProximos(lat, lng, 120))[0] || null;
    }

    /** postos — persistir posto combustivel. */
    async function persistirPostoCombustivel(ref, lat, lng, name, osmData, city = '', stateCode = '') {
      const anterior = await ref.get();
      const anteriorData = anterior.exists ? anterior.data() : {};
      const registro = {
        location: anteriorData.location || new firebase.firestore.GeoPoint(lat, lng),
        verification_status: 'verified',
        updated_at: firebase.firestore.FieldValue.serverTimestamp()
      };
      if (!anterior.exists) {
        registro.created_by = currentUser.uid;
        registro.created_at = firebase.firestore.FieldValue.serverTimestamp();
      }
      const nomeFinal = String(name || anteriorData.name || '').trim().slice(0, 120);
      if (nomeFinal) registro.name = nomeFinal;
      if (osmData) Object.assign(registro, osmData);
      if (city) registro.city = String(city).trim().slice(0, 80);
      if (stateCode) registro.state_code = String(stateCode).trim().toUpperCase().slice(0, 2);
      const auditRef = db.collection('admin_audit_logs').doc();
      const batch = db.batch();
      batch.set(ref, registro, {merge: true});
      batch.set(auditRef, criarRegistroAuditoria(anterior.exists ? 'update' : 'insert', 'fuel_stations', ref.id, {
        ...anteriorData,
        ...registro,
        name: nomeFinal || registro.name || anteriorData.name || 'Posto sem nome',
        location: registro.location
      }, 'posto de combustível'));
      await batch.commit();
      return anterior.exists;
    }
    let cacheConsultaPostos = {uid:null,at:0};
    let consultaPostosEmCurso = null, proximaConsultaPostos = 0;
    /** postos — consulta postos faixa latitude. */
    function consultaPostosFaixaLatitude(south,north) {
      const GeoPoint = firebase.firestore.GeoPoint;
      return db.collection('fuel_stations').where('verification_status','==','verified').where('location','>=',new GeoPoint(Math.max(-90,south),-180))
        .where('location','<=',new GeoPoint(Math.min(90,north),180)).orderBy('location');
    }
    /** postos — centro consulta postos. */
    function centroConsultaPostos() {
      if (!map) return null;
      if (map.getZoom() >= MIN_ZOOM_PONTOS_MAPA) return map.getCenter();
      if (ultimaPosicaoGps?.coords) return {lat:ultimaPosicaoGps.coords.latitude,lng:ultimaPosicaoGps.coords.longitude};
      return null;
    }
    /** postos — faixa consulta postos. */
    function faixaConsultaPostos(center) {
      const base = Math.round(center.lat*2)/2;
      return {key:String(base),south:base-.8,north:base+.8};
    }
    /** postos — aplicar postos da faixa. Operações: atualiza o conteúdo da tela. */
    function aplicarPostosDaFaixa(cache, center, status) {
      fuelStations = cache.rows.filter(row => distanciaMetrosPostos(center.lat,center.lng,row.location.latitude,row.location.longitude) <= 60000);
      status.textContent = fuelStations.length ? fuelStations.length+' posto(s) verificado(s) em até 60 km.' : 'Nenhum posto da base própria encontrado em até 60 km.';
      if (cache.partial) status.textContent += ' Consulta parcial: amplie a busca manualmente pelo catálogo de referência ou tente outra região.';
      renderFuelStationMarkers(); atualizarRotulosPostosCombustivel(); renderFuelStationList(); atualizarSugestoesAbertas();
    }
    /** postos — carregar postos combustivel. Operações: atualiza o conteúdo da tela. Elementos: #fuelStationStatus. */
    async function carregarPostosCombustivel(reutilizar = false) {
      const status = document.getElementById('fuelStationStatus');
      if (!db) { status.textContent = 'Base de postos indisponível no momento.'; return; }
      const uid = currentUser?.uid ?? null, center = centroConsultaPostos();
      if (!center) { status.textContent = 'Aproxime o mapa ou permita a localização para consultar postos próximos.'; return; }
      const faixa = faixaConsultaPostos(center);
      const cacheValido = cacheConsultaPostos.uid === uid && cacheConsultaPostos.key === faixa.key;
      if (cacheValido && (reutilizar && Date.now()-cacheConsultaPostos.at < 15*60000 || !navigator.onLine || Date.now() < proximaConsultaPostos)) {
        aplicarPostosDaFaixa(cacheConsultaPostos,center,status); return;
      }
      if (!navigator.onLine || Date.now() < proximaConsultaPostos) { status.textContent = 'Postos próximos indisponíveis no momento; catálogo de referência permanece no mapa.'; return; }
      if (consultaPostosEmCurso) return;
      const token = {uid,key:faixa.key}; consultaPostosEmCurso = token;
      status.textContent = 'Carregando postos próximos…';
      try {
        const snapshot = await consultaPostosFaixaLatitude(faixa.south,faixa.north).limit(301).get();
        if ((currentUser?.uid ?? null) !== uid || consultaPostosEmCurso !== token) return;
        const rows = snapshot.docs.slice(0,300).map(doc => ({...doc.data(),id:doc.id,_gpsEditCollection:'fuel_stations'}))
          .filter(row => row.verification_status === 'verified' && Number.isFinite(row.location?.latitude) && Number.isFinite(row.location?.longitude));
        cacheConsultaPostos = {uid,key:faixa.key,at:Date.now(),rows,partial:snapshot.docs.length>=301 || Boolean(snapshot.metadata?.fromCache)};
        const atual = centroConsultaPostos();
        if (atual && faixaConsultaPostos(atual).key === faixa.key) aplicarPostosDaFaixa(cacheConsultaPostos,atual,status);
      } catch (error) {
        if ((currentUser?.uid ?? null) !== uid) return;
        if (String(error.code).endsWith('resource-exhausted')) proximaConsultaPostos = Date.now()+15*60000;
        else proximaConsultaPostos = Date.now()+60000;
        status.textContent = 'Não foi possível atualizar postos próximos. Os dados já carregados permanecem disponíveis.';
        console.warn('Postos indisponíveis:', error.code || error.message);
      } finally {
        if (consultaPostosEmCurso === token) {
          consultaPostosEmCurso = null;
          const atual = centroConsultaPostos();
          if ((currentUser?.uid ?? null) === uid && atual && faixaConsultaPostos(atual).key !== faixa.key) void carregarPostosCombustivel(true);
        }
      }
    }

    let catalogoPostosAnp = [];
    let camadaPostosAnp = null;
    let consultaPostosAnp;

    // O catálogo automático é rodoviário: não incluir postos de bairro.
    // Endereço rodoviário e venda de diesel são indícios, não prova de acesso para carretas.
    /** postos — endereco posto rodoviario. */
    function enderecoPostoRodoviario(address, city) {
      /** postos — norm. */
      const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
      const value = norm(address);
      return /\b(?:RODOVIA|ROD\.?|ESTRADA\s+(?:FEDERAL|ESTADUAL)|(?:BR|MT|MS|MG|SP|PR|SC|RS|ERS|RSC|MGC|LMG|AMG|CMG|L MG)\s*[- ]?\s*\d{2,4}|ANEL\s+(?:RODO(?:VIARIO)?|VIARIO)|CONTORNO\s+RODOVIARIO)\b/.test(value) ||
        (norm(city) === 'GOVERNADOR VALADARES' && /\bRIO\s*\/?\s*BAHIA\b/.test(value) && /\bKM\b/.test(value));
    }

    /** postos — carregar postos anp. Operações: faz uma consulta de rede. */
    function carregarPostosAnp() {
      consultaPostosAnp ??= Promise.allSettled(
        ['./dados/postos-anp-mg.json','./dados/postos-anp-mt.json','./dados/postos-anp-sp.json','./dados/postos-anp-pr.json','./dados/postos-anp-sul.json','./dados/postos-anp-ms.json'].map(path =>
          fetch(path,{signal:AbortSignal.timeout(8000)}).then(response => {
            if (!response.ok) throw new Error('HTTP '+response.status);
            return response.json();
          }).then(rows => {
            if (!Array.isArray(rows)) throw new Error('Catálogo inválido');
            return rows;
          })
        )
      ).then(parts => {
        const rows = parts.flatMap(part => part.status === 'fulfilled' ? part.value : []);
        if (parts.every(part => part.status === 'rejected')) throw new Error('Catálogos indisponíveis');
        return rows;
      }).then(rows => {
          if (!Array.isArray(rows)) throw new Error('Catálogo inválido');
          catalogoPostosAnp = rows.filter(row => row.source === 'ANP' && ['MG','MT','SP','PR','SC','RS','MS'].includes(row.state_code) &&
            row.name && enderecoPostoRodoviario(row.address,row.city) && Array.isArray(row.diesel) &&
            row.diesel.some(product => /diesel/i.test(product)) && restrictionCoordinates(row)?.every(Number.isFinite));
          renderPostosAnp();
        }).catch(error => {
          consultaPostosAnp = undefined;
          console.warn('Catálogo público de postos indisponível:',error.message);
        });
      return consultaPostosAnp;
    }

    /** postos — render postos anp. Operações: atualiza o conteúdo da tela. */
    function renderPostosAnp() {
      if (!map || !fuelStationLayer) return;
      camadaPostosAnp ??= L.layerGroup();
      if (!fuelStationLayer.hasLayer(camadaPostosAnp)) camadaPostosAnp.addTo(fuelStationLayer);
      camadaPostosAnp.clearLayers();
      if (map.getZoom() < Math.max(11,MIN_ZOOM_PONTOS_MAPA)) return;
      const bounds = map.getBounds().pad(.1);
      for (const original of catalogoPostosAnp) {
        const station=aplicarCorrecaoCatalogo(original,'anp'); if(!station) continue;
        const point = restrictionCoordinates(station);
        if (!point || !bounds.contains(point)) continue;
        if (fuelStations.some(manual => {
          const q = restrictionCoordinates(manual);
          return q && distanciaEntrePontos(point[0],point[1],q[0],q[1]) <= 80;
        })) continue;
        const popup = document.createElement('div');
        const title = document.createElement('strong'); title.textContent = station.name;
        const address = document.createElement('p');
        address.textContent = [station.address,station.city,station.state_code].filter(Boolean).join(' · ');
        const products = document.createElement('p');
        products.textContent = (station.diesel || []).join(' · ');
        const note = document.createElement('p');
        note.textContent = ['Fonte: cadastro público ANP.', station.truck_service_note, 'Coordenadas não confirmadas em campo; confirme a entrada, as condições de acesso para o seu veículo e a disponibilidade do combustível.'].filter(Boolean).join(' ');
        popup.append(title,address,products,note);
        globalThis.prePerfisGPS?.montar(popup,station);
        registrarPontoEditavel(L.marker(point,{icon:L.divIcon({className:'fuel-marker',html:roadPointIconHtml('local_gas_station'),iconSize:[36,36],iconAnchor:[18,18]}),title:station.name}).bindPopup(popup),station).addTo(camadaPostosAnp);
      }
    }

    /** Exibe os postos de combustível no mapa. Operações: atualiza o conteúdo da tela. */
    function renderFuelStationMarkers() {
      if (!fuelStationLayer) return;
      fuelStationLayer.clearLayers();
      fuelNameMarkers = [];
      renderPostosAnp();
      if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
      for (const group of agruparPontosFixos(fuelStations, station => [station.location.latitude, station.location.longitude])) {
        const groupedMarker = criarMarcadorGrupoFixo(group, 'postos'); if (groupedMarker) { groupedMarker.addTo(fuelStationLayer); continue; }
        const station = group.rows[0]; const point = [station.location.latitude, station.location.longitude];
        const icon = L.divIcon({
          className: 'fuel-marker',
          html: roadPointIconHtml('local_gas_station'),
          iconSize: [36, 36], iconAnchor: [18, 18]
        });
        const stationName = station.name || 'Posto de combustível';
        const marker = L.marker(point, {icon, title: stationName});
        marker.bindPopup(textoSeguro(stationName));
        const labelName = String(station.name || '').trim();
        const labelIsGeneric = /^posto de combust[ií]vel$/i.test(labelName);
        if (labelName && !labelIsGeneric && station.source !== 'openstreetmap') {
          const labelContent = document.createElement('span');
          labelContent.textContent = labelName;
          marker.bindTooltip(labelContent, {
            permanent: true,
            direction: 'auto',
            offset: [22, 0],
            className: 'fuel-name-label',
            opacity: 1
          });
          fuelNameMarkers.push(marker);
        }
        marker.on('click', () => {
          abrirPainel('fuelPanel');
          void abrirDetalhesPosto(station.id);
        });
        registrarPontoEditavel(marker, station).addTo(fuelStationLayer);
      }

    }

    /** postos — atualizar rotulos postos combustivel. */
    function atualizarRotulosPostosCombustivel() {
      if (!map) return;
      const mostrar = map.getZoom() >= 13;
      for (const marker of fuelNameMarkers) {
        if (mostrar) marker.openTooltip();
        else marker.closeTooltip();
      }
    }

    /** Monta a lista de postos de combustível. Operações: atualiza o conteúdo da tela, registra eventos. Elementos: #fuelStationList. */
    function renderFuelStationList() {
      const list = document.getElementById('fuelStationList');
      if (!list) return;
      list.replaceChildren();
      const center = map?.getCenter();
      const rows = [...fuelStations].sort((a, b) => {
        if (!center) return 0;
        return map.distance(center, L.latLng(a.location.latitude, a.location.longitude))
          - map.distance(center, L.latLng(b.location.latitude, b.location.longitude));
      });
      if (!rows.length) {
        const note = document.createElement('p');
        note.className = 'small';
        note.textContent = 'Nenhum posto próximo carregado da base própria. Confira também os pontos de referência no mapa.';
        list.append(note);
        return;
      }
      for (const station of rows) {
        const card = document.createElement('article');
        card.className = 'card';
        const title = document.createElement('strong');
        title.textContent = station.name || 'Posto de combustível';
        const detail = document.createElement('p');
        detail.className = 'small';
        const distanceKm = center ? map.distance(center, L.latLng(station.location.latitude, station.location.longitude)) / 1000 : null;
        const informacoesOSM = [
          station.osm_brand && 'Marca: ' + station.osm_brand,
          station.osm_operator && 'Operadora: ' + station.osm_operator,
          station.osm_address && 'Endereço: ' + station.osm_address,
          station.osm_phone && 'Telefone: ' + station.osm_phone,
          station.osm_opening_hours && 'Horário: ' + station.osm_opening_hours,
          station.osm_fuel_types && 'Combustíveis: ' + station.osm_fuel_types,
          station.osm_services && 'Serviços: ' + station.osm_services
        ].filter(Boolean);
        const distanciaTexto = distanceKm == null
          ? ''
          : 'A cerca de ' + distanceKm.toFixed(1).replace('.', ',') + ' km do centro do mapa.';
        detail.textContent = [
          station.source === 'openstreetmap' ? 'Dados importados do OpenStreetMap.' : 'Localização marcada pela administração.',
          ...informacoesOSM,
          distanciaTexto
        ].filter(Boolean).join(' · ');
        const button = document.createElement('button');
        button.className = 'btn secondary full';
        button.type = 'button';
        button.textContent = currentUser ? 'Ver detalhes e avaliações' : 'Ver detalhes e traçar rota';
        button.addEventListener('click', () => void abrirDetalhesPosto(station.id));
        card.append(title, detail, button);
        list.append(card);
      }
    }

    /* AVALIACOES E ASSOCIACOES */
/** avaliacoes e associacoes — abrir detalhes posto. Operações: pode exibir avisos, atualiza o conteúdo da tela, registra eventos. Elementos: #fuelStationDetail, #fuelStationList, #fuelRatingSummary. */
async function abrirDetalhesPosto(stationId) {
      const station = fuelStations.find(row => row.id === stationId);
      if (!station) {
        aviso('Este posto não está disponível na lista atual.', 'warn');
        return;
      }
      selectedFuelStationId = station.id;
      const detail = document.getElementById('fuelStationDetail');
      detail.hidden = false;
      const resumoPosto = [
        station.source === 'openstreetmap' ? 'Informações importadas do OpenStreetMap.' : 'Local marcado pela administração.',
        station.osm_brand && 'Marca: ' + station.osm_brand,
        station.osm_operator && 'Operadora: ' + station.osm_operator,
        station.osm_address && 'Endereço: ' + station.osm_address,
        station.osm_phone && 'Telefone: ' + station.osm_phone,
        station.osm_opening_hours && 'Horário: ' + station.osm_opening_hours,
        station.osm_fuel_types && 'Combustíveis: ' + station.osm_fuel_types,
        station.osm_services && 'Serviços: ' + station.osm_services
      ].filter(Boolean).join(' · ');
      detail.innerHTML = '<div class="card"><strong>' + textoSeguro(station.name || 'Posto de combustível') +
        '</strong><p class="small">' + textoSeguro(resumoPosto || 'O perfil empresarial ainda não foi preenchido.') + '</p><p id="fuelRatingSummary" class="fuel-rating">Carregando avaliações…</p><button class="btn full" type="button" id="fuelStationRouteButton">Traçar rota até aqui</button><button class="btn secondary full" type="button" onclick="voltarListaPostos()">Voltar à lista</button></div>' +
        '<div id="fuelReviewsList"></div>' +
        '<form id="fuelReviewForm" class="card">' +
        '<h3>Avaliar este posto</h3>' +
        '<div class="fuel-review-field"><label for="fuelReviewRating">Sua nota</label>' +
        '<select id="fuelReviewRating" required><option value="5">★★★★★ — Muito bom</option><option value="4">★★★★ — Bom</option><option value="3">★★★ — Regular</option><option value="2">★★ — Ruim</option><option value="1">★ — Muito ruim</option></select></div>' +
        '<div class="fuel-review-field"><label for="fuelReviewComment">Comentário (opcional)</label>' +
        '<textarea id="fuelReviewComment" maxlength="300" rows="3" placeholder="Compartilhe sua experiência com respeito."></textarea></div>' +
        '<p class="small fuel-review-hint">Uma avaliação por conta. Você pode editar sua nota depois.</p>' +
        '<button class="btn full" type="submit">Salvar avaliação</button><p id="fuelReviewStatus" class="small" aria-live="polite"></p></form>';
      globalThis.prePerfisGPS?.montar(detail.querySelector('.card'),station,{expandido:true});
      detail.querySelector('#fuelStationRouteButton')?.addEventListener('click', () => routeToFixedPoint(station.name || 'Posto de combustível', station.location.latitude, station.location.longitude));
      if (!currentUser) {
        document.getElementById('fuelStationList').hidden = true;
        detail.querySelector('#fuelReviewForm')?.remove();
        const rating = detail.querySelector('#fuelRatingSummary');
        if (rating) rating.textContent = 'Entre na sua conta para consultar e enviar avaliações.';
        return;
      }
      if (['master', 'admin'].includes(currentAdminRole)) {
        const editButton = document.createElement('button');
        editButton.className = 'btn secondary full';
        editButton.type = 'button';
        editButton.textContent = 'Editar e associar posto real';
        editButton.addEventListener('click', () => void editarAssociacaoPosto(station.id));
        detail.querySelector('.card')?.append(editButton);
      }
      document.getElementById('fuelStationList').hidden = true;
      try {
        const snapshot = await db.collection('fuel_station_reviews')
          .where('station_id', '==', station.id).limit(100).get();
        if (selectedFuelStationId !== station.id) return;
        const reviews = snapshot.docs.map(doc => doc.data());
        const average = reviews.length ? reviews.reduce((sum, row) => sum + Number(row.rating || 0), 0) / reviews.length : 0;
        document.getElementById('fuelRatingSummary').textContent = reviews.length
          ? '★ ' + average.toFixed(1).replace('.', ',') + ' de 5 · ' + reviews.length + (reviews.length === 1 ? ' avaliação' : ' avaliações')
          : 'Ainda sem avaliações';
        const reviewList = document.getElementById('fuelReviewsList');
        reviewList.replaceChildren();
        reviews.sort((a, b) => (b.updated_at?.toMillis?.() || 0) - (a.updated_at?.toMillis?.() || 0));
        for (const review of reviews) {
          const card = document.createElement('article');
          card.className = 'card';
          const score = document.createElement('strong');
          score.className = 'fuel-rating';
          score.textContent = '★'.repeat(Math.max(1, Math.min(5, Number(review.rating) || 1))) + ' · ' + Number(review.rating || 0) + '/5';
          card.append(score);
          if (review.comment) {
            const comment = document.createElement('p');
            comment.className = 'small';
            comment.textContent = review.comment;
            card.append(comment);
          }
          reviewList.append(card);
        }
        const ownRef = db.collection('fuel_station_reviews').doc(station.id + '_' + currentUser.uid);
        const own = await ownRef.get();
        if (own.exists && selectedFuelStationId === station.id) {
          document.getElementById('fuelReviewRating').value = String(own.data().rating || 5);
          document.getElementById('fuelReviewComment').value = own.data().comment || '';
        }
        document.getElementById('fuelReviewForm').addEventListener('submit', salvarAvaliacaoPosto);
      } catch (error) {
        document.getElementById('fuelRatingSummary').textContent = 'Avaliações indisponíveis no momento.';
        console.warn('Avaliações de postos indisponíveis:', error.code || error.message);
      }
    }

    /** avaliacoes e associacoes — salvar avaliacao posto. Operações: pode exibir avisos, atualiza o conteúdo da tela. Elementos: #fuelReviewStatus, #fuelReviewRating, #fuelReviewComment. */
    async function salvarAvaliacaoPosto(event) {
      event.preventDefault();
      const user = currentUser;
      const stationId = selectedFuelStationId;
      if (!user || !stationId) {
        aviso('Entre na conta para salvar uma avaliação.', 'warn');
        return;
      }
      const status = document.getElementById('fuelReviewStatus');
      const rating = Number(document.getElementById('fuelReviewRating').value);
      const comment = document.getElementById('fuelReviewComment').value.trim();
      if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length > 300) {
        status.textContent = 'Confira a nota e o limite de 300 caracteres.';
        return;
      }
      status.textContent = 'Salvando sua avaliação…';
      const ref = db.collection('fuel_station_reviews').doc(stationId + '_' + user.uid);
      try {
        const old = await ref.get();
        const record = {
          station_id: stationId,
          user_id: user.uid,
          rating,
          comment,
          updated_at: firebase.firestore.FieldValue.serverTimestamp()
        };
        if (!old.exists) record.created_at = firebase.firestore.FieldValue.serverTimestamp();
        await ref.set(record, {merge: true});
        status.textContent = 'Avaliação salva. Obrigado por ajudar outros motoristas.';
        await abrirDetalhesPosto(stationId);
      } catch (error) {
        status.textContent = 'Não foi possível salvar. Confira a conexão e as regras do Firestore.';
        console.warn('Falha ao salvar avaliação:', error.code || error.message);
      }
    }

    /** avaliacoes e associacoes — voltar lista postos. Elementos: #fuelStationDetail, #fuelStationList. */
    function voltarListaPostos() {
      document.getElementById('fuelStationDetail').hidden = true;
      document.getElementById('fuelStationList').hidden = false;
      selectedFuelStationId = null;
    }

    /** avaliacoes e associacoes — editar associacao posto. Operações: pode exibir avisos, atualiza o conteúdo da tela, registra eventos. Elementos: #fuelStationList, #fuelStationDetail. */
    async function editarAssociacaoPosto(stationId, masterMapEditUid = null, freshStation = null) {
      if (masterMapEditUid && (!masterPodeEditarMapa() || currentUser.uid !== masterMapEditUid)) return;
      if (!['master', 'admin'].includes(currentAdminRole) || !currentUser) {
        aviso('Acesso administrativo necessário.', 'error');
        return;
      }
      const station = freshStation || fuelStations.find(row => row.id === stationId);
      if (!station) {
        aviso('Este posto não está disponível na lista atual.', 'warn');
        return;
      }

      fuelStationEditManualPoint = null;
      selectedFuelStationId = station.id;
      const list = document.getElementById('fuelStationList');
      const detail = document.getElementById('fuelStationDetail');
      list.hidden = true;
      detail.hidden = false;
      detail.replaceChildren();

      const form = document.createElement('form');
      form.className = 'card admin-form';
      const heading = document.createElement('h3');
      heading.textContent = 'Editar e associar posto';
      const explanation = document.createElement('p');
      explanation.className = 'small';
      explanation.textContent = 'Escolha uma das duas ações. Para mesclar, associe um posto encontrado no mapa ou marque manualmente a posição real. A edição mantém o mesmo cadastro e preserva as avaliações.';
      const nameLabel = document.createElement('label');
      nameLabel.htmlFor = 'fuelAdminEditName';
      nameLabel.textContent = 'Nome que aparecerá no app';
      const nameInput = document.createElement('input');
      nameInput.id = 'fuelAdminEditName';
      nameInput.maxLength = 120;
      nameInput.required = true;
      nameInput.value = station.name || '';
      const cityInput = document.createElement('input'); cityInput.maxLength = 80; cityInput.value = station.city || ''; cityInput.id = 'fuelAdminEditCity';
      const stateInput = document.createElement('input'); stateInput.maxLength = 2; stateInput.value = station.state_code || ''; stateInput.id = 'fuelAdminEditState';
      const cityLabel = document.createElement('label'); cityLabel.htmlFor = cityInput.id; cityLabel.textContent = 'Cidade';
      const stateLabel = document.createElement('label'); stateLabel.htmlFor = stateInput.id; stateLabel.textContent = 'UF';

      const modeLabel = document.createElement('label');
      modeLabel.htmlFor = 'fuelAdminEditMode';
      modeLabel.textContent = 'O que deseja fazer?';
      const modeSelect = document.createElement('select');
      modeSelect.id = 'fuelAdminEditMode';
      const keepOption = document.createElement('option');
      keepOption.value = 'keep';
      keepOption.textContent = masterMapEditUid ? 'Manter a localização atual e editar os dados' : 'Manter a localização atual e editar somente o nome';
      const mergeOption = document.createElement('option');
      mergeOption.value = 'merge';
      mergeOption.textContent = 'Mesclar com o posto real e mover o marcador para ele';
      modeSelect.append(keepOption, mergeOption);

      const osmLabel = document.createElement('label');
      osmLabel.htmlFor = 'fuelAdminEditOsm';
      osmLabel.textContent = 'Posto real encontrado no mapa';
      const candidateSelect = document.createElement('select');
      candidateSelect.id = 'fuelAdminEditOsm';
      candidateSelect.disabled = true;
      const candidatePlaceholder = document.createElement('option');
      candidatePlaceholder.value = '';
      candidatePlaceholder.textContent = 'Carregando correspondências…';
      candidateSelect.append(candidatePlaceholder);

      const mapPick = document.createElement('button');
      mapPick.className = 'btn secondary full';
      mapPick.type = 'button';
      mapPick.textContent = 'Marcar manualmente a posição real no mapa';
      mapPick.addEventListener('click', () => {
        if ((masterMapEditUid && (!masterPodeEditarMapa() || currentUser.uid !== masterMapEditUid)) || !['master', 'admin'].includes(currentAdminRole)) {
          aviso('Acesso administrativo necessário.', 'error');
          return;
        }
        adminPinTarget = 'fuel-edit';
        fecharPaineis();
        aviso('Toque no mapa exatamente na posição do posto real.');
      });

      const preview = document.createElement('p');
      preview.id = 'fuelAdminEditPreview';
      preview.className = 'small';
      preview.setAttribute('aria-live', 'polite');
      preview.textContent = 'Buscando postos mapeados em até 350 m…';
      const status = document.createElement('p');
      status.className = 'small';
      status.setAttribute('aria-live', 'polite');
      const actions = document.createElement('div');
      actions.className = 'field-grid';
      const save = document.createElement('button');
      save.className = 'btn full';
      save.type = 'submit';
      save.textContent = masterMapEditUid ? 'Salvar alterações' : 'Salvar associação';
      save.disabled = true;
      const cancel = document.createElement('button');
      cancel.className = 'btn secondary full';
      cancel.type = 'button';
      cancel.textContent = 'Cancelar';
      cancel.addEventListener('click', () => {
        fuelStationEditManualPoint = null;
        void abrirDetalhesPosto(station.id);
      });
      actions.append(save, cancel);
      if (masterPodeEditarMapa()) {
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'btn danger full'; remove.textContent = 'Excluir este ponto';
        remove.addEventListener('click', async () => {
          remove.disabled = true;
          try { await excluirRegistroAdmin('fuel_stations', station.id, station.name || 'este posto'); }
          finally { remove.disabled = false; }
        });
        actions.append(remove);
      }
      form.append(
        heading, explanation, nameLabel, nameInput, ...(masterMapEditUid ? [cityLabel,cityInput,stateLabel,stateInput] : []), modeLabel, modeSelect,
        osmLabel, candidateSelect, mapPick, preview, status, actions
      );
      detail.append(form);

      let candidates = [];
      try {
        candidates = await buscarPostosOSMProximos(
          station.location.latitude,
          station.location.longitude,
          350
        );
        if (selectedFuelStationId !== station.id) return;
        candidateSelect.replaceChildren();
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = candidates.length
          ? 'Selecione o posto real correto'
          : 'Nenhuma correspondência retornada; marque no mapa';
        candidateSelect.append(placeholder);
        for (const candidate of candidates) {
          const info = metadadosPostoOSM(candidate.item);
          const option = document.createElement('option');
          option.value = String(candidate.item.type) + '_' + String(candidate.item.id);
          const label = info.name || info.data.osm_brand || info.data.osm_operator || 'Posto mapeado';
          option.textContent = label + ' · ' + Math.round(candidate.distance) + ' m · ' +
            String(candidate.item.type) + '/' + String(candidate.item.id);
          candidateSelect.append(option);
        }
        preview.textContent = candidates.length
          ? 'Escolha a correspondência correta. A outra opção mantém o marcador onde está.'
          : 'Não encontrei postos mapeados em até 350 m. Você pode marcar a posição real no mapa.';
      } catch (error) {
        candidateSelect.replaceChildren();
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Busca externa indisponível; marque no mapa';
        candidateSelect.append(placeholder);
        preview.textContent = 'Não consegui consultar o mapa. A opção de marcar manualmente a posição real continua disponível.';
        console.warn('Consulta de postos para edição indisponível:', error.code || error.message);
      }
      save.disabled = false;

      /** avaliacoes e associacoes — selected candidate. */
      const selectedCandidate = () => candidates.find(row =>
        String(row.item.type) + '_' + String(row.item.id) === candidateSelect.value
      );
      /** avaliacoes e associacoes — update preview. Operações: atualiza o conteúdo da tela. */
      const updatePreview = () => {
        const candidate = selectedCandidate();
        if (modeSelect.value === 'keep') {
          preview.textContent = masterMapEditUid ? 'A localização atual será mantida; os dados informados serão atualizados.' : 'A localização atual será mantida; somente o nome será alterado.';
          return;
        }
        if (candidate) {
          const info = metadadosPostoOSM(candidate.item);
          if (info.name) nameInput.value = info.name;
          preview.textContent = [
            'Correspondência selecionada: ' + (info.name || 'Posto mapeado'),
            'Distância: ' + Math.round(candidate.distance) + ' m',
            info.data.osm_brand && 'Marca: ' + info.data.osm_brand,
            info.data.osm_address && 'Endereço: ' + info.data.osm_address,
            info.data.osm_fuel_types && 'Combustíveis: ' + info.data.osm_fuel_types,
            info.data.osm_services && 'Serviços: ' + info.data.osm_services
          ].filter(Boolean).join(' · ');
          return;
        }
        if (fuelStationEditManualPoint?.stationId === station.id) {
          preview.textContent = 'Ponto real marcado no mapa. O marcador atual será movido para essa posição.';
          return;
        }
        preview.textContent = 'Escolha o posto real encontrado ou marque sua posição no mapa para mover o marcador.';
      };
      modeSelect.addEventListener('change', () => {
        candidateSelect.disabled = modeSelect.value !== 'merge' || candidates.length === 0;
        updatePreview();
      });
      candidateSelect.addEventListener('change', updatePreview);
      modeSelect.dispatchEvent(new Event('change'));

      form.addEventListener('submit', async event => {
        event.preventDefault();
        if ((masterMapEditUid && (!masterPodeEditarMapa() || currentUser.uid !== masterMapEditUid)) || !['master', 'admin'].includes(currentAdminRole) || !currentUser) {
          status.textContent = 'Acesso administrativo necessário.';
          return;
        }
        const name = nameInput.value.trim().slice(0, 120);
        if (!name) {
          status.textContent = 'Informe o nome que deve aparecer no app.';
          return;
        }
        const candidate = modeSelect.value === 'merge' ? selectedCandidate() : null;
        const point = fuelStationEditManualPoint?.stationId === station.id
          ? fuelStationEditManualPoint
          : null;
        if (modeSelect.value === 'merge' && !candidate && !point) {
          status.textContent = 'Para mesclar, selecione o posto real encontrado ou marque a posição real no mapa.';
          return;
        }
        const moving = modeSelect.value === 'merge';
        const confirmText = candidate
          ? 'Associar “' + name + '” ao posto real do mapa a ' + Math.round(candidate.distance) +
            ' m e mover o marcador para lá? O cadastro e as avaliações serão preservados.'
          : point
            ? 'Mover o marcador para o ponto real marcado no mapa? O cadastro e as avaliações serão preservados.'
            : masterMapEditUid ? 'Manter a localização atual e salvar os dados editados?' : 'Manter a localização atual e alterar somente o nome para “' + name + '”?';
        if (!window.confirm(confirmText)) return;

        save.disabled = true;
        status.textContent = 'Salvando alterações…';
        try {
          const update = {
            name,
            verification_status: 'verified',
            updated_at: firebase.firestore.FieldValue.serverTimestamp()
          };
          if (candidate) {
            const osm = metadadosPostoOSM(candidate.item);
            update.location = new firebase.firestore.GeoPoint(candidate.lat, candidate.lng);
            Object.assign(update, osm.data);
          } else if (point && moving) {
            update.location = new firebase.firestore.GeoPoint(point.lat, point.lng);
          }
          if (masterMapEditUid) {
            const role = await db.collection('admin_users').doc(masterMapEditUid).get({source:'server'});
            if (!masterPodeEditarMapa() || currentUser.uid !== masterMapEditUid || role.data()?.role !== 'master') throw new Error('Acesso master necessário');
            update.city = cityInput.value.trim();
            update.state_code = stateInput.value.trim().toUpperCase();
            await db.collection('fuel_stations').doc(station.id).update(update);
          } else await db.collection('fuel_stations').doc(station.id).set(update, {merge: true});
          fuelStationEditManualPoint = null;
          status.textContent = moving
            ? 'Posto associado; o marcador foi movido e as avaliações foram preservadas.'
            : masterMapEditUid ? 'Dados atualizados; a localização atual foi mantida.' : 'Nome atualizado; a localização atual foi mantida.';
          await carregarPostosCombustivel();
          await abrirDetalhesPosto(station.id);
        } catch (error) {
          status.textContent = 'Não foi possível salvar. Confira a conexão e as regras do Firestore.';
          console.warn('Falha ao editar posto:', error.code || error.message);
        } finally {
          save.disabled = false;
        }
      });
    }

    const CHAVE_PAINEL_ATIVO = 'gpsActivePanelSession';
    const TEMPO_RETORNO_PAINEL_MS = 5 * 60 * 1000;

    /* PAINEIS E LUGARES */
/** paineis e lugares — salvar painel ativo. Operações: grava dados locais. */
function salvarPainelAtivo() {
      const painelAtivo = document.body.classList.contains('panel-open')
        ? [...document.querySelectorAll('.panel')].find(painel => painel.style.display === 'block')
        : null;
      try {
        if (!painelAtivo || painelAtivo.id === 'catalogPointEditPanel') {
          localStorage.removeItem(CHAVE_PAINEL_ATIVO);
          return;
        }
        localStorage.setItem(CHAVE_PAINEL_ATIVO, JSON.stringify({
          id: painelAtivo.id,
          salvoEm: Date.now()
        }));
      } catch (error) {
        console.warn('Não foi possível manter a seção ativa:', error);
      }
    }

    /** paineis e lugares — restaurar painel ativo. Operações: lê dados locais. */
    function restaurarPainelAtivo(user) {
      try {
        const salvo = JSON.parse(localStorage.getItem(CHAVE_PAINEL_ATIVO) || 'null');
        const idade = Date.now() - Number(salvo?.salvoEm);
        if (!salvo || !Number.isFinite(idade) || idade < 0 || idade > TEMPO_RETORNO_PAINEL_MS) {
          localStorage.removeItem(CHAVE_PAINEL_ATIVO);
          return;
        }
        const painel = document.getElementById(salvo.id);
        if (!painel?.classList.contains('panel')) {
          localStorage.removeItem(CHAVE_PAINEL_ATIVO);
          return;
        }
        if (salvo.id === 'catalogPointEditPanel' || (salvo.id === 'adminPanel' && (!user || !temAcessoAoPainelAdmin()))) {
          localStorage.removeItem(CHAVE_PAINEL_ATIVO);
          return;
        }
        abrirPainel(salvo.id);
      } catch (error) {
        console.warn('Não foi possível restaurar a seção anterior:', error);
        localStorage.removeItem(CHAVE_PAINEL_ATIVO);
      }
    }

    /** paineis e lugares — tem acesso ao painel admin. */
    function temAcessoAoPainelAdmin() {
      return !!currentUser && currentAdminUid === currentUser.uid && ['admin', 'master'].includes(currentAdminRole);
    }

    /** paineis e lugares — abrir painel. Elementos: #adminPanel, #menu, #panelBackdrop. */
    function abrirPainel(id, navButton = null, registrarHistorico = true) {
      if (id === 'catalogPointEditPanel' && (!masterPodeEditarMapa() || !document.getElementById(id)?.firstElementChild)) return;
      if (id === 'adminPanel' && !temAcessoAoPainelAdmin()) {
        if (document.getElementById('adminPanel')?.classList.contains('is-active')) fecharPaineis(true);
        return;
      }
      limparDestaqueRegistroAdmin();
      if (registrarHistorico && !(history.state?.gpsView === 'panel' && history.state?.panelId === id)) {
        history.pushState({...(history.state || {}), gpsApp:true, gpsView:'panel', panelId:id}, '', location.href);
      }
      document.querySelectorAll('.bottom-nav button').forEach(botao => botao.classList.remove('active'));
      if (navButton) navButton.classList.add('active');
      document.getElementById('menu').classList.remove('open');
      document.getElementById('panelBackdrop').classList.add('open');
      document.body.classList.add('panel-open');

      document.querySelectorAll('.panel').forEach(painel => {
        painel.style.display = 'none';
        painel.classList.remove('is-active');
      });

      const painelAtivo = document.getElementById(id);
      painelAtivo.classList.add('is-active');
      painelAtivo.style.display = 'block';
      painelAtivo.scrollTop = 0;
      salvarPainelAtivo();
      if (id === 'adminPanel') {
        abrirSecaoAdmin('home');
        atualizarAcoesRascunhoTrecho();
        atualizarResumoPontosAdminPendentes();
      }

      if (id === 'roadAlertPanel') renderOfficialRoadAlerts();
      if (id === 'mapLegendPanel') renderizarLegendaMapa();
      if (id === 'historyPanel') mostrarHistorico();
      if (id === 'accountPanel') { atualizarConta(); void carregarPreferenciaWhatsAppBusiness(); }
      if (id === 'truckPanel') carregarPerfilCaminhao();
      if (id === 'settingsPanel') carregarPreferenciasAlertas();
      if (id === 'savedPanel') carregarLugaresSalvos();
      if (id === 'fuelPanel') {
        document.getElementById('fuelStationDetail').hidden = true;
        document.getElementById('fuelStationList').hidden = false;
        renderFuelStationList();
        void carregarPostosCombustivel(true);
      }
      if (id === 'policePanel') void carregarBasesPoliciais();
    }

    /** paineis e lugares — distancia bases policiais metros. */
    function distanciaBasesPoliciaisMetros(a, b) {
      const rad = Math.PI / 180;
      const dLat = (b[0] - a[0]) * rad;
      const dLng = (b[1] - a[1]) * rad;
      const lat1 = a[0] * rad;
      const lat2 = b[0] * rad;
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
      return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
    }

    /** paineis e lugares — mudar pagina bases policiais. */
    function mudarPaginaBasesPoliciais(delta) {
      policeBasePage += delta;
      renderizarBasesPoliciais();
    }

    /** paineis e lugares — renderizar bases policiais. Operações: atualiza o conteúdo da tela, registra eventos. Elementos: #policeBaseStatus, #policeBaseList, #policeBasePagination. */
    function renderizarBasesPoliciais() {
      const status = document.getElementById('policeBaseStatus');
      const list = document.getElementById('policeBaseList');
      const pagination = document.getElementById('policeBasePagination');
      const rows = policeBaseRows
        .filter(row => ['official', 'verified', 'admin_verified', 'mapped'].includes(String(row.verification_status || '').toLowerCase()))
        .map(row => ({row, point:restrictionCoordinates(row)}))
        .filter(item => item.point && item.point.every(Number.isFinite))
        .map(item => ({...item, distance:policeBaseCenter ? distanciaBasesPoliciaisMetros(policeBaseCenter, item.point) : null}))
        .sort((a,b) => policeBaseCenter
          ? a.distance - b.distance || String(a.row.name || '').localeCompare(String(b.row.name || ''), 'pt-BR')
          : String(a.row.name || '').localeCompare(String(b.row.name || ''), 'pt-BR'));

      list.replaceChildren();
      if (!rows.length) {
        status.textContent = officialRoadError
          ? 'Não foi possível carregar as bases agora. Confira a conexão e tente atualizar.'
          : 'Nenhuma base policial cadastrada e verificada pela equipe ainda.';
        pagination.hidden = true;
        return;
      }

      const totalPages = Math.ceil(rows.length / POLICE_BASE_PAGE_SIZE);
      policeBasePage = Math.max(1, Math.min(policeBasePage, totalPages));
      const start = (policeBasePage - 1) * POLICE_BASE_PAGE_SIZE;
      const pageRows = rows.slice(start, start + POLICE_BASE_PAGE_SIZE);
      status.textContent = policeBaseCenter
        ? rows.length + ' bases cadastradas · ordenadas pela distância da sua localização.'
        : rows.length + ' bases cadastradas · localização indisponível; lista em ordem alfabética.';

      for (const {row, point, distance} of pageRows) {
        const card = document.createElement('article');
        card.className = 'card police-base-card';
        const title = document.createElement('strong');
        title.textContent = row.name || 'Base policial cadastrada';
        const detail = document.createElement('p');
        detail.className = 'small';
        detail.textContent = [row.road_name, row.km != null && String(row.km).trim() !== '' ? 'KM ' + row.km : '', row.city, row.state_code, row.description]
          .filter(Boolean).join(' · ') || 'Localização cadastrada pela equipe';
        card.append(title, detail);
        if (Number.isFinite(distance)) {
          const distanceText = document.createElement('p');
          distanceText.className = 'small police-base-distance';
          distanceText.textContent = formatarDistancia(distance);
          card.append(distanceText);
        }
        const routeButton = document.createElement('button');
        routeButton.className = 'btn secondary full';
        routeButton.type = 'button';
        routeButton.textContent = 'Traçar rota até esta base';
        routeButton.addEventListener('click', () => routeToFixedPoint(row.name || 'Base policial', point[0], point[1]));
        card.append(routeButton);
        list.append(card);
      }

      pagination.hidden = totalPages <= 1;
      document.getElementById('policeBasePrevious').disabled = policeBasePage <= 1;
      document.getElementById('policeBaseNext').disabled = policeBasePage >= totalPages;
      document.getElementById('policeBasePageStatus').textContent = 'Página ' + policeBasePage + ' de ' + totalPages;
    }

    /** paineis e lugares — carregar bases policiais. Operações: atualiza o conteúdo da tela. Elementos: #policeBaseStatus. */
    function carregarBasesPoliciais() {
      const status = document.getElementById('policeBaseStatus');
      status.textContent = 'Buscando sua localização para ordenar as bases…';
      policeBaseCenter = null;
      policeBasePage = 1;
      if (!navigator.geolocation) {
        renderizarBasesPoliciais();
        return;
      }
      navigator.geolocation.getCurrentPosition(
        position => {
          policeBaseCenter = [Number(position.coords.latitude), Number(position.coords.longitude)];
          renderizarBasesPoliciais();
        },
        error => {
          console.warn('Não foi possível obter a localização para ordenar as bases:', error.code || error.message);
          renderizarBasesPoliciais();
        },
        {enableHighAccuracy:true, maximumAge:60000, timeout:12000}
      );
    }

    /** paineis e lugares — fechar paineis. Elementos: #panelBackdrop. */
    function fecharPaineis(peloHistorico = false) {
      document.getElementById('panelBackdrop').classList.remove('open');
      document.body.classList.remove('panel-open');
      try { localStorage.removeItem(CHAVE_PAINEL_ATIVO); } catch {}

      document.querySelectorAll('.panel').forEach(painel => {
        painel.style.display = 'none';
        painel.classList.remove('is-active');
      });
      if (!peloHistorico && history.state?.gpsView === 'adminSubpage') history.go(-2);
      else if (!peloHistorico && history.state?.gpsView === 'panel') history.back();
    }

    /** paineis e lugares — ir para mapa. */
    function irParaMapa(botao) {
      fecharPaineis();
      document.querySelectorAll('.bottom-nav button').forEach(item => item.classList.remove('active'));
      if (botao) botao.classList.add('active');
      map?.invalidateSize();
    }

    /** paineis e lugares — obter lugares salvos. Operações: lê dados locais. */
    function obterLugaresSalvos() {
      try {
        return JSON.parse(localStorage.getItem('gpsSavedPlaces') || '{}');
      } catch {
        return {};
      }
    }

    /** paineis e lugares — carregar lugares salvos. Elementos: #savedHomeInput, #savedWorkInput, #workShortcut. */
    function carregarLugaresSalvos() {
      const lugares = obterLugaresSalvos();
      document.getElementById('savedHomeInput').value = lugares.home || '';
      document.getElementById('savedWorkInput').value = lugares.work || '';
      document.getElementById('workShortcut').hidden = !lugares.work;
      renderizarLugaresSalvos();
    }

    /** paineis e lugares — renderizar lugares salvos. Operações: atualiza o conteúdo da tela, registra eventos. Elementos: #savedPlacesList. */
    function renderizarLugaresSalvos() {
      const lugares = obterLugaresSalvos();
      const lista = document.getElementById('savedPlacesList');
      lista.replaceChildren();
      for (const [tipo, nome] of [['home', 'Casa'], ['work', 'Trabalho']]) {
        if (!lugares[tipo]) continue;
        const card = document.createElement('article');
        card.className = 'card';
        const titulo = document.createElement('strong');
        titulo.textContent = nome;
        const endereco = document.createElement('p');
        endereco.className = 'small';
        endereco.textContent = lugares[tipo];
        const acoes = document.createElement('div');
        acoes.className = 'saved-place-actions';
        const usar = document.createElement('button');
        usar.className = 'btn';
        usar.type = 'button';
        usar.textContent = 'Traçar rota';
        usar.addEventListener('click', () => routeToSavedPlace(tipo));
        const remover = document.createElement('button');
        remover.className = 'btn secondary';
        remover.type = 'button';
        remover.textContent = 'Remover';
        remover.addEventListener('click', () => removerLugar(tipo));
        acoes.append(usar, remover);
        card.append(titulo, endereco, acoes);
        lista.append(card);
      }
      if (!lista.childElementCount) {
        const vazio = document.createElement('p');
        vazio.className = 'small';
        vazio.textContent = 'Você ainda não salvou Casa ou Trabalho.';
        lista.append(vazio);
      }
    }

    /** paineis e lugares — salvar lugar. Operações: pode exibir avisos, grava dados locais. */
    function salvarLugar(tipo) {
      const campo = document.getElementById(tipo === 'home' ? 'savedHomeInput' : 'savedWorkInput');
      const endereco = campo.value.trim();
      if (!endereco) return aviso('Informe um endereço ou cidade para salvar.', 'warn');
      const lugares = obterLugaresSalvos();
      lugares[tipo] = endereco;
      localStorage.setItem('gpsSavedPlaces', JSON.stringify(lugares));
      carregarLugaresSalvos();
      aviso((tipo === 'home' ? 'Casa' : 'Trabalho') + ' salvo neste aparelho.');
    }

    /** paineis e lugares — remover lugar. Operações: grava dados locais, pode exibir avisos. */
    function removerLugar(tipo) {
      const lugares = obterLugaresSalvos();
      delete lugares[tipo];
      localStorage.setItem('gpsSavedPlaces', JSON.stringify(lugares));
      carregarLugaresSalvos();
      aviso('Lugar removido.');
    }

    /** Usa o ponto fixo como destino. Operações: pode exibir avisos, grava dados locais. Elementos: #originInput, #destinationInput, #destinationSuggestions. */
    async function routeToFixedPoint(name, latitude, longitude) {
      if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) return aviso('A localização deste ponto está incompleta.', 'error');
      if (document.body.classList.contains('navigation-mode')) {
        if (!window.confirm('Deseja encerrar a rota atual e traçar uma nova rota até este ponto?')) return;
        encerrarViagem(true);
      }
      if (!navigator.geolocation) return aviso('Ative a localização para traçar a rota a partir de onde você está.', 'error');
      aviso('Obtendo sua localização para traçar a rota…');
      navigator.geolocation.getCurrentPosition(async position => {
        const origin = [position.coords.latitude, position.coords.longitude];
        try { localStorage.setItem('gpsLastOrigin', JSON.stringify(origin)); } catch {}
        document.getElementById('originInput').value = 'Meu local';
        sincronizarBotaoLimparCampo(document.getElementById('originInput'));
        limparDestinoPesquisa();
        document.getElementById('destinationInput').value = name;
        selectedRoutePointCoordinates.clear();
        selectedRoutePointCoordinates.set('destinationInput', [Number(latitude), Number(longitude)]);
        sincronizarBotaoLimparDestino();
        document.getElementById('destinationSuggestions').classList.remove('open');
        cancelarSugestoesDeParadas();
        document.getElementById('stopsContainer').replaceChildren();
        selectedFixedRouteDestination = {name, coordinates:[Number(latitude), Number(longitude)]};
        expandirBuscaDeRota(); irParaMapa(document.querySelector('.bottom-nav button')); mapFollowEnabled = false;
        await calcularRota();
      }, error => avisoLocalizacaoComAcao(error), opcoesGps);
    }

    /** Usa o lugar salvo como destino. Operações: pode exibir avisos. Elementos: #destinationInput, #destinationSuggestions, #originInput. */
    function routeToSavedPlace(tipo) {
      const endereco = obterLugaresSalvos()[tipo];
      if (!endereco) return aviso('Salve esse endereço primeiro.', 'warn');
      expandirBuscaDeRota();
      limparDestinoPesquisa();
      document.getElementById('destinationInput').value = endereco;
      selectedRoutePointCoordinates.delete('destinationInput');
      selectedFixedRouteDestination = null;
      sincronizarBotaoLimparDestino();
      document.getElementById('destinationSuggestions').classList.remove('open');
      irParaMapa(document.querySelector('.bottom-nav button'));
      if (!document.getElementById('originInput').value.trim()) usarLocalizacaoAtual();
      aviso('Destino definido. Confira a origem e toque em Traçar rotas.');
    }

    /** paineis e lugares — compartilhar rota. Operações: pode exibir avisos. Elementos: #originInput, #destinationInput. */
    function compartilharRota() {
      const origem = document.getElementById('originInput').value.trim();
      const destino = document.getElementById('destinationInput').value.trim();
      if (!origem && !destino) return aviso('Informe um destino antes de compartilhar.', 'warn');
      const parametros = new URLSearchParams();
      if (origem) parametros.set('origem', origem);
      if (destino) parametros.set('destino', destino);
      const url = `${location.origin}${location.pathname}?${parametros.toString()}`;
      const texto = `${origem || 'Minha localização'} → ${destino || 'rota do GPS Caminhoneiro Seguro'}`;
      if (navigator.share) {
        navigator.share({title: 'Rota do GPS Caminhoneiro Seguro', text: texto, url})
          .catch(error => { if (error.name !== 'AbortError') aviso('Não foi possível compartilhar a rota.', 'error'); });
        return;
      }
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url)
          .then(() => aviso('Link da rota copiado para compartilhar.'))
          .catch(() => aviso('Não foi possível copiar o link da rota.', 'error'));
        return;
      }
      aviso('Este navegador não oferece compartilhamento ou cópia automática.', 'warn');
    }

    /** paineis e lugares — instalar aplicativo. Operações: pode exibir avisos. */
    async function instalarAplicativo() {
      if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
        aviso('O aplicativo já está instalado neste aparelho.');
        return;
      }
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const escolha = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (escolha.outcome === 'accepted') aviso('Instalação iniciada.');
        return;
      }
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      aviso(ios
        ? 'No Safari, toque em Compartilhar e depois em Adicionar à Tela de Início.'
        : 'Abra o menu do navegador e escolha Instalar aplicativo ou Adicionar à tela inicial.', 'ok');
    }

    /** paineis e lugares — registrar pwa. */
    function registrarPwa() {
      if (!('serviceWorker' in navigator)) return;
      navigator.serviceWorker.register('./service-worker.js', {updateViaCache: 'none'})
        .then(registration => registration.update())
        .catch(error => console.warn('Não foi possível atualizar o modo instalável:', error));
    }

    /* BUSCA DE DESTINO */
/** busca de destino — normalizar texto de busca. */
function normalizarTextoDeBusca(valor) {
      return String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }

    /** busca de destino — normalizar termo de ponto. */
    function normalizarTermoDePonto(termo) {
      const limpo = normalizarTextoDeBusca(termo).replace(/[^a-z0-9]/g, '');
      if (['poco', 'posto', 'postos'].includes(limpo)) return 'posto';
      if (limpo.endsWith('s') && limpo.length > 4) return limpo.slice(0, -1);
      return limpo;
    }

    /** busca de destino — termo de busca aproximado. */
    function termoDeBuscaAproximado(termo, palavra) {
      if (palavra === termo || (termo.length >= 3 && palavra.includes(termo))) return true;
      if (termo.length < 4 || palavra.length < 4 || Math.abs(termo.length - palavra.length) > 1) return false;
      let linha = Array.from({length:palavra.length + 1}, (_, indice) => indice);
      for (let i = 1; i <= termo.length; i++) {
        const proxima = [i];
        for (let j = 1; j <= palavra.length; j++) {
          proxima[j] = Math.min(proxima[j-1] + 1, linha[j] + 1, linha[j-1] + (termo[i-1] === palavra[j-1] ? 0 : 1));
        }
        linha = proxima;
      }
      return linha[palavra.length] <= 1;
    }

    /** busca de destino — prioridade da sugestao. */
    function prioridadeDaSugestao(consulta, item) {
      /** busca de destino — normalizar. */
      const normalizar = valor => normalizarTextoDeBusca(valor).replace(/[,–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
      const busca = normalizar(consulta);
      const nome = normalizar(item.nomeBusca || item.name);
      const local = normalizar(item.regiaoBusca);
      if (nome === busca || (local && `${nome} ${local}` === busca)) {
        return ['Município', 'Cidade'].includes(item.type) ? 0 : 1;
      }
      if (nome.startsWith(busca)) return 2;
      // Prefer every requested name token over a match on only the first word (e.g. PRF Paranaíba).
      /** busca de destino — tokens. */
      const tokens = valor => valor.split(/[^a-z0-9]+/).filter(p => p && !['de','do','da','dos','das','em','no','na','nos','nas','e','para'].includes(p));
      const pedidos = tokens(busca);
      const nomeTokens = new Set(tokens(nome));
      if (pedidos.length > 1 && pedidos.every(p => nomeTokens.has(p))) return 2;
      if (nome.includes(busca)) return 3;
      const detalhes = tokens(normalizar([item.detail, item.regiaoBusca].filter(Boolean).join(' ')));
      if (pedidos.length && pedidos.every(p => [...nomeTokens, ...detalhes].some(w => w.includes(p)))) return 4;
      return 5;
    }

    /** busca de destino — buscar pontos cadastrados. */
    function buscarPontosCadastrados(consulta, incluirInfraestrutura) {
      const termos = normalizarTextoDeBusca(consulta).split(/\s+/).map(normalizarTermoDePonto).filter(termo => termo && !['de','do','da','dos','das','em','no','na','nos','nas','e','para'].includes(termo));
      if (!termos.length) return [];
      const aprovados = new Set(['official', 'verified', 'admin_verified']);
      const tiposServico = {
        restaurant:'Restaurante', snack_bar:'Lanchonete', cabana:'Cabana', dealership:'Concessionária',
        tire_shop:'Borracharia', truck_workshop:'Oficina mecânica', auto_electrician:'Autoelétrico',
        truck_accessories:'Acessórios', road_support_base:'Base de apoio', truck_gate:'Portaria de carga ou descarga', parking:'Estacionamento', weigh_station:'Balança fixa'
      };
      const icones = {
        'Base policial':'local_police', 'Posto de combustível':'local_gas_station', Pedágio:'toll', Viaduto:'alt_route',
        Radar:'speed_camera', 'Lombada':'speed_bump', Restrição:'truck_prohibited', Restaurante:'restaurant',
        Lanchonete:'fastfood', Cabana:'cabin', Concessionária:'store', Borracharia:'tire_repair',
        'Oficina mecânica':'handyman', Autoelétrico:'electrical_services', Acessórios:'shopping_bag',
        'Base de apoio':'support', Estacionamento:'local_parking', 'Balança fixa':'weigh_scale'
      };
      const resultados = [];
      const vistos = new Set();
      /** busca de destino — adicionar. */
      const adicionar = (row, tipo, ponto, titulo = '') => {
        if (!incluirInfraestrutura && ['Radar', 'Pedágio', 'Viaduto', 'Balança fixa'].includes(tipo)) return;
        if (!row || !aprovados.has(String(row.verification_status || '').toLowerCase()) || !ponto?.every(Number.isFinite)) return;
        const nome = String(titulo || row.name || row.road_name || tipo).trim();
        if (!nome) return;
        const localidade = row.city || row.location?.city || row.address?.city || row.locality || row.municipality;
        const uf = row.state_code || row.location?.state_code || row.address?.state_code || row.state;
        const detalhe = [tipo, row.road_name, row.km && 'KM ' + row.km, localidade, uf, row.description]
          .filter(Boolean).join(' · ');
        const textoBusca = normalizarTextoDeBusca([nome, detalhe, row.record_type, row.alert_type, row.hazard_type].filter(Boolean).join(' '));
        const palavrasBusca = textoBusca.split(/[^a-z0-9]+/).map(normalizarTermoDePonto).filter(Boolean);
        const tipoEhPosto = tipo === 'Posto de combustível' || String(row.record_type || '').toLowerCase() === 'fuel_station';
        if (!termos.every(termo => (termo === 'posto' && tipoEhPosto) || palavrasBusca.some(palavra => termoDeBuscaAproximado(termo, palavra)))) return;
        const coordenadaKey = ponto.map(valor => Number(valor).toFixed(4)).join(',');
        const chave = `${tipo}:${row.id || `${normalizarTextoDeBusca(nome)}:${coordenadaKey}`}`;
        if (vistos.has(chave)) return;
        vistos.add(chave);
        const nomeNormalizado = normalizarTextoDeBusca(nome);
        const cidadeNormalizada = normalizarTextoDeBusca(localidade);
        const termosNome = termos.filter(termo => nomeNormalizado.split(/[^a-z0-9]+/).some(palavra => normalizarTermoDePonto(palavra).includes(termo))).length;
        const termosCidade = termos.filter(termo => cidadeNormalizada.split(/[^a-z0-9]+/).some(palavra => normalizarTermoDePonto(palavra).includes(termo))).length;
        const pontuacao = termosNome + termosCidade === termos.length ? 0 : termosNome + termosCidade > 0 ? 1 : 2;
        resultados.push({name:nome, value:[nome,localidade,uf].filter(Boolean).join(' — '), type:tipo, detail:detalhe, coordinates:ponto.map(Number), icon:icones[tipo] || 'place', score:pontuacao});
      };

      for (const row of policeBaseRows) adicionar(row, 'Base policial', restrictionCoordinates(row));
      for (const row of combinarPedagios(pedagiosAnttDisponiveis)) adicionar(row, 'Pedágio', restrictionCoordinates(row));
      for (const row of fixedRoadAlertRows) {
        const radar = tipoAlertaFixo(row) === 'radar';
        if (!radar && tipoAlertaFixo(row) !== 'speed_bump') continue;
        if ((row.valid_from && Date.parse(row.valid_from) > Date.now()) || (row.valid_until && Date.parse(row.valid_until) <= Date.now())) continue;
        adicionar(row, radar ? 'Radar' : 'Lombada', restrictionCoordinates(row));
      }
      for (const row of roadsidePlaceRows) {
        const tipo = tiposServico[String(row.record_type || '').toLowerCase()];
        if (tipo) adicionar(row, tipo, restrictionCoordinates(row));
      }
      for (const row of officialRoadRows) adicionar(row, 'Restrição', restrictionCoordinates(row), row.name || row.road_name || row.description || 'Restrição rodoviária');
      for (const row of clearanceRows) adicionar(row, 'Viaduto', [Number(row.latitude), Number(row.longitude)]);
      for (const row of fuelStations) {
        const ponto = [Number(row.location?.latitude), Number(row.location?.longitude)];
        adicionar(row, 'Posto de combustível', ponto);
      }
      return resultados.sort((a,b) => prioridadeDaSugestao(consulta, a) - prioridadeDaSugestao(consulta, b)
        || a.score - b.score || a.name.localeCompare(b.name, 'pt-BR')).slice(0, 6);
    }

    let catalogoMunicipios;

    /** busca de destino — carregar catalogo municipios. Operações: faz uma consulta de rede. Caminhos: ./dados/municipios.json. */
    function carregarCatalogoMunicipios() {
      catalogoMunicipios ??= fetch('./dados/municipios.json', {signal: AbortSignal.timeout(4000)})
        .then(resposta => {
          if (!resposta.ok) throw new Error('Catálogo de municípios indisponível');
          return resposta.json();
        })
        .then(municipios => municipios.map(item => ({...item, busca: normalizarTextoDeBusca(item.nome)})))
        .catch(() => {
          catalogoMunicipios = undefined;
          return [];
        });
      return catalogoMunicipios;
    }

    /** busca de destino — buscar municipios. */
    async function buscarMunicipios(consulta) {
      const termos = normalizarTextoDeBusca(consulta).replace(/[,–—]/g, ' ').split(/\s+/);
      const catalogo = await carregarCatalogoMunicipios();
      const exatos = [];
      const prefixos = [];
      for (const municipio of catalogo) {
        const {busca, uf} = municipio;
        const comUf = termos.length > 1 && termos.at(-1) === uf.toLowerCase();
        const nome = (comUf ? termos.slice(0, -1) : termos).join(' ');
        if (busca === nome) exatos.push(municipio);
        else if (busca.startsWith(nome)) prefixos.push(municipio);
      }
      return [...exatos, ...prefixos].slice(0, 6);
    }

    let marcadorDestinoPesquisa = null;
    let sequenciaDestinoPesquisa = 0;

    /** busca de destino — limpar destino pesquisa. */
    function limparDestinoPesquisa() {
      sequenciaDestinoPesquisa++;
      if (marcadorDestinoPesquisa && map?.hasLayer(marcadorDestinoPesquisa)) map.removeLayer(marcadorDestinoPesquisa);
      marcadorDestinoPesquisa = null;
    }

    /** busca de destino — zoom destino pesquisa. */
    function zoomDestinoPesquisa(tipo) {
      return ['Município','Cidade'].includes(tipo) ? 12 : 16;
    }

    /** busca de destino — mostrar destino pesquisa. Operações: atualiza o conteúdo da tela, ajusta a área visível do mapa, pode exibir avisos. */
    async function mostrarDestinoPesquisa(item, campo) {
      limparDestinoPesquisa();
      if (!map || document.body.classList.contains('navigation-mode')) return;
      const token = sequenciaDestinoPesquisa;
      const texto = campo.value;
      /** busca de destino — ainda valido. */
      const aindaValido = () => token === sequenciaDestinoPesquisa && campo.value === texto &&
        !document.body.classList.contains('navigation-mode');
      try {
        const coords = item.coordinates || lerCoordenadas(texto) || await buscarEndereco(texto, 'destination');
        if (!aindaValido()) return;
        const ponto = pontoParaCampoAdmin(coords);
        if (!ponto) throw erroDeRota('place-not-found','destination');
        const latLng = [ponto.lat,ponto.lng];
        selectedRoutePointCoordinates.set(campo.id, latLng);
        mapFollowEnabled = false;
        limparDestaqueRegistroAdmin();
        marcadorDestinoPesquisa = L.marker(latLng, {
          icon:L.divIcon({className:'route-destination-pin',html:'<span class="material-symbol" aria-hidden="true">location_on</span>',iconSize:[36,44],iconAnchor:[18,42]}),
          title:item.name || texto,zIndexOffset:1500
        }).addTo(map);
        const label = document.createElement('strong'); label.textContent = item.name || texto;
        marcadorDestinoPesquisa.bindTooltip(label,{direction:'top',offset:[0,-36],permanent:true});
        const zoom = zoomDestinoPesquisa(item.type);
        map.invalidateSize({pan:false});
        const rect = map.getContainer().getBoundingClientRect();
        const panel = document.querySelector('.route-box')?.getBoundingClientRect();
        let left=28, top=76, right=28, bottom=80;
        if (panel?.width && panel.height) {
          if (panel.width < rect.width * .55 && panel.height > panel.width) left = Math.max(left,panel.right-rect.left+20);
          else top = Math.max(top,Math.min(panel.bottom-rect.top+20,rect.height-110));
        }
        if (left+right >= rect.width-50) left=28;
        if (top+bottom >= rect.height-50) { top=28; bottom=28; }
        map.fitBounds(L.latLngBounds([latLng,latLng]),{maxZoom:zoom,paddingTopLeft:[left,top],paddingBottomRight:[right,bottom],animate:false});
      } catch (error) {
        if (aindaValido()) aviso('Não foi possível localizar o destino no mapa. Confira o nome e a conexão ou escolha outra sugestão.', 'warn');
      }
    }

    /** busca de destino — adicionar opcao de pesquisa. Operações: atualiza o conteúdo da tela, registra eventos. */
    function adicionarOpcaoDePesquisa(lista, campo, item, fonte, consulta) {
      const opcao = document.createElement('button');
      opcao.type = 'button';
      opcao.className = 'suggestion-item';
      opcao.setAttribute('role', 'option');
      const iconTemplate = document.createElement('template');
      iconTemplate.innerHTML = roadPointIconHtml(item.icon || 'location_on');
      const icone = iconTemplate.content.firstElementChild;
      const texto = document.createElement('span');
      texto.className = 'suggestion-copy';
      const nome = document.createElement('span');
      nome.className = 'suggestion-label';
      nome.textContent = item.name;
      const detalhe = document.createElement('span');
      detalhe.className = 'suggestion-meta';
      detalhe.textContent = [fonte, item.type, item.detail].filter(Boolean).join(' · ');
      texto.append(nome, detalhe);
      opcao.append(icone, texto);
      opcao.addEventListener('click', () => {
        if (campo.id.startsWith('stopInput')) {
          clearTimeout(stopSuggestionTimers.get(campo.id));
          stopSuggestionControllers.get(campo.id)?.abort();
        } else {
          clearTimeout(suggestionTimer);
          suggestionController?.abort();
        }
        campo.value = item.value || item.name;
        if (item.coordinates) selectedRoutePointCoordinates.set(campo.id, item.coordinates);
        else selectedRoutePointCoordinates.delete(campo.id);
        if (campo.id === 'destinationInput') {
          selectedFixedRouteDestination = null;
          void mostrarDestinoPesquisa(item, campo);
        }
        sincronizarBotaoLimparCampo(campo);
        document.querySelectorAll('.destination-search .suggestion-list.open, .stop-search .suggestion-list.open, .origin-search .suggestion-list.open')
          .forEach(outraLista => outraLista.classList.remove('open'));
      });
      const prioridade = prioridadeDaSugestao(consulta, item);
      opcao.dataset.prioridade = prioridade;
      inserirSugestaoOrdenada(lista, opcao, prioridade);
    }

    function inserirSugestaoOrdenada(lista, opcao, prioridade) {
      opcao.dataset.prioridade = prioridade;
      const seguinte = Array.from(lista.children).find(el => Number(el.dataset.prioridade ?? 99) > prioridade);
      lista.insertBefore(opcao, seguinte || null);
    }

    /** busca de destino — carregar sugestoes destino. Operações: faz uma consulta de rede. */
    async function carregarSugestoesDestino(consulta, inputId = 'destinationInput', listaId = 'destinationSuggestions') {
      const campo = document.getElementById(inputId);
      const lista = document.getElementById(listaId);
      if (!campo || !lista || pareceEmailEmBuscaGps(consulta) || limparEmailDeBuscaGps(campo,true)) return;
      const ehParada = inputId.startsWith('stopInput');
      const controladorAnterior = ehParada ? stopSuggestionControllers.get(inputId) : suggestionController;
      controladorAnterior?.abort();
      const controlador = new AbortController();
      if (ehParada) stopSuggestionControllers.set(inputId, controlador);
      else suggestionController = controlador;
      lista.replaceChildren();
      for (const ponto of buscarPontosCadastrados(consulta, ehParada)) {
        adicionarOpcaoDePesquisa(lista, campo, ponto, 'Cadastrado no GPS', consulta);
      }
      // As fichas sem portaria abrem apenas para consulta, nunca como coordenada.
      if (inputId === 'destinationInput') window.empresasGPS?.sugerir(lista, campo, consulta, controlador.signal);
      lista.classList.toggle('open', lista.childElementCount > 0);
      void buscarMunicipios(consulta).then(municipios => {
        if (controlador.signal.aborted || campo.value.trim() !== consulta) return;
        for (const {nome, uf} of municipios) {
          adicionarOpcaoDePesquisa(lista, campo, {
            name: `${nome} – ${uf}`,
            value: `${nome}, ${uf}, Brasil`,
            type: 'Município',
            nomeBusca: nome,
            regiaoBusca: uf,
            icon: 'location_city'
          }, 'IBGE', consulta);
        }
        lista.classList.toggle('open', lista.childElementCount > 0);
      });
      try {
        const parametros = new URLSearchParams({q:consulta, lang:'pt', limit:'7', countrycode:'BR'});
        const url = `https://photon.komoot.io/api/?${parametros.toString()}`;
        const resposta = await fetch(url, {headers: {'Accept': 'application/geo+json'}, signal: controlador.signal});
        if (!resposta.ok) throw new Error('Busca indisponível');
        const dados = await resposta.json();
        if (controlador.signal.aborted) return;
        const resultados = Array.isArray(dados.features) ? dados.features : [];
        for (const resultado of resultados) {
          const propriedades = resultado.properties || {};
          const coordenadas = resultado.geometry?.coordinates || [];
          const ponto = [Number(coordenadas[1]), Number(coordenadas[0])];
          if (!ponto.every(Number.isFinite)) continue;
          const cidade = propriedades.city || propriedades.locality || propriedades.county || '';
          const estado = propriedades.state || '';
          const nomeCurto = String(propriedades.name || propriedades.street || propriedades.city || '').trim();
          if (!nomeCurto) continue;
          const tipoLocal = String(propriedades.osm_value || propriedades.type || '').toLowerCase();
          const camada = String(propriedades.type || '').toLowerCase();
          const resultadoCidade = ['city','town','village','municipality','hamlet'].includes(tipoLocal)
            || ['city','locality'].includes(camada) && Boolean(cidade || estado);
          const infraestrutura = ['speed_camera','fixed_speed_camera','toll_booth','toll_gantry','viaduct','bridge'].includes(tipoLocal)
            || propriedades.osm_key === 'bridge'
            || /^(?:radar|viaduto|pedagio|praca de pedagio|portico de pedagio)\b/.test(normalizarTextoDeBusca(nomeCurto));
          if (!ehParada && !resultadoCidade && infraestrutura) continue;
          const localidadeCompleta = [cidade && cidade !== nomeCurto ? cidade : '', estado].filter(Boolean).join(', ');
          const nomeExibido = resultadoCidade
            ? [nomeCurto, estado].filter(Boolean).join(', ')
            : nomeCurto;
          const valorSelecionado = resultadoCidade
            ? [nomeCurto, estado].filter(Boolean).join(', ')
            : [nomeCurto, localidadeCompleta].filter(Boolean).join(' — ');
          const detalheLocal = [localidadeCompleta, propriedades.country].filter(Boolean).join(' · ');
          const nomeNormalizado = normalizarTextoDeBusca(nomeExibido);
          const duplicado = Array.from(lista.querySelectorAll('.suggestion-label')).some(rotulo =>
            normalizarTextoDeBusca(rotulo.textContent) === nomeNormalizado
          );
          if (duplicado) continue;
          adicionarOpcaoDePesquisa(lista, campo, {
            name:nomeExibido,
            value:valorSelecionado || nomeCurto,
            detail:detalheLocal,
            type:resultadoCidade ? 'Cidade' : 'Endereço ou local',
            nomeBusca:nomeCurto,
            regiaoBusca:resultadoCidade ? estado : '',
            icon:'location_on',
            coordinates:ponto
          }, 'OpenStreetMap · Photon', consulta);
        }
        lista.classList.toggle('open', lista.childElementCount > 0);
      } catch (error) {
        if (error.name !== 'AbortError') lista.classList.toggle('open', lista.childElementCount > 0);
      }
    }

    /** busca de destino — atualizar sugestoes abertas. */
    function atualizarSugestoesAbertas() {
      for (const [inputId, listaId] of [['originInput','originSuggestions'],['destinationInput','destinationSuggestions']]) {
        const campo = document.getElementById(inputId);
        const lista = document.getElementById(listaId);
        const consulta = campo?.value.trim() || '';
        if (campo && lista && consulta.length >= 3 && (document.activeElement === campo || lista.classList.contains('open'))) {
          void carregarSugestoesDestino(consulta, inputId, listaId);
        }
      }
      for (const campo of document.querySelectorAll('#stopsContainer input[id^="stopInput"]')) {
        const lista = document.getElementById(`stopSuggestions${campo.id.slice('stopInput'.length)}`);
        const consulta = campo.value.trim();
        if (lista && consulta.length >= 3 && (document.activeElement === campo || lista.classList.contains('open'))) {
          void carregarSugestoesDestino(consulta, campo.id, lista.id);
        }
      }
    }

    /** busca de destino — agendar sugestoes parada. Operações: agenda uma ação. */
    function agendarSugestoesParada(id, atraso = 700) {
      const campo = document.getElementById(`stopInput${id}`);
      const lista = document.getElementById(`stopSuggestions${id}`);
      if (!campo || !lista) return;
      document.querySelectorAll('.origin-search .suggestion-list.open, .destination-search .suggestion-list.open, .stop-search .suggestion-list.open')
        .forEach(outraLista => { if (outraLista !== lista) outraLista.classList.remove('open'); });
      clearTimeout(stopSuggestionTimers.get(campo.id));
      stopSuggestionControllers.get(campo.id)?.abort();
      const consulta = campo.value.trim();
      if (consulta.length < 3) {
        lista.classList.remove('open');
        return;
      }
      stopSuggestionTimers.set(campo.id, setTimeout(() => {
        void carregarSugestoesDestino(consulta, campo.id, lista.id);
      }, atraso));
    }

    /** busca de destino — cancelar sugestoes de paradas. */
    function cancelarSugestoesDeParadas() {
      for (const timer of stopSuggestionTimers.values()) clearTimeout(timer);
      for (const controller of stopSuggestionControllers.values()) controller.abort();
      stopSuggestionTimers.clear();
      stopSuggestionControllers.clear();
    }


/** Abre somente a pesquisa externa. No Android, a WebView intercepta a URL na mesma janela. */
function prepararBuscaEmpresa(form) {
  if (!navigator.onLine) {
    aviso('Conecte-se à internet para pesquisar empresas no Google Maps.', 'warn');
    return false;
  }
  form.elements.query.value = form.elements.query.value.trim();
  form.target = isNativeAndroidApp() ? '_self' : '_blank';
  return Boolean(form.elements.query.value);
}

/** Abre a consulta sem exigir que o motorista digite um destino provisório. */
function abrirBuscaEmpresa() {
  dismissMainMenu();
  if (document.body.classList.contains('navigation-mode')) {
    aviso('Encerre a navegação e pare o veículo para pesquisar uma empresa.', 'warn');
    return;
  }
  expandirBuscaDeRota();
  document.getElementById('companySearch').open = true;
  document.getElementById('companyQuery').focus();
}
/* CAMINHAO E CONTA */
/** caminhao e conta — obter perfil caminhao. Operações: lê dados locais. */
function obterPerfilCaminhao() {
      try {
        return JSON.parse(localStorage.getItem('truckProfile')) || {};
      } catch {
        return {};
      }
    }

    /** caminhao e conta — carregar perfil caminhao. Operações: atualiza o conteúdo da tela. Elementos: #truckName, #truckHeight, #truckWidth. */
    function carregarPerfilCaminhao() {
      const perfil = obterPerfilCaminhao();
      document.getElementById('truckName').value = perfil.name || '';
      document.getElementById('truckHeight').value = perfil.height_m || '';
      document.getElementById('truckWidth').value = perfil.width_m || '';
      document.getElementById('truckLength').value = perfil.length_m || '';
      document.getElementById('truckAxles').value = perfil.axles || '';
      document.getElementById('truckVehicleType').value = perfil.vehicle_type || '';
      document.getElementById('truckPbtc').value = perfil.pbtc_t ?? '';
      document.getElementById('truckMargin').value = perfil.margin_m ?? 0.15;
      document.getElementById('truckSpeedLimit').value = perfil.speed_limit_kmh ?? '';
      document.getElementById('radarWarningDistance').value = String(perfil.radar_warning_distance_m || 1000);
      document.getElementById('radarSoundEnabled').checked = perfil.radar_audio_enabled !== false;
      const titulo = document.getElementById('vehicleSummaryTitle');
      const detalhe = document.getElementById('vehicleSummaryDetail');
      if (titulo && detalhe) {
        const altura = Number(perfil.height_m);
        const comprimento = Number(perfil.length_m);
        titulo.textContent = perfil.name || (altura ? 'Perfil do caminhão salvo' : 'Configure seu caminhão');
        detalhe.textContent = altura
          ? `Altura ${altura.toFixed(2)} m${comprimento ? ` · Comprimento ${comprimento.toFixed(0)} m` : ''}`
          : 'Informe altura, largura e comprimento para alertas personalizados';
      }
    }

    /** Grava o perfil usado para avaliar as restrições da rota. Operações: pode exibir avisos, grava dados locais. Elementos: #truckName, #truckHeight, #truckWidth. */
    async function salvarCaminhao() {
      const perfil = {
        name: document.getElementById('truckName').value.trim(),
        height_m: Number(document.getElementById('truckHeight').value),
        width_m: Number(document.getElementById('truckWidth').value),
        length_m: Number(document.getElementById('truckLength').value) || null,
        axles: Number(document.getElementById('truckAxles').value) || null,
        vehicle_type: document.getElementById('truckVehicleType').value || null,
        pbtc_t: document.getElementById('truckPbtc').value === '' ? null : Number(document.getElementById('truckPbtc').value),
        margin_m: Number(document.getElementById('truckMargin').value || 0.15),
        speed_limit_kmh: Number(document.getElementById('truckSpeedLimit').value) || null,
        radar_warning_distance_m: Number(document.getElementById('radarWarningDistance').value) || 1000,
        radar_audio_enabled: document.getElementById('radarSoundEnabled').checked
      };

      if (perfil.pbtc_t != null && (!Number.isFinite(perfil.pbtc_t) || perfil.pbtc_t <= 0)) { aviso('Informe um PBTC positivo em toneladas ou deixe em branco.', 'warn'); return; }
      if (perfil.axles != null && (!Number.isInteger(perfil.axles) || perfil.axles < 2 || perfil.axles > 9)) { aviso('Informe de 2 a 9 eixos para calcular pedágios.', 'warn'); return; }
      if (!perfil.height_m || perfil.height_m <= 0) {
        aviso('Informe uma altura válida para o caminhão.', 'warn');
        return;
      }

      const limiteConfigurado = document.getElementById('truckSpeedLimit').value.trim();
      if (limiteConfigurado && (!perfil.speed_limit_kmh || perfil.speed_limit_kmh < 1 || perfil.speed_limit_kmh > 200)) {
        aviso('Informe um limite entre 1 e 200 km/h ou deixe o campo vazio.', 'warn');
        return;
      }
      if (perfil.margin_m < 0 || !Number.isFinite(perfil.margin_m)) {
        aviso('A margem de altura precisa ser zero ou positiva.', 'warn');
        return;
      }
      try { parametrosDoCaminhao(perfil); }
      catch {
        aviso('Limites do motor em Meu caminhão: altura com margem e largura até 10 m, comprimento até 50 m e PBTC até 100 t.', 'warn', 10000);
        return;
      }
      localStorage.setItem('truckProfile', JSON.stringify(perfil));
      if (routeAlternatives.length) {
        avaliarAlternativasRotas();
        if (!document.getElementById('routePreviewDock').hidden) exibirAlternativasDeRota();
      }
      carregarPerfilCaminhao();
      if (document.body.classList.contains('navigation-mode')) iniciarServicoNativoDeNavegacao();
      else sincronizarMonitoramentoNativo(true);

      if (currentUser) {
        try {
          await db.collection("vehicle_profiles").doc(currentUser.uid).set({
            name: perfil.name, height_m: perfil.height_m, width_m: perfil.width_m,
            length_m: perfil.length_m, axles: perfil.axles, safety_margin_m: perfil.margin_m,
            vehicle_type: perfil.vehicle_type, pbtc_t: perfil.pbtc_t,
            speed_limit_kmh: perfil.speed_limit_kmh,
            radar_warning_distance_m: perfil.radar_warning_distance_m,
            radar_audio_enabled: perfil.radar_audio_enabled,
            updated_at: firebase.firestore.FieldValue.serverTimestamp()
          }, {merge: true});
        } catch {
          aviso("Perfil salvo neste aparelho. Falha ao sincronizar com Firebase.", "warn");
          return;
        }
      }
      renderizarViadutosOficiais();
      if (currentRoute && situacaoDoMotor(currentRoute, perfil)) {
        aviso('Perfil salvo. Recalcule o trajeto para usar os dados atuais.', 'warn', 9000);
      } else aviso('Perfil salvo.');
    }

    /** Inicia a autenticação da conta. Operações: pode exibir avisos. Elementos: #emailInput, #passwordInput. */
    async function entrar(criar = false) {
      const email = document.getElementById("emailInput").value.trim();
      const password = document.getElementById("passwordInput").value;
      if (!email || !password) return aviso("Informe e-mail e senha.", "warn");
      try {
        const auth = firebase.auth();
        auth.useDeviceLanguage();
        if (criar) await auth.createUserWithEmailAndPassword(email, password);
        else await auth.signInWithEmailAndPassword(email, password);
        aviso(criar ? "Conta criada." : "Login realizado.");
      } catch (error) {
        aviso(mensagemErroUsuario(error, criar ? 'signup' : 'login'), "error");
      }
    }

    /** caminhao e conta — recuperar senha. Operações: pode exibir avisos. Elementos: #emailInput. */
    async function recuperarSenha() {
      const email = document.getElementById("emailInput").value.trim();
      if (!email) {
        document.getElementById("emailInput").focus();
        return aviso("Digite seu e-mail para receber o link de recuperação.", "warn");
      }
      try {
        const auth = firebase.auth();
        auth.useDeviceLanguage();
        await auth.sendPasswordResetEmail(email);
        aviso("Se houver uma conta vinculada a esse e-mail, enviaremos um link de recuperação. Confira também o spam.");
      } catch (error) {
        aviso(mensagemErroUsuario(error, 'reset'), "error");
      }
    }

    /** caminhao e conta — entrar com google. Operações: pode exibir avisos. Elementos: #emailInput. */
    async function entrarComGoogle() {
      if (isNativeAndroidApp()) {
        aviso('O login Google nativo ainda precisa ser configurado para este app Android. Por enquanto, entre com o mesmo e-mail e senha da conta.', 'warn');
        document.getElementById('emailInput').focus();
        return;
      }
      try {
        const auth = firebase.auth();
        auth.useDeviceLanguage();
        const provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({prompt: "select_account"});
        await auth.signInWithPopup(provider);
        aviso("Login com Google realizado.");
      } catch (error) {
        aviso(mensagemErroUsuario(error, 'google'), "error");
      }
    }

    /** Encerra a sessão do usuário. Operações: pode exibir avisos. */
    async function sair() {
      try {
        await firebase.auth().signOut();
        aviso("Sessão encerrada.");
      } catch {
        aviso("Não foi possível sair.", "error");
      }
    }

    /** caminhao e conta — carregar preferencia whats app business. Operações: atualiza o conteúdo da tela. Elementos: #whatsappBusinessStatus, #whatsappPreferenceDetails, #whatsappPreferenceSummary. */
    async function carregarPreferenciaWhatsAppBusiness() {
      const status = document.getElementById('whatsappBusinessStatus');
      if (!currentUser || !db) return;
      try {
        const snapshot = await db.collection('vehicle_profiles').doc(currentUser.uid).get();
        if (currentUser?.uid !== snapshot.ref.id) return;
        const profile = snapshot.exists ? snapshot.data() : {};
        const configured = Boolean(profile.whatsapp_preference_updated_at);
        document.getElementById('whatsappPreferenceDetails').open = !configured;
        document.getElementById('whatsappPreferenceSummary').textContent = profile.whatsapp_police_alerts_opt_in ? 'WhatsApp configurado · editar preferência' : 'Configurar alertas pelo WhatsApp';
        document.getElementById('whatsappBusinessNumber').value = profile.whatsapp_business_number || '';
        document.getElementById('whatsappPoliceAlertsOptIn').checked = profile.whatsapp_police_alerts_opt_in === true;
        if (status) status.textContent = profile.whatsapp_police_alerts_opt_in
          ? 'Preferência salva. Os alertas automáticos ainda aguardam a integração oficial.'
          : '';
      } catch (error) {
        console.warn('Preferência de WhatsApp indisponível:', error.code || error.message);
        if (status) status.textContent = 'Não foi possível carregar a preferência agora.';
      }
    }

    /** caminhao e conta — normalizar numero whats app business. */
    function normalizarNumeroWhatsAppBusiness(valor) {
      const digitos = String(valor || '').replace(/\D/g, '');
      const nacional = (digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55') ? digitos.slice(2) : digitos;
      if (!/^\d{10,11}$/.test(nacional)) return null;
      return '+55' + nacional;
    }

    /** caminhao e conta — salvar preferencia whats app business. Operações: atualiza o conteúdo da tela. Elementos: #whatsappBusinessStatus, #whatsappBusinessNumber, #whatsappPoliceAlertsOptIn. */
    async function salvarPreferenciaWhatsAppBusiness() {
      const status = document.getElementById('whatsappBusinessStatus');
      if (!currentUser || !db) {
        if (status) status.textContent = 'Entre na sua conta para salvar esta preferência.';
        return;
      }
      const campo = document.getElementById('whatsappBusinessNumber');
      const optIn = document.getElementById('whatsappPoliceAlertsOptIn').checked;
      const digitado = campo.value.trim();
      const numero = digitado ? normalizarNumeroWhatsAppBusiness(digitado) : null;
      if (digitado && !numero) {
        if (status) status.textContent = 'Informe um número brasileiro com DDD, por exemplo +55 (11) 91234-5678.';
        campo.focus();
        return;
      }
      if (numero && !optIn) {
        if (status) status.textContent = 'Autorize guardar o número e a preferência para continuar.';
        return;
      }
      try {
        await db.collection('vehicle_profiles').doc(currentUser.uid).set({
          whatsapp_business_number: numero || '',
          whatsapp_police_alerts_opt_in: Boolean(numero && optIn),
          whatsapp_alerts_status: numero && optIn ? 'pending_official_integration' : 'not_opted_in',
          whatsapp_preference_updated_at: firebase.firestore.FieldValue.serverTimestamp()
        }, {merge: true});
        campo.value = numero || '';
        document.getElementById('whatsappPreferenceDetails').open = false;
        document.getElementById('whatsappPreferenceSummary').textContent = numero ? 'WhatsApp configurado · editar preferência' : 'Preferência cancelada · configurar novamente';
        if (status) status.textContent = numero
          ? 'Preferência salva para o futuro. Nenhuma mensagem será enviada até a integração oficial ser ativada.'
          : 'Número removido e preferência cancelada.';
      } catch (error) {
        console.error('Falha ao salvar preferência de WhatsApp:', error);
        if (status) status.textContent = 'Não foi possível salvar agora. Confira a conexão e tente novamente.';
      }
    }

    /** caminhao e conta — limpar preferencia whats app business. Elementos: #whatsappBusinessNumber, #whatsappPoliceAlertsOptIn. */
    async function limparPreferenciaWhatsAppBusiness() {
      document.getElementById('whatsappBusinessNumber').value = '';
      document.getElementById('whatsappPoliceAlertsOptIn').checked = false;
      await salvarPreferenciaWhatsAppBusiness();
    }

    /** caminhao e conta — atualizar conta. Operações: atualiza o conteúdo da tela. Elementos: #loggedArea, #loginArea, #menuAccountInitial. */
    function atualizarConta() {
      const logged = document.getElementById('loggedArea');
      const login = document.getElementById('loginArea');
      const accountInitial = document.getElementById('menuAccountInitial');
      document.getElementById('accountMenuButton').textContent = currentUser ? '👤 Meu perfil' : '👤 Entrar / Criar conta';
      const menuButton = document.getElementById('menuButton');

      if (currentUser) {
        const nome = String(currentUser.displayName || currentUser.email || 'Usuário').trim();
        const inicial = (nome.includes('@') ? nome.split('@')[0] : nome).trim().charAt(0).toLocaleUpperCase('pt-BR') || 'U';
        accountInitial.textContent = inicial;
        accountInitial.hidden = false;
        menuButton.title = 'Menu · conta de ' + nome;
        menuButton.setAttribute('aria-label', 'Abrir menu. Conta conectada: ' + nome);
        document.getElementById('loggedEmail').textContent =
          currentUser.email || 'Usuário conectado';

        logged.style.display = 'block';
        login.style.display = 'none';
      } else {
        logged.style.display = 'none';
        login.style.display = 'block';
        accountInitial.textContent = '';
        accountInitial.hidden = true;
        menuButton.title = 'Abrir menu';
        menuButton.setAttribute('aria-label', 'Abrir menu');
      }
    }

    /* VIADUTOS E PARADAS */
/** viadutos e paradas — texto seguro. */
function textoSeguro(valor) {
      return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
    }

    /** viadutos e paradas — icone viaduto. */
    function iconeViaduto(classe) {
      return L.divIcon({
        className: '',
        html: `<div class="marker-viaduto ${classe}" aria-label="Viaduto">${roadPointIconHtml("alt_route")}</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -16]
      });
    }

    /** viadutos e paradas — carregar viadutos oficiais. */
    async function carregarViadutosOficiais(reutilizar = false) {
      if (!db) return;
      let data;
      try {
        const snapshot = await lerCatalogoRodoviario("road_clearances",db.collection("road_clearances")
          .where("verification_status", "in", ["official", "verified"]),reutilizar);
        data = snapshot.docs.map(doc => {
          const row = doc.data();
          return {...row, id:doc.id, _gpsEditCollection:'road_clearances', latitude: row.location?.latitude, longitude: row.location?.longitude};
        }).filter(row => Number.isFinite(row.latitude) && Number.isFinite(row.longitude));
        clearanceRows = data;
      } catch (error) {
        console.warn(error);
        return;
      }
      renderizarViadutosOficiais();
      atualizarSugestoesAbertas();
    }

    /** viadutos e paradas — renderizar viadutos oficiais. */
    function renderizarViadutosOficiais() {
      if (!clearanceLayer) return;
      clearanceLayer.clearLayers();
      if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
      const bounds = map.getBounds().pad(.25);
      const data = clearanceRows.filter(row => pontoNaJanelaMapa([row.latitude,row.longitude],bounds));

      const truck = obterPerfilCaminhao();

      const alturaNecessaria =
        Number(truck.height_m || 0) +
        Number(truck.margin_m || 0.15);

      data.forEach(viaduto => {
        const alturaLivre = Number(viaduto.clearance_height_m || 0);

        const larguraLivre = Number(viaduto.clearance_width_m || 0);
        const larguraCaminhao = Number(truck.width_m || 0);
        let classe = 'unknown';
        const verificacoes = [];
        let bloqueado = false;
        if (alturaNecessaria > 0 && alturaLivre > 0) {
          const alturaOk = alturaLivre >= alturaNecessaria;
          const alturaAbaixoDoCaminhao = alturaLivre < Number(truck.height_m || 0);
          verificacoes.push(alturaAbaixoDoCaminhao
            ? 'ATENÇÃO: viaduto mais baixo que a altura configurada do caminhão.'
            : alturaOk
              ? 'Altura compatível com a margem de segurança.'
              : 'ATENÇÃO: altura insuficiente para a margem de segurança deste caminhão.');
          bloqueado ||= !alturaOk || alturaAbaixoDoCaminhao;
        } else verificacoes.push('Altura do caminhão ou do viaduto não informada.');
        if (larguraCaminhao > 0 && larguraLivre > 0) {
          const larguraOk = larguraLivre >= larguraCaminhao;
          verificacoes.push(larguraOk ? 'Largura compatível.' : 'ATENÇÃO: largura insuficiente para este caminhão.');
          bloqueado ||= !larguraOk;
        } else if (larguraCaminhao > 0) verificacoes.push('Largura livre do viaduto não informada.');
        if (bloqueado) classe = 'blocked';
        else if (alturaNecessaria > 0 && alturaLivre > 0 && (!larguraCaminhao || larguraLivre > 0)) classe = 'safe';
        const situacao = verificacoes.join(' ');

        const linkFonte = officialSource({source: viaduto.source_url, verification_status: viaduto.verification_status})
          ? `<p><a href="${textoSeguro(viaduto.source_url)}" target="_blank" rel="noopener">Abrir fonte oficial</a></p>`
          : '';

        const popup = `
          <strong>${textoSeguro(viaduto.name || 'Viaduto')}</strong>
          <p><b>Rodovia:</b> ${textoSeguro(viaduto.road_name || 'Não informada')}</p>
          <p><b>KM:</b> ${textoSeguro(viaduto.km || 'Não informado')}</p>
          <p><b>Altura:</b> ${alturaLivre ? alturaLivre.toFixed(2) + ' m' : 'Não informada'}</p>
          <p><b>Largura:</b> ${larguraLivre ? larguraLivre.toFixed(2) + ' m' : 'Não informada'}</p>
          <p><b>Situação:</b> ${situacao}</p>
          <p><b>Fonte:</b> ${textoSeguro(viaduto.source_name || (viaduto.source_url ? 'Fonte externa' : 'WS Controle Financeiro'))}</p>
          ${linkFonte}
        `;

        registrarPontoEditavel(L.marker(
          [Number(viaduto.latitude), Number(viaduto.longitude)],
          { icon: iconeViaduto(classe) }
        )
          .bindPopup(popup), viaduto)
          .addTo(clearanceLayer);
      });
    }

    /** viadutos e paradas — adicionar parada. Operações: atualiza o conteúdo da tela, insere elementos na página, registra eventos. Elementos: #stopsContainer. */
    function adicionarParada(valor = '') {
      quantidadeParadas++;

      const container = document.getElementById('stopsContainer');
      const linha = document.createElement('div');
      const id = quantidadeParadas;

      linha.className = 'stop-row';
      linha.id = `stopRow${id}`;

      linha.innerHTML = `
        <div class="stop-search route-field-with-clear">
          <input type="search" id="stopInput${id}" name="gps_stop_location_${id}" form="gpsLocationSearchForm" data-gps-location-search="true" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" value="${textoSeguro(valor)}" placeholder="Parada ${id}: cidade, endereço ou ponto" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" inputmode="search" aria-label="Parada ${id}" aria-autocomplete="list" aria-controls="stopSuggestions${id}" />
          <button type="button" class="route-field-clear" aria-label="Limpar parada ${id}" title="Limpar parada" onclick="limparCampoRota('stopInput${id}')" hidden>×</button>
          <div class="suggestion-list" id="stopSuggestions${id}" role="listbox" aria-label="Sugestões para parada ${id}"></div>
        </div>
        <button type="button" class="remove-stop-button" title="Remover parada" aria-label="Remover parada ${id}" onclick="removerParada(${id})">
          <span class="material-symbol" aria-hidden="true">delete</span>
        </button>
      `;

      container.appendChild(linha);
      const campo = document.getElementById(`stopInput${id}`);
      sincronizarBotaoLimparCampo(campo);
      campo.addEventListener('input', () => {
        selectedRoutePointCoordinates.delete(campo.id);
        sincronizarBotaoLimparCampo(campo);
        agendarSugestoesParada(id);
      });
      campo.addEventListener('focus', () => agendarSugestoesParada(id, 250));
    }

    /** viadutos e paradas — remover parada. Operações: pode exibir avisos. */
    async function removerParada(id) {
      const linha = document.getElementById(`stopRow${id}`);

      if (!linha) return;

      clearTimeout(stopSuggestionTimers.get(`stopInput${id}`));
      stopSuggestionControllers.get(`stopInput${id}`)?.abort();
      stopSuggestionTimers.delete(`stopInput${id}`);
      stopSuggestionControllers.delete(`stopInput${id}`);
      selectedRoutePointCoordinates.delete(`stopInput${id}`);
      linha.remove();

      if (currentRoute) {
        aviso('Atualizando a rota sem a parada removida...', 'ok');
        await calcularRota(true);
      }
    }

    /** viadutos e paradas — obter paradas informadas. */
    function obterParadasInformadas() {
      return Array.from(document.querySelectorAll('#stopsContainer input[id^="stopInput"]'))
        .filter(campo => campo.value.trim().length > 0);
    }

    /** viadutos e paradas — criar marcador parada. */
    function criarMarcadorParada(coordenadas, numero, nome) {
      return L.marker(coordenadas, {
        icon: L.divIcon({
          className: '',
          html: `
            <div style="
              width:32px;
              height:32px;
              display:grid;
              place-items:center;
              border-radius:50%;
              background:#146c43;
              border:3px solid:#ffffff;
              color:#ffffff;
              font-weight:800;
              box-shadow:0 2px 8px rgba(0,0,0,.35);
            ">${numero}</div>
          `,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
          popupAnchor: [0, -14]
        })
      })
        .bindPopup(`<strong>Parada ${numero}</strong><br>${textoSeguro(nome)}`)
        .addTo(stopsLayer);
    }

    /** viadutos e paradas — formatar distancia. */
    function formatarDistancia(metros) {
      return `${(metros / 1000).toFixed(1)} km`;
    }

    /** viadutos e paradas — formatar duracao. */
    function formatarDuracao(segundos) {
      const minutos = Math.round(segundos / 60);

      if (minutos < 60) return `${minutos} min`;

      const horas = Math.floor(minutos / 60);
      const minutosRestantes = minutos % 60;

      return minutosRestantes
        ? `${horas} h ${minutosRestantes} min`
        : `${horas} h`;
    }

    /** viadutos e paradas — erro de rota. */
    function erroDeRota(codigo, campo = '') {
      const erro = new Error(codigo);
      erro.routeErrorCode = codigo;
      erro.routeField = campo;
      return erro;
    }

    /** viadutos e paradas — mensagem erro de rota. */
    function mensagemErroDeRota(erro) {
      const idioma = idiomaDoTelefone();
      const campos = {
        pt: {origin:'a origem', destination:'o destino', stop:'a parada'},
        en: {origin:'the origin', destination:'the destination', stop:'the stop'},
        es: {origin:'el origen', destination:'el destino', stop:'la parada'}
      };
      const campo = campos[idioma]?.[erro?.routeField] || (idioma === 'en' ? 'the location' : idioma === 'es' ? 'el lugar' : 'o local');
      const mensagens = {
        pt: {
          offline: 'O celular está sem conexão com a internet. Confira os dados móveis ou o Wi-Fi e tente novamente.',
          timeout: 'A consulta demorou para responder. Tente calcular a rota novamente em alguns instantes.',
          'address-network': 'Não consegui consultar o serviço de busca de endereços. Se a internet está funcionando, tente novamente em instantes.',
          'route-network': 'Não consegui acessar o serviço de rotas. A internet pode estar funcionando; o serviço pode estar instável. Tente novamente em instantes.',
          'address-service': 'O serviço de busca de endereços está temporariamente indisponível. Tente novamente em instantes.',
          'route-service': 'O serviço de rotas está temporariamente indisponível. Tente novamente em instantes.',
          'place-not-found': `Não encontrei ${campo}. Confira o nome e, se possível, informe também a cidade e o estado.`,
          'no-route': 'Não foi encontrada uma rota entre os locais informados. Confira a origem, o destino e as paradas.',
          'no-segment': 'Não encontrei uma via próxima de um dos locais informados. Ajuste o endereço ou marque o ponto no mapa.'
        },
        en: {
          offline: 'This phone has no internet connection. Check mobile data or Wi-Fi and try again.',
          timeout: 'The request took too long to respond. Try calculating the route again in a moment.',
          'address-network': 'I could not reach the address search service. If your internet is working, try again shortly.',
          'route-network': 'I could not reach the routing service. Your internet may be working; the service may be temporarily unavailable. Try again shortly.',
          'address-service': 'The address search service is temporarily unavailable. Try again shortly.',
          'route-service': 'The routing service is temporarily unavailable. Try again shortly.',
          'place-not-found': `I could not find ${campo}. Check the name and include the city and state if possible.`,
          'no-route': 'No route was found between the locations. Check the origin, destination, and stops.',
          'no-segment': 'No nearby road was found for one of the locations. Adjust the address or mark the point on the map.'
        },
        es: {
          offline: 'Este teléfono no tiene conexión a internet. Compruebe los datos móviles o el Wi-Fi e inténtelo de nuevo.',
          timeout: 'La consulta tardó demasiado en responder. Intente calcular la ruta de nuevo en unos instantes.',
          'address-network': 'No pude acceder al servicio de búsqueda de direcciones. Si internet funciona, inténtelo de nuevo en breve.',
          'route-network': 'No pude acceder al servicio de rutas. Es posible que internet funcione y el servicio esté inestable. Inténtelo de nuevo en breve.',
          'address-service': 'El servicio de búsqueda de direcciones no está disponible temporalmente. Inténtelo de nuevo en breve.',
          'route-service': 'El servicio de rutas no está disponible temporalmente. Inténtelo de nuevo en breve.',
          'place-not-found': `No encontré ${campo}. Compruebe el nombre e indique también la ciudad y el estado si es posible.`,
          'no-route': 'No se encontró una ruta entre los lugares indicados. Compruebe el origen, el destino y las paradas.',
          'no-segment': 'No encontré una vía cercana a uno de los lugares indicados. Ajuste la dirección o marque el punto en el mapa.'
        }
      };
      const catalogo = mensagens[idioma] || mensagens.en;
      return catalogo[erro?.routeErrorCode] || (idioma === 'pt'
        ? 'Não foi possível calcular a rota. Confira os endereços e tente novamente.'
        : idioma === 'es'
          ? 'No fue posible calcular la ruta. Revise las direcciones e inténtelo de nuevo.'
          : 'Could not calculate the route. Check the locations and try again.');
    }

    /* MOTOR DE CAMINHÃO • Valhalla. Para produção, configure uma instância com capacidade contratada ou própria. */
const servidorRotasCaminhao = 'https://valhalla1.openstreetmap.de/route';
let proximaConsultaCaminhao = 0;

/** Envia somente parâmetros técnicos. Nome, placa, conta e textos de endereço ficam fora do pedido. */
function parametrosDoCaminhao(perfil) {
  const truck = {
    use_truck_route: 0.8, low_class_factor: 2,
    use_living_streets: 0, use_tracks: 0, hgv_no_access_penalty: 43200, ignore_oneways: false, ignore_restrictions: false
  };
  const altura = Number(perfil.height_m);
  const campos = [
    ['height', altura > 0 ? Number((altura + margemAltura(perfil)).toFixed(3)) : perfil.height_m, 10],
    ['width', perfil.width_m, 10], ['length', perfil.length_m, 50],
    ['weight', perfil.pbtc_t, 100], ['axle_count', perfil.axles, 20]
  ];
  for (const [campo, valor, maximo] of campos) {
    // O cadastro antigo usava zero em campos vazios. O motor aplica padrões quando omitidos.
    if (valor == null || valor === '' || valor === 0) continue;
    const numero = Number(valor);
    if (!(numero > 0 && numero <= maximo) ||
        (campo === 'axle_count' && (!Number.isInteger(numero) || numero < 2))) {
      throw erroDeRota('truck-profile');
    }
    truck[campo] = numero;
  }
  const velocidade = Number(perfil.speed_limit_kmh);
  if (velocidade >= 10 && velocidade <= 200) truck.top_speed = Math.floor(velocidade);
  return truck;
}

/** Usa o formato de resposta OSRM para manter a interface, com cálculo exclusivamente truck. */
function pedidoDeCaminhao(pontos, truck, desvio = false, evitar = null) {
  const locations = pontos.map(([lat,lon],i) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) {
      throw erroDeRota('no-segment');
    }
    return {lat, lon, type:desvio && i > 0 && i < pontos.length - 1 ? 'through' : 'break',
      search_filter:{exclude_restricted:true}, ...(i===pontos.length-1 ? {preferred_side:'same'} : {})};
  });
  const pedido = {
    locations, costing:'truck', costing_options:{truck},
    format:'osrm', shape_format:'geojson', language:'pt-BR', units:'kilometers',
    alternates:locations.length === 2 ? 2 : 0
  };
  if (Array.isArray(evitar) && evitar.length===2 && evitar.every(Number.isFinite) && Math.abs(evitar[0])<=90 && Math.abs(evitar[1])<=180) {
    pedido.exclude_locations=[{lat:evitar[0],lon:evitar[1]}];
  }
  return pedido;
}

/** Rejeita respostas de outro perfil e mantém a configuração junto com a rota salva. */
function validarRotasCaminhao(dados, truck) {
  if (dados?.code === 'NoRoute' || dados?.code === 'NoSegment') {
    throw erroDeRota(dados.code === 'NoRoute' ? 'no-route' : 'no-segment');
  }
  if (dados?.code !== 'Ok' || !Array.isArray(dados.routes)) throw erroDeRota('route-service');
  if (!dados.routes.length) throw erroDeRota('no-route');
  for (const rota of dados.routes) {
    if (rota?.weight_name !== 'truck' || rota.geometry?.type !== 'LineString' ||
        !Array.isArray(rota.geometry.coordinates) || rota.geometry.coordinates.length < 2 ||
        !Array.isArray(rota.legs) || !rota.legs.length ||
        !Number.isFinite(rota.distance) || !Number.isFinite(rota.duration)) {
      throw erroDeRota('route-service');
    }
    rota.perfilValhalla = {...truck};
  }
  return dados;
}

/** Respeita o intervalo entre consultas do servidor público, incluindo os desvios. */
async function consultarCaminhao(pontos, truck, desvio = false, evitar = null) {
  const pedido = pedidoDeCaminhao(pontos, truck, desvio, evitar);
  while (Date.now() < proximaConsultaCaminhao) {
    await new Promise(resolve => setTimeout(resolve, proximaConsultaCaminhao - Date.now()));
  }
  proximaConsultaCaminhao = Date.now() + 1100;
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), desvio || evitar ? 10000 : 25000);
  try {
    const resposta = await fetch(servidorRotasCaminhao, {
      method:'POST', credentials:'omit', referrerPolicy:'no-referrer',
      headers:{'Content-Type':'application/json','X-Client-Id':'wian27.github.io/gps-caminhoneiro-seguro'},
      body:JSON.stringify(pedido), signal:controle.signal
    });
    if (resposta.status === 429) throw erroDeRota('truck-limit');
    const dados = await resposta.json();
    if (!resposta.ok && !['NoRoute','NoSegment'].includes(dados?.code)) throw erroDeRota('route-service');
    return validarRotasCaminhao(dados, truck);
  } catch (erro) {
    if (erro.routeErrorCode) throw erro;
    if (controle.signal.aborted) throw erroDeRota('timeout');
    if (!navigator.onLine) throw erroDeRota('offline');
    throw erroDeRota(erro instanceof SyntaxError ? 'route-service' : 'route-network');
  } finally {
    clearTimeout(timer);
  }
}

/** Identifica os campos que usaram padrões e não confunde pacotes de carro com os novos. */
function situacaoDoMotor(rota, perfil) {
  if (rota?.weight_name !== 'truck' || !rota.perfilValhalla) return 'Rota antiga sem perfil de caminhão. Recalcule antes de seguir.';
  const salvo = rota.perfilValhalla;
  try {
    const atual = parametrosDoCaminhao(perfil);
    if (JSON.stringify(salvo) !== JSON.stringify(atual)) return 'O perfil mudou. Recalcule para usar as medidas atuais.';
  } catch {
    return 'Confira as medidas em Meu caminhão e recalcule.';
  }
  const campos = {height:'altura',width:'largura',length:'comprimento',weight:'peso',axle_count:'eixos'};
  const faltam = Object.keys(campos).filter(chave => salvo[chave] == null);
  return faltam.length ? 'Valores padrão para ' + faltam.map(chave => campos[chave]).join(', ') + '.' : '';
}
/* CURVAS NA PRÉVIA • somente a alternativa selecionada */
let camadaCurvas = null;
let curvasMarcadas = [];
const municipiosCurvas = new Map();
let filaMunicipiosCurvas = Promise.resolve();
function consultarMunicipioCurva(curva, botao) {
  const {lat,lng}=curva.centro;
  const chave=lat.toFixed(5)+','+lng.toFixed(5);
  const aplicar=local=>{
    if (!curvasMarcadas.includes(curva)) return;
    curva.rotulo.textContent=curva.textoBase+' · '+local;
    if(botao) botao.textContent=curva.rotulo.textContent;
  };
  if(municipiosCurvas.has(chave)) {aplicar(municipiosCurvas.get(chave));return;}
  if(!navigator.onLine) {aplicar('Município não identificado');return;}
  if(!curva.consultaMunicipio) {
    curva.consultaMunicipio=filaMunicipiosCurvas.then(async()=>{
      if(!curvasMarcadas.includes(curva)) return 'Município não identificado';
      try {
        const p=new URLSearchParams({lat:String(lat),lon:String(lng),lang:'pt',limit:'1'});
        const r=await fetch('https://photon.komoot.io/reverse?'+p,{signal:AbortSignal.timeout(8000)});
        if(!r.ok) throw Error();
        const a=(await r.json()).features?.[0]?.properties;
        if(String(a?.countrycode||'').toLowerCase()!=='br') return 'Município não identificado';
        const uf=siglaUfAdmin(a);
        if(!uf) return 'Município não identificado';
        const catalogo=await carregarCatalogoMunicipios();
        const nomes=[a.city,a.town,a.municipality,a.county].filter(Boolean).map(normalizarTextoDeBusca);
        const municipio=catalogo.find(m=>m.uf===uf&&nomes.includes(m.busca));
        if(!municipio) return 'Município não identificado';
        const local='Município de referência: '+municipio.nome+' / '+uf;
        if(municipiosCurvas.size>=200) municipiosCurvas.delete(municipiosCurvas.keys().next().value);
        municipiosCurvas.set(chave,local);return local;
      } catch {return 'Município não identificado';}
    });
    filaMunicipiosCurvas=curva.consultaMunicipio.then(local=>{
      if(local==='Município não identificado') curva.consultaMunicipio=null;
      return new Promise(resolve=>setTimeout(resolve,1100));
    });
  }
  void curva.consultaMunicipio.then(aplicar);
}

function limparCurvasDaRota() {
  if (camadaCurvas && map?.hasLayer(camadaCurvas)) map.removeLayer(camadaCurvas);
  camadaCurvas = null;
  curvasMarcadas = [];
  const botao = document.getElementById('previewBends');
  if (botao) botao.hidden = true;
}

/** No mapa os pares são [latitude, longitude]. A geometria GeoJSON usa a ordem inversa. */
function marcarCurvasDaRota(rota) {
  limparCurvasDaRota();
  if (!map || document.body.classList.contains('navigation-mode')) return;
  const curvas = globalThis.GPSSelecaoRotas?.analisarCurvas(rota)?.destaques || [];
  const linha = rota.geometry?.type === 'LineString' ? rota.geometry.coordinates : [];
  let inicio = 0;
  camadaCurvas = L.layerGroup();
  for (const curva of curvas) {
    if (!curva.local) continue;
    const centro = L.latLng(curva.local[1], curva.local[0]);
    // Percorra o traçado na ordem da viagem para distinguir passagens repetidas.
    let vertice = -1;
    for (let i = inicio; i < linha.length; i++) {
      if (Math.abs(linha[i][1]-centro.lat)<0.00002 && Math.abs(linha[i][0]-centro.lng)<0.00002) {
        vertice = i;
        inicio = i+1;
        break;
      }
    }
    function lado(passo) {
      const pontos = [];
      let anterior = centro, sobra = 32;
      if (vertice < 0) return pontos;
      for (let i = vertice+passo; linha[i] && sobra>0; i+=passo) {
        const proximo = L.latLng(linha[i][1], linha[i][0]);
        const distancia = anterior.distanceTo(proximo);
        if (distancia > sobra) {
          const f = sobra/distancia;
          pontos.push(L.latLng(anterior.lat+(proximo.lat-anterior.lat)*f, anterior.lng+(proximo.lng-anterior.lng)*f));
          break;
        }
        pontos.push(proximo);
        sobra -= distancia;
        anterior = proximo;
      }
      return pontos;
    }
    const trecho = [...lado(-1).reverse(), centro, ...lado(1)];
    if (trecho.length>1) L.polyline(trecho,{color:'#f26000',weight:10,opacity:1,interactive:false}).addTo(camadaCurvas);
    const rotulo = document.createElement('span');
    rotulo.textContent = [curva.critica ? 'Manobra crítica — confira sentido e espaço' : curva.retorno ? 'Retorno' : 'Curva fechada',
      curva.graus == null ? '' : Math.round(curva.graus)+'°', curva.via,
      curva.metros == null ? '' : formatarDistancia(curva.metros)+' da partida',
      curva.metros == null || !Number.isFinite(rota.distance) ? '' :
        formatarDistancia(Math.max(0,rota.distance-curva.metros))+' até o destino'].filter(Boolean).join(' · ');
    const marcador = L.circleMarker(centro,{radius:8,fillColor:'#cc4300',color:'#fff',weight:2,fillOpacity:1,
      className:'curva-fechada',bubblingMouseEvents:false}).bindPopup(rotulo).addTo(camadaCurvas);
    const item={centro,marcador,rotulo,textoBase:rotulo.textContent};
    rotulo.textContent += ' · Município não identificado';
    marcador.on('popupopen',()=>consultarMunicipioCurva(item));
    curvasMarcadas.push(item);
  }
  if (!curvasMarcadas.length) return;
  camadaCurvas.addTo(map);
  const botao = document.getElementById('previewBends');
  botao.textContent = 'Ver curvas em laranja ('+curvasMarcadas.length+')';
  botao.hidden = false;
}

/** Mantém a escolha de rota ao aproximar uma das manobras. */
function verCurvasDaRota() {
  function focar(curva) {
    if (!curvasMarcadas.includes(curva)) return;
    recolherPainelDeRotasNoMapa();
    mapFollowEnabled = false;
    map.setView(curva.centro,17,{animate:false});
    curva.marcador.openPopup();
  }
  if (curvasMarcadas.length===1) return focar(curvasMarcadas[0]);
  const menu = document.getElementById('pointActions');
  menu.querySelector('h2').textContent = 'Curvas em laranja';
  const lista = menu.querySelector('.point-actions');
  lista.replaceChildren();
  for (const curva of curvasMarcadas) {
    const botao = document.createElement('button');
    botao.className = 'btn secondary full';
    botao.textContent = curva.rotulo.textContent;
    botao.onclick = () => { menu.close(); focar(curva); };
    lista.append(botao);
    consultarMunicipioCurva(curva,botao);
  }
  menu.showModal();
}
/* CALCULO DE ROTA */
/** Consulta o Nominatim em português e cancela a espera depois de 15 segundos. Operações: agenda uma ação, faz uma consulta de rede. */
async function buscarEndereco(texto, campo = 'local informado') {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let resposta;
      try {
        resposta = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(texto)}`,
          { headers: { 'Accept-Language': 'pt-BR' }, signal: controller.signal }
        );
      } catch (erro) {
        if (erro?.name === 'AbortError') throw erroDeRota('timeout');
        if (!navigator.onLine) throw erroDeRota('offline');
        throw erroDeRota('address-network');
      } finally {
        clearTimeout(timer);
      }
      if (!resposta.ok) throw erroDeRota('address-service');
      let resultados;
      try { resultados = await resposta.json(); }
      catch { throw erroDeRota('address-service'); }
      if (!Array.isArray(resultados) || !resultados.length) throw erroDeRota('place-not-found', campo);
      return [Number(resultados[0].lat), Number(resultados[0].lon)];
    }

    /** calculo de rota — ler coordenadas. */
    function lerCoordenadas(texto) {
      const partes = texto.split(',').map(valor => Number(valor.trim()));

      return partes.length === 2 && partes.every(Number.isFinite)
        ? partes
        : null;
    }

    /** calculo de rota — usar localizacao atual. Operações: pode exibir avisos, grava dados locais. Elementos: #locateButton, #originInput. */
    function usarLocalizacaoAtual() {
      if (!navigator.geolocation) {
        aviso('Abra o GPS em uma página segura e permita a localização.', 'error');
        return;
      }

      const botao = document.getElementById('locateButton');
      mapFollowEnabled = true;
      iniciarAcompanhamentoMapa();
      botao.disabled = true;
      aviso('Buscando sua localização…');
      navigator.geolocation.getCurrentPosition(
        posicao => {
          botao.disabled = false;
          const ponto = mostrarPosicaoGps(posicao);
          mapFollowEnabled = true;
          iniciarAcompanhamentoMapa();
          document.getElementById('originInput').value = 'Meu local';
          selectedRoutePointCoordinates.delete('originInput');
          sincronizarBotaoLimparCampo(document.getElementById('originInput'));
          try { localStorage.setItem('gpsLastOrigin', JSON.stringify(ponto)); } catch {}
          const zoom = 16;
          const painel = document.querySelector('.route-box').getBoundingClientRect();
          const mapa = map.getContainer().getBoundingClientRect();
          const encoberto = painel.right >= mapa.left + mapa.width / 2
            ? Math.max(0, Math.min(painel.bottom - mapa.top, mapa.height - 70))
            : 0;
          const centro = map.project(ponto, zoom).subtract([0, encoberto / 2]);
          map.setView(map.unproject(centro, zoom), zoom, {animate:false});
          aviso('Localização atual definida como origem.');
        },
        erro => {
          botao.disabled = false;
          avisoLocalizacaoComAcao(erro);
        },
        opcoesGps
      );
    }

    /** Lê origem e destino. Se faltar um deles, abre a busca e devolve false antes de consultar o trajeto. Operações: pode exibir avisos, lê dados locais, agenda uma ação, faz uma consulta de rede, atualiza o conteúdo da tela. Elementos: #originInput, #destinationInput, #navigationRoutesButton. */
    async function calcularRota(recalculando = false) {
      revisarPreenchimentoAutomaticoGps();
      const origemTexto = document.getElementById('originInput').value.trim();
      const destinoTexto = document.getElementById('destinationInput').value.trim();

      if (!origemTexto || !destinoTexto) {
        expandirBuscaDeRota();
        if (!origemTexto && destinoTexto) document.getElementById('originInput').focus();
        aviso('Informe origem e destino.', 'warn');
        return false;
      }

      if (!globalThis.GPSSelecaoRotas?.pontoParaEvitar) {
        aviso('Atualização de rotas disponível. Reabra o GPS quando estiver estacionado.', 'warn', 10000);
        return false;
      }
      try {
        if (!recalculando) {
          aviso('Calculando rotas para caminhão…', 'ok');
        }

        const camposParada = obterParadasInformadas();
        const paradasTexto = camposParada.map(campo => campo.value.trim());

        let origemSalva = null;
        if (/^meu local$/i.test(origemTexto)) { try { origemSalva = JSON.parse(localStorage.getItem('gpsLastOrigin') || 'null'); } catch {} }
        const origem = selectedRoutePointCoordinates.get('originInput') || lerCoordenadas(origemTexto) ||
          (Array.isArray(origemSalva) && origemSalva.length === 2 && origemSalva.every(Number.isFinite) ? origemSalva : null) ||
          await buscarEndereco(origemTexto, 'origin');

        const fixedDestination = selectedFixedRouteDestination?.name === destinoTexto ? selectedFixedRouteDestination.coordinates : null;
        const destino = selectedRoutePointCoordinates.get('destinationInput') || fixedDestination || lerCoordenadas(destinoTexto) || await buscarEndereco(destinoTexto, 'destination');

        const paradasCoordenadas = [];

        for (let indice = 0; indice < paradasTexto.length; indice++) {
          const parada = paradasTexto[indice];
          const coordenada = selectedRoutePointCoordinates.get(camposParada[indice].id) ||
            lerCoordenadas(parada) || await buscarEndereco(parada, 'stop');

          paradasCoordenadas.push(coordenada);
        }

        const todosPontos = [
          origem,
          ...paradasCoordenadas,
          destino
        ];

        const truck = parametrosDoCaminhao(obterPerfilCaminhao());
        const resultado = await consultarCaminhao(todosPontos, truck);
        // Se todas as opções têm uma inversão crítica, peça uma única busca adicional
        // evitando a junção identificada na resposta. Nunca crie uma rota em linha reta.
        // Mantenha paradas explícitas; para elas, a prévia permite revisar o acesso.
        if (todosPontos.length===2) {
          const evitar=GPSSelecaoRotas.pontoParaEvitar(resultado.routes);
          if (evitar) {
            try {
              const desvio=await consultarCaminhao(todosPontos,truck,false,evitar);
              const melhores=desvio.routes.filter(r=>{
                const analise=GPSSelecaoRotas.analisarCurvas(r);
                return !analise.criticas.length && !analise.incompleta &&
                  GPSSelecaoRotas.destinoPreservado(r,resultado.routes[0],todosPontos);
              });
              if (melhores.length) resultado.routes=[...melhores,...resultado.routes];
            } catch (erro) {
              console.warn('Não foi encontrado um desvio adicional verificado pelo motor.',erro.routeErrorCode||erro.message);
            }
          }
        }

        if (!recalculando && document.body.classList.contains('navigation-mode')) {
          encerrarViagem(true, true);
        }
        // O cálculo da rota não depende da disponibilidade do catálogo estadual.
        let prazoCatalogo;
        try {
          const catalogo = globalThis.RestricoesCaminhoesSP?.carregar();
          catalogoSPPronto = Boolean(await Promise.race([
            catalogo, new Promise(resolve => { prazoCatalogo = setTimeout(() => resolve(null), 4000); })
          ]));
        } catch (erro) {
          catalogoSPPronto = false;
          console.warn('Falha ao consultar restrições estaduais', erro);
        } finally { clearTimeout(prazoCatalogo); }
        const anteriores = routeAlternatives;
        routeAlternatives = resultado.routes.slice(0, 3);
        avaliarAlternativasRotas();
        if (!paradasCoordenadas.length && avaliacoesRotas.length &&
          avaliacoesRotas.every(a=>a.dadosDisponiveis && a.bloqueios.length)) {
          const desvios=await buscarDesvioRestricoes(routeAlternatives[0],avaliacoesRotas[0],origem,destino,truck);
          if (desvios.length) { routeAlternatives.push(...desvios); avaliarAlternativasRotas(); }
        }
        if (recalculando && document.body.classList.contains('navigation-mode') &&
            impedirRotaIncompativel(avaliacoesRotas[GPSSelecaoRotas.recomendada(avaliacoesRotas)])) {
          routeAlternatives = anteriores;
          avaliarAlternativasRotas();
          return false;
        }
        document.getElementById('navigationRoutesButton').textContent = `🛣️ Rotas (${routeAlternatives.length})`;
        selectedRouteIndex = GPSSelecaoRotas.recomendada(avaliacoesRotas);
        etapasFaladas = new Set();

        if (!recalculando) {
          tripStartedForCurrentRoute = false;
        }

        stopsLayer.clearLayers();

        paradasCoordenadas.forEach((coordenadas, indice) => {
          criarMarcadorParada(
            coordenadas,
            indice + 1,
            paradasTexto[indice]
          );
        });

        exibirAlternativasDeRota();
        selecionarRota(selectedRouteIndex, recalculando);

        document.getElementById('startTripButton').style.display = 'block';

        if (GPSSelecaoRotas.riscoCritico(avaliacoesRotas[selectedRouteIndex])) {
          aviso('Nenhuma alternativa sem manobra crítica foi encontrada. Confira o acesso, o sentido da via e a sinalização antes de executar a manobra.', 'warn', 12000);
        } else if (recalculando) {
          aviso('Rota atualizada com sucesso.', 'ok');
        } else if (paradasTexto.length) {
          aviso(`Rota calculada com ${paradasTexto.length} parada(s).`, 'ok');
        } else {
          aviso(`${routeAlternatives.length} opção(ões) de rota encontrada(s).`, 'ok');
        }
        return true;
      } catch (erro) {
        if (erro.routeErrorCode === 'truck-profile') {
          aviso('Medidas fora dos limites do motor. Revise Meu caminhão. Nenhuma rota nova foi calculada.', 'error', 10000);
          return false;
        }
        if (erro.routeErrorCode === 'truck-limit') {
          aviso('Limite do servidor de caminhões. Aguarde antes de tentar novamente.', 'warn', 10000);
          return false;
        }
        aviso(mensagemErroDeRota(erro), 'error');
        return false;
      }
    }

    /** calculo de rota — buscar desvio restricoes. Operações: agenda uma ação, faz uma consulta de rede. Caminhos: https. */
    async function buscarDesvioRestricoes(rota,avaliacao,origem,destino,truck) {
      const evento=avaliacao.bloqueios[0], duracao=Number(rota.duration)*1000;
      if (!evento || !duracao) return [];
      const fracao=(evento.chegada-avaliacao.avaliadoEm)/duracao;
      const pontos=GPSSelecaoRotas.pontosDeDesvio(rota,fracao);
      const alternativas=[];
      for (const ponto of pontos) {
        try {
          const dados = await consultarCaminhao([origem,ponto,destino], truck, true);
          if (!Number.isFinite(dados.waypoints?.[1]?.distance) || dados.waypoints[1].distance>800) continue;
          const candidata=dados.routes?.[0];
          if (!candidata?.geometry?.coordinates?.length) continue;
          const teste=avaliarRestricoesOpcao(candidata);
          if (teste.dadosDisponiveis && !GPSSelecaoRotas.riscoCritico(teste) && !teste.bloqueios.length && !teste.incertezas.length &&
            !alternativas.some(r=>JSON.stringify(r.geometry)===JSON.stringify(candidata.geometry))) alternativas.push(candidata);
        } catch (erro) {
          if (erro.routeErrorCode !== 'no-route' && erro.routeErrorCode !== 'no-segment') break;
        }
        if (alternativas.length) break;
      }
      return alternativas;
    }

    /** calculo de rota — exibir alternativas de rota. Operações: atualiza o conteúdo da tela. Elementos: #routeAlternatives, #routePreviewOptions, #routePreviewDock. */
    function exibirAlternativasDeRota() {
      const container = document.getElementById('routeAlternatives');

      if (!routeAlternatives.length) {
        container.innerHTML = '';
        document.getElementById('routePreviewOptions').innerHTML = '';
        document.getElementById('routePreviewDock').hidden = true;
        document.body.classList.remove('route-preview-mode', 'route-edit-open', 'mobile-route-expanded');
        document.querySelector('.route-box').hidden = false;
        sincronizarBotaoReabrirPrevia();
        return;
      }

      const recomendada = GPSSelecaoRotas.recomendada(avaliacoesRotas);
      // Compartilha a mesma avaliação e o mesmo texto entre as duas prévias.
      const opcoes = routeAlternatives.map((rota, indice) => {
        const dados = avaliacoesRotas[indice];
        const destacar = indice === recomendada && dados?.dadosDisponiveis &&
          !dados.avisoMotor && !GPSSelecaoRotas.riscoCritico?.(dados) && !dados.curvas?.incompleta && !dados.perfilIncompleto &&
          !dados.bloqueios.length && !dados.incertezas.length;
        const titulo = `Rota ${indice + 1}` + (destacar ? ' · Melhor avaliada' : '');
        const situacaoPiso = [rotaTemTrechoDeTerra(rota) ? 'terra cadastrada' : '',
          descricaoAvaliacaoRota(indice), informarLiberacaoRota(indice)]
          .filter(Boolean).map(valor => ' · ' + textoSeguro(valor)).join('');
        return {rota, titulo, situacaoPiso};
      });
      const rotasHtml = opcoes.map(({rota, titulo, situacaoPiso}, indice) => {
        const selecionada = indice === selectedRouteIndex ? 'selected' : '';
        return `
          <button class="route-option ${selecionada}" onclick="selecionarRota(${indice})">
            <strong>${titulo}</strong>
            <span>${formatarDistancia(rota.distance)} · ${formatarDuracao(rota.duration)}${situacaoPiso}</span>
          </button>`;
      }).join('');
      const cuidado = '<p class="small">Confira os limites cadastrados. Verifique curvas, ruas estreitas e acesso à portaria.</p>';
      container.innerHTML = cuidado + rotasHtml;

      const opcoesPrevia = document.getElementById('routePreviewOptions');
      opcoesPrevia.innerHTML = opcoes.map(({rota, titulo, situacaoPiso}, indice) => {
        const selecionada = indice === selectedRouteIndex ? 'selected' : '';
        return `
          <button class="route-preview-option ${selecionada}" aria-pressed="${indice === selectedRouteIndex}" onclick="selecionarRota(${indice})">
            <strong>${titulo}</strong>
            <span>${formatarDistancia(rota.distance)} · ${formatarDuracao(rota.duration)}${situacaoPiso}</span>
          </button>`;
      }).join('');
      const rotaEscolhida = routeAlternatives[selectedRouteIndex];
      const motor = document.getElementById('routeEngineNotice');
      const avisoMotor = avaliacoesRotas[selectedRouteIndex]?.avisoMotor || '';
      const origemRota = rotaEscolhida?.perfilValhalla ? 'Valhalla · Caminhão' : 'Rota salva';
      if (motor) motor.textContent = [origemRota, avisoMotor, 'Confira sinalização, curvas e portaria.'].filter(Boolean).join(' · ');
      document.getElementById('routePreviewSummary').textContent = rotaEscolhida
        ? `Exibindo ${selectedRouteIndex === 0 ? "rota principal" : `alternativa ${selectedRouteIndex}`} · ${formatarDistancia(rotaEscolhida.distance)} · ${descricaoAvaliacaoRota(selectedRouteIndex)}. ${informarLiberacaoRota(selectedRouteIndex)}`
        : 'Toque em uma opção para ver no mapa';
      document.getElementById('routePreviewDock').hidden = false;
      sincronizarBotaoReabrirPrevia();
    }

    /** calculo de rota — abrir opcoes de rota na navegacao. Operações: pode exibir avisos, atualiza o conteúdo da tela. Elementos: #routePreviewDock, #routePreviewSummary. */
    function abrirOpcoesDeRotaNaNavegacao() {
      if (routeAlternatives.length < 2) {
        aviso('O serviço de rotas encontrou apenas uma opção para este trecho.', 'warn');
        return;
      }
      document.getElementById('routePreviewDock').hidden = false;
      document.body.classList.add('route-options-open');
      document.getElementById('routePreviewSummary').textContent = 'Toque em uma rota para trocar o percurso';
      sincronizarDetalhesPrevia();
      sincronizarBotaoReabrirPrevia();
    }

    /** calculo de rota — fechar opcoes de rota na navegacao. Elementos: #routePreviewDock. */
    function fecharOpcoesDeRotaNaNavegacao() {
      document.body.classList.remove('route-options-open');
      document.getElementById('routePreviewDock').hidden = true;
      sincronizarBotaoReabrirPrevia();
    }

    /** calculo de rota — recolher painel de rotas no mapa. Elementos: #routePreviewDock. */
    function recolherPainelDeRotasNoMapa() {
      const body = document.body;
      const routeBox = document.querySelector('.route-box');
      const dock = document.getElementById('routePreviewDock');
      const painelAberto = body.classList.contains('route-preview-mode') ||
        body.classList.contains('route-options-open') ||
        body.classList.contains('route-edit-open') ||
        body.classList.contains('mobile-route-expanded') ||
        routeBox?.classList.contains('mobile-expanded');
      if (!painelAberto) return false;

      if (body.classList.contains('route-options-open')) {
        fecharOpcoesDeRotaNaNavegacao();
      } else {
        body.classList.remove('route-preview-mode', 'route-edit-open');
        if (dock) dock.hidden = true;
      }
      body.classList.remove('mobile-route-expanded');
      routeBox?.classList.remove('mobile-expanded');
      if (routeBox && !body.classList.contains('navigation-mode')) routeBox.hidden = routeAlternatives.length > 0;
      sincronizarBotaoReabrirPrevia();
      map?.invalidateSize({pan:false});
      return true;
    }

    /** calculo de rota — sair das rotas. Operações: atualiza o conteúdo da tela, pode exibir avisos. Elementos: #routePreviewDock, #destinationSuggestions, #originInput. */
    function sairDasRotas() {
      if (document.body.classList.contains('navigation-mode')) encerrarViagem(true);

      document.body.classList.remove('route-options-open', 'route-preview-mode', 'route-edit-open', 'mobile-route-expanded');
      document.getElementById('routePreviewDock').hidden = true;
      const routeBox = document.querySelector('.route-box');
      routeBox.classList.remove('mobile-expanded');
      routeBox.hidden = false;
      document.getElementById('destinationSuggestions').classList.remove('open');
      clearTimeout(suggestionTimer);
      suggestionController?.abort();
      cancelarSugestoesDeParadas();
      document.getElementById('originInput').value = '';
      selectedRoutePointCoordinates.clear();
      sincronizarBotaoLimparCampo(document.getElementById('originInput'));
      document.getElementById('destinationInput').value = '';
      limparDestinoPesquisa();
      sincronizarBotaoLimparDestino();
      document.getElementById('routeDetails').textContent = '';
      document.getElementById('routeAlternatives').replaceChildren();
      document.getElementById('routePreviewOptions').replaceChildren();
      document.getElementById('startTripButton').style.display = 'none';

      limparCurvasDaRota();
      if (routeLayer && map?.hasLayer(routeLayer)) map.removeLayer(routeLayer);
      if (alternativePreviewLayer && map?.hasLayer(alternativePreviewLayer)) map.removeLayer(alternativePreviewLayer);
      routeLayer = null;
      alternativePreviewLayer = null;
      if (routeDetailsLayer) routeDetailsLayer.clearLayers();
      if (stopsLayer) stopsLayer.clearLayers();
      currentRoute = null;
      renderizarAreasDeEscape();
      if (typeof map?.setPitch === 'function') map.setPitch(0, {animate:true, duration:0.45});
      if (typeof map?.setBearing === 'function') map.setBearing(0, {animate:true, duration:0.45});
      routeAlternatives = [];
      selectedRouteIndex = 0;
      sincronizarBotaoReabrirPrevia();
      selectedFixedRouteDestination = null;
      tripStartedForCurrentRoute = false;
      map?.invalidateSize({pan:false});
      aviso('Rotas encerradas. Você voltou ao mapa.', 'ok');
    }

    /** calculo de rota — rota tem trecho de terra. */
    function rotaTemTrechoDeTerra(route) {
      const samples = route?.geometry?.coordinates || [];
      const stride = Math.max(1, Math.floor(samples.length / 240));
      const points = samples.filter((_, index) => index % stride === 0);
      /** calculo de rota — as lat lng. */
      const asLatLng = value => [Number(value.latitude ?? value.lat), Number(value.longitude ?? value.lng)];
      /** Calcula a distância entre posições. */
      const distance = (a,b) => { const rad=Math.PI/180; const x=(a[1]-b[1])*111320*Math.cos((a[0]+b[0])*rad/2); const y=(a[0]-b[0])*111320; return Math.hypot(x,y); };
      return roadSegmentRows.some(row => {
        if (row.surface !== 'unpaved') return false;
        const line=row.geometry || [row.start_location,row.end_location];
        return (line || []).some(value => { const p=asLatLng(value); return p.every(Number.isFinite) && points.some(([lng,lat])=>distance([lat,lng],p)<350); });
      });
    }

    /** calculo de rota — selecionar rota. Operações: atualiza o conteúdo da tela, ajusta a área visível do mapa, lê dados locais. Elementos: #navigationInfo, #saveOfflineRouteButton, #loadOfflineRouteButton. */
    function selecionarRota(indice, preservarViagem = false) {
      if (!routeAlternatives[indice]) return;
      const emNavegacao = document.body.classList.contains('navigation-mode');
      if (emNavegacao && impedirRotaIncompativel(avaliarRestricoesOpcao(routeAlternatives[indice]))) return;
      preservarViagem = preservarViagem || emNavegacao;

      const rotaAlterada = selectedRouteIndex !== indice;
      selectedRouteIndex = indice;
      currentRoute = routeAlternatives[indice];
      limparDestinoPesquisa();
      if (emNavegacao && rotaAlterada) navigationStartedAt = Date.now();
      if (emNavegacao) salvarSessaoNavegacaoAtiva();
      atualizarETAdeChegada();
      if (ultimaPosicaoGps) mostrarPosicaoGps(ultimaPosicaoGps);
      etapasFaladas = new Set();

      if (!preservarViagem) {
        tripStartedForCurrentRoute = false;
      }

      if (routeLayer) {
        map.removeLayer(routeLayer);
        routeLayer = null;
      }
      if (alternativePreviewLayer) {
        map.removeLayer(alternativePreviewLayer);
        alternativePreviewLayer = null;
      }

      const mostrarTodas = !document.body.classList.contains('navigation-mode');
      const limitesRotas = L.latLngBounds();
      alternativePreviewLayer = L.layerGroup();

      if (mostrarTodas) {
        const coresAlternativas = ['#e88422', '#8a63c7', '#008b83'];
        routeAlternatives.forEach((rota, rotaIndice) => {
          if (rotaIndice === indice) return;
          const alternativa = L.geoJSON(rota.geometry, {
            interactive: false,
            style: {
              color: GPSSelecaoRotas.riscoCritico?.(avaliacoesRotas[rotaIndice]) ? '#bc6400' : coresAlternativas[rotaIndice % coresAlternativas.length],
              weight: 5,
              opacity: 0.88,
              dashArray: '9 8'
            }
          });
          alternativePreviewLayer.addLayer(alternativa);
          limitesRotas.extend(alternativa.getBounds());
        });
        alternativePreviewLayer.addTo(map);
      }

      routeLayer = L.geoJSON(currentRoute.geometry, {
        style: feature => feature.properties?.segment === 'passed'
          ? {color:'#1a73e8', weight:6, opacity:0.22}
          : {color:'#1a73e8', weight:7, opacity:0.92}
      }).addTo(map);
      limitesRotas.extend(routeLayer.getBounds());
      renderizarAreasDeEscape();
      marcarCurvasDaRota(currentRoute);

      if (emNavegacao) {
        const posicaoAtual = navigationMarker?.getLatLng() || (ultimaPosicaoGps ? L.latLng(ultimaPosicaoGps.coords.latitude, ultimaPosicaoGps.coords.longitude) : limitesRotas.getCenter());
        centralizarPosicao(posicaoAtual, 17);
        document.getElementById('navigationInfo').textContent = `Rota selecionada: ${formatarDistancia(currentRoute.distance)} · ${formatarDuracao(currentRoute.duration)}`;
        fecharOpcoesDeRotaNaNavegacao();
      } else {
        const celular = window.matchMedia('(max-width: 600px)').matches;
        map.fitBounds(limitesRotas, {
          paddingTopLeft: [35, 35],
          paddingBottomRight: [35, Math.min(260, window.innerHeight * (celular ? 0.34 : 0.28))]
        });
      }

      atualizarOrientacaoMapa(emNavegacao ? ultimaPosicaoGps?.coords || null : null);
      document.getElementById('saveOfflineRouteButton').hidden = false;
      const pack = JSON.parse(localStorage.getItem('gpsOfflineRoute') || 'null');
      document.getElementById('loadOfflineRouteButton').hidden = !pack;
      document.getElementById('offlineRouteNote').textContent = pack
        ? 'Rota escolhida pronta para salvar neste aparelho. O fundo de ruas exige um provedor de mapas offline.'
        : 'Salve a rota enquanto estiver conectado. O traçado e as instruções ficam disponíveis sem internet.';
      exibirAlternativasDeRota();
      if (!preservarViagem) abrirPreviaDeRotas();
      if (navigator.onLine) void loadRouteDetails(currentRoute);
      else {
        document.getElementById('routeDetails').textContent = 'Rota offline: o traçado salvo está disponível. Alertas e bases podem estar desatualizados.';
        resumoBases = 'Sem conexão para atualizar bases policiais.';
        consultaBasesPoliciaisConcluida = true;
        consultaBasesPoliciaisIncompleta = true;
        exibirBasesNaNavegacao();
      }
    }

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
  