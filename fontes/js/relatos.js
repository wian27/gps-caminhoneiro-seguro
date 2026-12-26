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

  