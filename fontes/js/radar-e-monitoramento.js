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

    