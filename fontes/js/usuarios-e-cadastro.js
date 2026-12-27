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
