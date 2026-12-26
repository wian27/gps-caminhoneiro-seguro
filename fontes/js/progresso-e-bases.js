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
  