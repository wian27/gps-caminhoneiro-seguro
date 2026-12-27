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

  