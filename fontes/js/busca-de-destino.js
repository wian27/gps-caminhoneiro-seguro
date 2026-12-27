/* BUSCA DE DESTINO */
/** busca de destino — normalizar texto de busca. */
function normalizarTextoDeBusca(valor) {
      return String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }

    /** busca de destino — normalizar termo de ponto. */
    function normalizarTermoDePonto(termo) {
      const limpo = normalizarTextoDeBusca(termo).replace(/[^a-z0-9]/g, '');
      if (['poco', 'posto', 'postos'].includes(limpo)) return 'posto';
      if (limpo.endsWith('s') && limpo.length > 4) return limpo.slice(0, -1);
      return limpo;
    }

    /** busca de destino — termo de busca aproximado. */
    function termoDeBuscaAproximado(termo, palavra) {
      if (palavra === termo || (termo.length >= 3 && palavra.includes(termo))) return true;
      if (termo.length < 4 || palavra.length < 4 || Math.abs(termo.length - palavra.length) > 1) return false;
      let linha = Array.from({length:palavra.length + 1}, (_, indice) => indice);
      for (let i = 1; i <= termo.length; i++) {
        const proxima = [i];
        for (let j = 1; j <= palavra.length; j++) {
          proxima[j] = Math.min(proxima[j-1] + 1, linha[j] + 1, linha[j-1] + (termo[i-1] === palavra[j-1] ? 0 : 1));
        }
        linha = proxima;
      }
      return linha[palavra.length] <= 1;
    }

    /** busca de destino — prioridade da sugestao. */
    function prioridadeDaSugestao(consulta, item) {
      /** busca de destino — normalizar. */
      const normalizar = valor => normalizarTextoDeBusca(valor).replace(/[,–—-]+/g, ' ').replace(/\s+/g, ' ').trim();
      const busca = normalizar(consulta);
      const nome = normalizar(item.nomeBusca || item.name);
      const local = normalizar(item.regiaoBusca);
      if (nome === busca || (local && `${nome} ${local}` === busca)) {
        return ['Município', 'Cidade'].includes(item.type) ? 0 : 1;
      }
      if (nome.startsWith(busca)) return 2;
      // Prefer every requested name token over a match on only the first word (e.g. PRF Paranaíba).
      /** busca de destino — tokens. */
      const tokens = valor => valor.split(/[^a-z0-9]+/).filter(p => p && !['de','do','da','dos','das','em','no','na','nos','nas','e','para'].includes(p));
      const pedidos = tokens(busca);
      const nomeTokens = new Set(tokens(nome));
      if (pedidos.length > 1 && pedidos.every(p => nomeTokens.has(p))) return 2;
      if (nome.includes(busca)) return 3;
      const detalhes = tokens(normalizar([item.detail, item.regiaoBusca].filter(Boolean).join(' ')));
      if (pedidos.length && pedidos.every(p => [...nomeTokens, ...detalhes].some(w => w.includes(p)))) return 4;
      return 5;
    }

    /** busca de destino — buscar pontos cadastrados. */
    function buscarPontosCadastrados(consulta, incluirInfraestrutura) {
      const termos = normalizarTextoDeBusca(consulta).split(/\s+/).map(normalizarTermoDePonto).filter(termo => termo && !['de','do','da','dos','das','em','no','na','nos','nas','e','para'].includes(termo));
      if (!termos.length) return [];
      const aprovados = new Set(['official', 'verified', 'admin_verified']);
      const tiposServico = {
        restaurant:'Restaurante', snack_bar:'Lanchonete', cabana:'Cabana', dealership:'Concessionária',
        tire_shop:'Borracharia', truck_workshop:'Oficina mecânica', auto_electrician:'Autoelétrico',
        truck_accessories:'Acessórios', road_support_base:'Base de apoio', truck_gate:'Portaria de carga ou descarga', parking:'Estacionamento', weigh_station:'Balança fixa'
      };
      const icones = {
        'Base policial':'local_police', 'Posto de combustível':'local_gas_station', Pedágio:'toll', Viaduto:'alt_route',
        Radar:'speed_camera', 'Lombada':'speed_bump', Restrição:'truck_prohibited', Restaurante:'restaurant',
        Lanchonete:'fastfood', Cabana:'cabin', Concessionária:'store', Borracharia:'tire_repair',
        'Oficina mecânica':'handyman', Autoelétrico:'electrical_services', Acessórios:'shopping_bag',
        'Base de apoio':'support', Estacionamento:'local_parking', 'Balança fixa':'weigh_scale'
      };
      const resultados = [];
      const vistos = new Set();
      /** busca de destino — adicionar. */
      const adicionar = (row, tipo, ponto, titulo = '') => {
        if (!incluirInfraestrutura && ['Radar', 'Pedágio', 'Viaduto', 'Balança fixa'].includes(tipo)) return;
        if (!row || !aprovados.has(String(row.verification_status || '').toLowerCase()) || !ponto?.every(Number.isFinite)) return;
        const nome = String(titulo || row.name || row.road_name || tipo).trim();
        if (!nome) return;
        const localidade = row.city || row.location?.city || row.address?.city || row.locality || row.municipality;
        const uf = row.state_code || row.location?.state_code || row.address?.state_code || row.state;
        const detalhe = [tipo, row.road_name, row.km && 'KM ' + row.km, localidade, uf, row.description]
          .filter(Boolean).join(' · ');
        const textoBusca = normalizarTextoDeBusca([nome, detalhe, row.record_type, row.alert_type, row.hazard_type].filter(Boolean).join(' '));
        const palavrasBusca = textoBusca.split(/[^a-z0-9]+/).map(normalizarTermoDePonto).filter(Boolean);
        const tipoEhPosto = tipo === 'Posto de combustível' || String(row.record_type || '').toLowerCase() === 'fuel_station';
        if (!termos.every(termo => (termo === 'posto' && tipoEhPosto) || palavrasBusca.some(palavra => termoDeBuscaAproximado(termo, palavra)))) return;
        const coordenadaKey = ponto.map(valor => Number(valor).toFixed(4)).join(',');
        const chave = `${tipo}:${row.id || `${normalizarTextoDeBusca(nome)}:${coordenadaKey}`}`;
        if (vistos.has(chave)) return;
        vistos.add(chave);
        const nomeNormalizado = normalizarTextoDeBusca(nome);
        const cidadeNormalizada = normalizarTextoDeBusca(localidade);
        const termosNome = termos.filter(termo => nomeNormalizado.split(/[^a-z0-9]+/).some(palavra => normalizarTermoDePonto(palavra).includes(termo))).length;
        const termosCidade = termos.filter(termo => cidadeNormalizada.split(/[^a-z0-9]+/).some(palavra => normalizarTermoDePonto(palavra).includes(termo))).length;
        const pontuacao = termosNome + termosCidade === termos.length ? 0 : termosNome + termosCidade > 0 ? 1 : 2;
        resultados.push({name:nome, value:[nome,localidade,uf].filter(Boolean).join(' — '), type:tipo, detail:detalhe, coordinates:ponto.map(Number), icon:icones[tipo] || 'place', score:pontuacao});
      };

      for (const row of policeBaseRows) adicionar(row, 'Base policial', restrictionCoordinates(row));
      for (const row of combinarPedagios(pedagiosAnttDisponiveis)) adicionar(row, 'Pedágio', restrictionCoordinates(row));
      for (const row of fixedRoadAlertRows) {
        const radar = tipoAlertaFixo(row) === 'radar';
        if (!radar && tipoAlertaFixo(row) !== 'speed_bump') continue;
        if ((row.valid_from && Date.parse(row.valid_from) > Date.now()) || (row.valid_until && Date.parse(row.valid_until) <= Date.now())) continue;
        adicionar(row, radar ? 'Radar' : 'Lombada', restrictionCoordinates(row));
      }
      for (const row of roadsidePlaceRows) {
        const tipo = tiposServico[String(row.record_type || '').toLowerCase()];
        if (tipo) adicionar(row, tipo, restrictionCoordinates(row));
      }
      for (const row of officialRoadRows) adicionar(row, 'Restrição', restrictionCoordinates(row), row.name || row.road_name || row.description || 'Restrição rodoviária');
      for (const row of clearanceRows) adicionar(row, 'Viaduto', [Number(row.latitude), Number(row.longitude)]);
      for (const row of fuelStations) {
        const ponto = [Number(row.location?.latitude), Number(row.location?.longitude)];
        adicionar(row, 'Posto de combustível', ponto);
      }
      return resultados.sort((a,b) => prioridadeDaSugestao(consulta, a) - prioridadeDaSugestao(consulta, b)
        || a.score - b.score || a.name.localeCompare(b.name, 'pt-BR')).slice(0, 6);
    }

    let catalogoMunicipios;

    /** busca de destino — carregar catalogo municipios. Operações: faz uma consulta de rede. Caminhos: ./dados/municipios.json. */
    function carregarCatalogoMunicipios() {
      catalogoMunicipios ??= fetch('./dados/municipios.json', {signal: AbortSignal.timeout(4000)})
        .then(resposta => {
          if (!resposta.ok) throw new Error('Catálogo de municípios indisponível');
          return resposta.json();
        })
        .then(municipios => municipios.map(item => ({...item, busca: normalizarTextoDeBusca(item.nome)})))
        .catch(() => {
          catalogoMunicipios = undefined;
          return [];
        });
      return catalogoMunicipios;
    }

    /** busca de destino — buscar municipios. */
    async function buscarMunicipios(consulta) {
      const termos = normalizarTextoDeBusca(consulta).replace(/[,–—]/g, ' ').split(/\s+/);
      const catalogo = await carregarCatalogoMunicipios();
      const exatos = [];
      const prefixos = [];
      for (const municipio of catalogo) {
        const {busca, uf} = municipio;
        const comUf = termos.length > 1 && termos.at(-1) === uf.toLowerCase();
        const nome = (comUf ? termos.slice(0, -1) : termos).join(' ');
        if (busca === nome) exatos.push(municipio);
        else if (busca.startsWith(nome)) prefixos.push(municipio);
      }
      return [...exatos, ...prefixos].slice(0, 6);
    }

    let marcadorDestinoPesquisa = null;
    let sequenciaDestinoPesquisa = 0;

    /** busca de destino — limpar destino pesquisa. */
    function limparDestinoPesquisa() {
      sequenciaDestinoPesquisa++;
      if (marcadorDestinoPesquisa && map?.hasLayer(marcadorDestinoPesquisa)) map.removeLayer(marcadorDestinoPesquisa);
      marcadorDestinoPesquisa = null;
    }

    /** busca de destino — zoom destino pesquisa. */
    function zoomDestinoPesquisa(tipo) {
      return ['Município','Cidade'].includes(tipo) ? 12 : 16;
    }

    /** busca de destino — mostrar destino pesquisa. Operações: atualiza o conteúdo da tela, ajusta a área visível do mapa, pode exibir avisos. */
    async function mostrarDestinoPesquisa(item, campo) {
      limparDestinoPesquisa();
      if (!map || document.body.classList.contains('navigation-mode')) return;
      const token = sequenciaDestinoPesquisa;
      const texto = campo.value;
      /** busca de destino — ainda valido. */
      const aindaValido = () => token === sequenciaDestinoPesquisa && campo.value === texto &&
        !document.body.classList.contains('navigation-mode');
      try {
        const coords = item.coordinates || lerCoordenadas(texto) || await buscarEndereco(texto, 'destination');
        if (!aindaValido()) return;
        const ponto = pontoParaCampoAdmin(coords);
        if (!ponto) throw erroDeRota('place-not-found','destination');
        const latLng = [ponto.lat,ponto.lng];
        selectedRoutePointCoordinates.set(campo.id, latLng);
        mapFollowEnabled = false;
        limparDestaqueRegistroAdmin();
        marcadorDestinoPesquisa = L.marker(latLng, {
          icon:L.divIcon({className:'route-destination-pin',html:'<span class="material-symbol" aria-hidden="true">location_on</span>',iconSize:[36,44],iconAnchor:[18,42]}),
          title:item.name || texto,zIndexOffset:1500
        }).addTo(map);
        const label = document.createElement('strong'); label.textContent = item.name || texto;
        marcadorDestinoPesquisa.bindTooltip(label,{direction:'top',offset:[0,-36],permanent:true});
        const zoom = zoomDestinoPesquisa(item.type);
        map.invalidateSize({pan:false});
        const rect = map.getContainer().getBoundingClientRect();
        const panel = document.querySelector('.route-box')?.getBoundingClientRect();
        let left=28, top=76, right=28, bottom=80;
        if (panel?.width && panel.height) {
          if (panel.width < rect.width * .55 && panel.height > panel.width) left = Math.max(left,panel.right-rect.left+20);
          else top = Math.max(top,Math.min(panel.bottom-rect.top+20,rect.height-110));
        }
        if (left+right >= rect.width-50) left=28;
        if (top+bottom >= rect.height-50) { top=28; bottom=28; }
        map.fitBounds(L.latLngBounds([latLng,latLng]),{maxZoom:zoom,paddingTopLeft:[left,top],paddingBottomRight:[right,bottom],animate:false});
      } catch (error) {
        if (aindaValido()) aviso('Não foi possível localizar o destino no mapa. Confira o nome e a conexão ou escolha outra sugestão.', 'warn');
      }
    }

    /** busca de destino — adicionar opcao de pesquisa. Operações: atualiza o conteúdo da tela, registra eventos. */
    function adicionarOpcaoDePesquisa(lista, campo, item, fonte, consulta) {
      const opcao = document.createElement('button');
      opcao.type = 'button';
      opcao.className = 'suggestion-item';
      opcao.setAttribute('role', 'option');
      const iconTemplate = document.createElement('template');
      iconTemplate.innerHTML = roadPointIconHtml(item.icon || 'location_on');
      const icone = iconTemplate.content.firstElementChild;
      const texto = document.createElement('span');
      texto.className = 'suggestion-copy';
      const nome = document.createElement('span');
      nome.className = 'suggestion-label';
      nome.textContent = item.name;
      const detalhe = document.createElement('span');
      detalhe.className = 'suggestion-meta';
      detalhe.textContent = [fonte, item.type, item.detail].filter(Boolean).join(' · ');
      texto.append(nome, detalhe);
      opcao.append(icone, texto);
      opcao.addEventListener('click', () => {
        if (campo.id.startsWith('stopInput')) {
          clearTimeout(stopSuggestionTimers.get(campo.id));
          stopSuggestionControllers.get(campo.id)?.abort();
        } else {
          clearTimeout(suggestionTimer);
          suggestionController?.abort();
        }
        campo.value = item.value || item.name;
        if (item.coordinates) selectedRoutePointCoordinates.set(campo.id, item.coordinates);
        else selectedRoutePointCoordinates.delete(campo.id);
        if (campo.id === 'destinationInput') {
          selectedFixedRouteDestination = null;
          void mostrarDestinoPesquisa(item, campo);
        }
        sincronizarBotaoLimparCampo(campo);
        document.querySelectorAll('.destination-search .suggestion-list.open, .stop-search .suggestion-list.open, .origin-search .suggestion-list.open')
          .forEach(outraLista => outraLista.classList.remove('open'));
      });
      const prioridade = prioridadeDaSugestao(consulta, item);
      opcao.dataset.prioridade = prioridade;
      inserirSugestaoOrdenada(lista, opcao, prioridade);
    }

    function inserirSugestaoOrdenada(lista, opcao, prioridade) {
      opcao.dataset.prioridade = prioridade;
      const seguinte = Array.from(lista.children).find(el => Number(el.dataset.prioridade ?? 99) > prioridade);
      lista.insertBefore(opcao, seguinte || null);
    }

    /** busca de destino — carregar sugestoes destino. Operações: faz uma consulta de rede. */
    async function carregarSugestoesDestino(consulta, inputId = 'destinationInput', listaId = 'destinationSuggestions') {
      const campo = document.getElementById(inputId);
      const lista = document.getElementById(listaId);
      if (!campo || !lista || pareceEmailEmBuscaGps(consulta) || limparEmailDeBuscaGps(campo,true)) return;
      const ehParada = inputId.startsWith('stopInput');
      const controladorAnterior = ehParada ? stopSuggestionControllers.get(inputId) : suggestionController;
      controladorAnterior?.abort();
      const controlador = new AbortController();
      if (ehParada) stopSuggestionControllers.set(inputId, controlador);
      else suggestionController = controlador;
      lista.replaceChildren();
      for (const ponto of buscarPontosCadastrados(consulta, ehParada)) {
        adicionarOpcaoDePesquisa(lista, campo, ponto, 'Cadastrado no GPS', consulta);
      }
      // As fichas sem portaria abrem apenas para consulta, nunca como coordenada.
      if (inputId === 'destinationInput') window.empresasGPS?.sugerir(lista, campo, consulta, controlador.signal);
      lista.classList.toggle('open', lista.childElementCount > 0);
      void buscarMunicipios(consulta).then(municipios => {
        if (controlador.signal.aborted || campo.value.trim() !== consulta) return;
        for (const {nome, uf} of municipios) {
          adicionarOpcaoDePesquisa(lista, campo, {
            name: `${nome} – ${uf}`,
            value: `${nome}, ${uf}, Brasil`,
            type: 'Município',
            nomeBusca: nome,
            regiaoBusca: uf,
            icon: 'location_city'
          }, 'IBGE', consulta);
        }
        lista.classList.toggle('open', lista.childElementCount > 0);
      });
      try {
        const parametros = new URLSearchParams({q:consulta, lang:'pt', limit:'7', countrycode:'BR'});
        const url = `https://photon.komoot.io/api/?${parametros.toString()}`;
        const resposta = await fetch(url, {headers: {'Accept': 'application/geo+json'}, signal: controlador.signal});
        if (!resposta.ok) throw new Error('Busca indisponível');
        const dados = await resposta.json();
        if (controlador.signal.aborted) return;
        const resultados = Array.isArray(dados.features) ? dados.features : [];
        for (const resultado of resultados) {
          const propriedades = resultado.properties || {};
          const coordenadas = resultado.geometry?.coordinates || [];
          const ponto = [Number(coordenadas[1]), Number(coordenadas[0])];
          if (!ponto.every(Number.isFinite)) continue;
          const cidade = propriedades.city || propriedades.locality || propriedades.county || '';
          const estado = propriedades.state || '';
          const nomeCurto = String(propriedades.name || propriedades.street || propriedades.city || '').trim();
          if (!nomeCurto) continue;
          const tipoLocal = String(propriedades.osm_value || propriedades.type || '').toLowerCase();
          const camada = String(propriedades.type || '').toLowerCase();
          const resultadoCidade = ['city','town','village','municipality','hamlet'].includes(tipoLocal)
            || ['city','locality'].includes(camada) && Boolean(cidade || estado);
          const infraestrutura = ['speed_camera','fixed_speed_camera','toll_booth','toll_gantry','viaduct','bridge'].includes(tipoLocal)
            || propriedades.osm_key === 'bridge'
            || /^(?:radar|viaduto|pedagio|praca de pedagio|portico de pedagio)\b/.test(normalizarTextoDeBusca(nomeCurto));
          if (!ehParada && !resultadoCidade && infraestrutura) continue;
          const localidadeCompleta = [cidade && cidade !== nomeCurto ? cidade : '', estado].filter(Boolean).join(', ');
          const nomeExibido = resultadoCidade
            ? [nomeCurto, estado].filter(Boolean).join(', ')
            : nomeCurto;
          const valorSelecionado = resultadoCidade
            ? [nomeCurto, estado].filter(Boolean).join(', ')
            : [nomeCurto, localidadeCompleta].filter(Boolean).join(' — ');
          const detalheLocal = [localidadeCompleta, propriedades.country].filter(Boolean).join(' · ');
          const nomeNormalizado = normalizarTextoDeBusca(nomeExibido);
          const duplicado = Array.from(lista.querySelectorAll('.suggestion-label')).some(rotulo =>
            normalizarTextoDeBusca(rotulo.textContent) === nomeNormalizado
          );
          if (duplicado) continue;
          adicionarOpcaoDePesquisa(lista, campo, {
            name:nomeExibido,
            value:valorSelecionado || nomeCurto,
            detail:detalheLocal,
            type:resultadoCidade ? 'Cidade' : 'Endereço ou local',
            nomeBusca:nomeCurto,
            regiaoBusca:resultadoCidade ? estado : '',
            icon:'location_on',
            coordinates:ponto
          }, 'OpenStreetMap · Photon', consulta);
        }
        lista.classList.toggle('open', lista.childElementCount > 0);
      } catch (error) {
        if (error.name !== 'AbortError') lista.classList.toggle('open', lista.childElementCount > 0);
      }
    }

    /** busca de destino — atualizar sugestoes abertas. */
    function atualizarSugestoesAbertas() {
      for (const [inputId, listaId] of [['originInput','originSuggestions'],['destinationInput','destinationSuggestions']]) {
        const campo = document.getElementById(inputId);
        const lista = document.getElementById(listaId);
        const consulta = campo?.value.trim() || '';
        if (campo && lista && consulta.length >= 3 && (document.activeElement === campo || lista.classList.contains('open'))) {
          void carregarSugestoesDestino(consulta, inputId, listaId);
        }
      }
      for (const campo of document.querySelectorAll('#stopsContainer input[id^="stopInput"]')) {
        const lista = document.getElementById(`stopSuggestions${campo.id.slice('stopInput'.length)}`);
        const consulta = campo.value.trim();
        if (lista && consulta.length >= 3 && (document.activeElement === campo || lista.classList.contains('open'))) {
          void carregarSugestoesDestino(consulta, campo.id, lista.id);
        }
      }
    }

    /** busca de destino — agendar sugestoes parada. Operações: agenda uma ação. */
    function agendarSugestoesParada(id, atraso = 700) {
      const campo = document.getElementById(`stopInput${id}`);
      const lista = document.getElementById(`stopSuggestions${id}`);
      if (!campo || !lista) return;
      document.querySelectorAll('.origin-search .suggestion-list.open, .destination-search .suggestion-list.open, .stop-search .suggestion-list.open')
        .forEach(outraLista => { if (outraLista !== lista) outraLista.classList.remove('open'); });
      clearTimeout(stopSuggestionTimers.get(campo.id));
      stopSuggestionControllers.get(campo.id)?.abort();
      const consulta = campo.value.trim();
      if (consulta.length < 3) {
        lista.classList.remove('open');
        return;
      }
      stopSuggestionTimers.set(campo.id, setTimeout(() => {
        void carregarSugestoesDestino(consulta, campo.id, lista.id);
      }, atraso));
    }

    /** busca de destino — cancelar sugestoes de paradas. */
    function cancelarSugestoesDeParadas() {
      for (const timer of stopSuggestionTimers.values()) clearTimeout(timer);
      for (const controller of stopSuggestionControllers.values()) controller.abort();
      stopSuggestionTimers.clear();
      stopSuggestionControllers.clear();
    }


/** Abre somente a pesquisa externa. No Android, a WebView intercepta a URL na mesma janela. */
function prepararBuscaEmpresa(form) {
  if (!navigator.onLine) {
    aviso('Conecte-se à internet para pesquisar empresas no Google Maps.', 'warn');
    return false;
  }
  form.elements.query.value = form.elements.query.value.trim();
  form.target = isNativeAndroidApp() ? '_self' : '_blank';
  return Boolean(form.elements.query.value);
}

/** Abre a consulta sem exigir que o motorista digite um destino provisório. */
function abrirBuscaEmpresa() {
  dismissMainMenu();
  if (document.body.classList.contains('navigation-mode')) {
    aviso('Encerre a navegação e pare o veículo para pesquisar uma empresa.', 'warn');
    return;
  }
  expandirBuscaDeRota();
  document.getElementById('companySearch').open = true;
  document.getElementById('companyQuery').focus();
}
