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

  