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

  