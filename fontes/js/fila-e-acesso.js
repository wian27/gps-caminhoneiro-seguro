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

  