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

    