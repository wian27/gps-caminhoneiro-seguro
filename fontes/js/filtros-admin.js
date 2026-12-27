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
          const prefix = i === 0 ? 'admin' : 'adminEnd';
          const point = points[i];
          document.getElementById(prefix+'Lat').value = point.lat;
          document.getElementById(prefix+'Lng').value = point.lng;
          if (point.lat !== originalPoints[i]?.lat || point.lng !== originalPoints[i]?.lng) {
            void preencherCidadeUfPorCoordenadas(point.lat,point.lng,i === 0 ? 'road' : 'end');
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

  