/* DETALHES E PEDAGIOS */
/** Reúne os pontos de interesse do trajeto selecionado. Operações: atualiza o conteúdo da tela, faz uma consulta de rede. Elementos: #routeDetails. Caminhos: https. */
async function loadRouteDetails(route) {
    routeLookup?.abort();
    const lookup = new AbortController();
    routeLookup = lookup;
    basesPoliciaisNaRota = [];
    chavesBasesPoliciaisNaRota = new Set();
    indiceProgressoRotaPolicial = criarIndiceProgressoDaRota(route);
    consultaBasesPoliciaisConcluida = false;
    consultaBasesPoliciaisIncompleta = false;
    const details = document.getElementById("routeDetails");
    routeDetailsLayer.clearLayers();
    const endCoordinate = route.geometry.coordinates.at(-1);
    if (endCoordinate && !document.body.classList.contains('navigation-mode')) L.marker([endCoordinate[1], endCoordinate[0]], {icon:L.divIcon({className:"route-destination-pin",html:"<span class=\"material-symbol\" aria-hidden=\"true\">location_on</span>",iconSize:[36,44],iconAnchor:[18,42]}),title:"Destino da rota"}).bindPopup("Destino da rota").addTo(routeDetailsLayer);
    details.textContent = "Buscando acidentes, viadutos, pedágios e superfície ao longo do trajeto…";
    verificarRestricoesDaRota(route);
    quantidadeBases = 0;
    resumoBases = "Buscando bases policiais próximas ao percurso…";
    avisoBasesFalado = false;
    exibirBasesNaNavegacao();
    /** detalhes e pedagios — route nearby. */
    const routeNearby = (lat,lon,maxMeters=450) => {
      const coords=route.geometry.coordinates || [], stride=Math.max(1,Math.floor(coords.length/320)), rad=Math.PI/180;
      for (let i=0;i<coords.length;i+=stride) { const [x,y]=coords[i]; const dy=(y-lat)*111320, dx=(x-lon)*111320*Math.cos(lat*rad); if (Math.hypot(dx,dy)<=maxMeters) return true; }
      return false;
    };
    const projected = route.geometry.coordinates.map(([lon,lat]) => L.CRS.EPSG3857.project(L.latLng(lat,lon)));
    const samples = L.LineUtil.simplify(projected, 175).map(point => L.CRS.EPSG3857.unproject(point));
    const routeEdges = new Set();
    for (const leg of route.legs ?? []) {
      const nodes = leg.annotation?.nodes ?? [];
      for (let i = 1; i < nodes.length; i++) {
        routeEdges.add(Math.min(nodes[i-1],nodes[i]) + "/" + Math.max(nodes[i-1],nodes[i]));
      }
    }
    const seen = new Set();
    let bases = 0;
    let dirt = 0;
    const truck = obterPerfilCaminhao();
    const viadutosNaRota = clearanceRows.filter(row => routeNearby(row.latitude,row.longitude,500));
    const catalogoEscape = carregarAreasDeEscape();
    const pedagiosAntt = await carregarPedagiosAntt();
    if (lookup.signal.aborted) return;
    const pedagiosNaRota = combinarPedagios(pedagiosAntt)
      .map(row => ({row, progresso: pontosDeProgressoDaRota(restrictionCoordinates(row), 150)[0]}))
      .filter(item => Number.isFinite(item.progresso))
      .sort((a,b) => a.progresso - b.progresso)
      .map(item => ({...item.row, progresso_rota_m: item.progresso}));
    let acidentesNaRota=[];
    if(currentUser&&db){try{
      const cutoff=Date.now()-PENDING_REPORT_MAX_AGE;
      if (!relatosAoVivoConfirmados || !navigator.onLine) await refreshReports();
      if(lookup.signal.aborted) return;
      const relatosNaRota=communityRoadReports.filter(row=>horarioDoRelato(row)>=cutoff&&row.location&&routeNearby(row.location.latitude,row.location.longitude,700));
      acidentesNaRota=relatosNaRota.filter(row=>row.kind==='acidente');
    }catch(error){console.warn('Acidentes recentes indisponíveis:',error.code||error.message);}}
    const axleCount=Number(truck.axles||0);
    const resumoPedagios = resumirTarifasPedagios(pedagiosNaRota, axleCount);
    let failures = 0;
    /** detalhes e pedagios — atualizar resumo bases. */
    const atualizarResumoBases = () => {
      quantidadeBases = bases;
      if (failures && !bases) {
        resumoBases = "Consulta de bases policiais incompleta.";
      } else {
        resumoBases = bases + (bases === 1 ? " base policial mapeada" : " bases policiais mapeadas") +
          " perto do trajeto." + (failures ? " Consulta parcial." : "");
      }
      exibirBasesNaNavegacao();
    };
    for (const row of policeBaseRows) {
      if (!['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase())) continue;
      const point = restrictionCoordinates(row);
      if (!point || !routeNearby(point[0], point[1], 750)) continue;
      const chaveBase = point.map(valor => Number(valor).toFixed(4)).join(',');
      if (chavesBasesPoliciaisNaRota.has(chaveBase)) continue;
      chavesBasesPoliciaisNaRota.add(chaveBase);
      basesPoliciaisNaRota.push({point:point.map(Number),nome:row.name || 'Base policial cadastrada',progressos:pontosDeProgressoDaRota(point)});
      bases++;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = row.name || 'Base policial cadastrada';
      const detail = document.createElement('p');
      detail.textContent = [row.road_name, row.km != null && String(row.km).trim() !== '' ? 'KM ' + row.km : '', row.city, row.state_code, row.description].filter(Boolean).join(' · ');
      popup.append(title, detail);
      registrarPontoEditavel(L.marker(point, {icon:L.divIcon({className:'police-base-icon',html:roadPointIconHtml('local_police'),iconSize:[34,34],iconAnchor:[17,17]}),title:row.name||'Base policial cadastrada',zIndexOffset:1500,routePoliceBase:true}).bindPopup(popup),row).addTo(routeDetailsLayer);
    }
    for (let start = 0; start < samples.length - 1; start += 179) {
      if (lookup.signal.aborted) return;
      const corridor = samples.slice(start,start + 180).map(p => p.lat.toFixed(5) + "," + p.lng.toFixed(5)).join(",");
      const surface = "unpaved|dirt|earth|ground|gravel|fine_gravel|compacted|sand|mud|laterite";
      const query = '[out:json][timeout:20];(nwr(around:750,' + corridor +
        ')["amenity"="police"];way(around:750,' + corridor +
        ')["highway"]["surface"~"^(' + surface + ')$"];);out geom;';
      try {
        const response = await fetch("https://overpass-api.de/api/interpreter?data=" + encodeURIComponent(query),
          {signal:AbortSignal.any([lookup.signal, AbortSignal.timeout(28000)])});
        if (!response.ok) throw new Error("Overpass indisponível");
        const result = await response.json();
        if (lookup.signal.aborted) return;
        if (result.remark) failures++;
        for (const item of result.elements) {
          const key = item.type + "/" + item.id;
          if (seen.has(key)) continue;
          seen.add(key);
          if (item.tags?.amenity === "police") {
            const point = item.lat != null ? item : (item.geometry || item.members?.flatMap(member => member.geometry || []))?.[0];
            if (!point) continue;
            const row=aplicarCorrecaoCatalogo({id:item.type+'/'+item.id,record_type:'police_base',name:item.tags.name||'Base policial mapeada',latitude:Number(point.lat),longitude:Number(point.lon)},'osm-policia');
            if(!row) continue;
            const coordenadaBase = restrictionCoordinates(row);
            const chaveBase = coordenadaBase.map(valor => valor.toFixed(4)).join(',');
            if (chavesBasesPoliciaisNaRota.has(chaveBase) || basesPoliciaisNaRota.some(base =>
              distanciaBasesPoliciaisMetros(base.point,coordenadaBase) <= 150)) continue;
            chavesBasesPoliciaisNaRota.add(chaveBase);
            const nomeBase = row.name || 'Base policial mapeada';
            basesPoliciaisNaRota.push({point:coordenadaBase,nome:nomeBase,progressos:pontosDeProgressoDaRota(coordenadaBase)});
            bases++;
            registrarPontoEditavel(L.marker(coordenadaBase, {
              icon: L.divIcon({className:"police-base-icon", html:roadPointIconHtml("local_police"), iconSize:[34,34], iconAnchor:[17,17]}),
              title: nomeBase,
              zIndexOffset: 1500,
              routePoliceBase: true
            })
              .bindPopup(textoSeguro(nomeBase)),row).addTo(routeDetailsLayer);
            continue;
          }
          if (!item.nodes || !item.geometry) continue;
          let matched = false;
          for (let i = 1; i < item.nodes.length; i++) {
            const a = item.nodes[i-1], b = item.nodes[i];
            if (!routeEdges.has(Math.min(a,b) + "/" + Math.max(a,b))) continue;
            matched = true;
            // A superfície continua entrando no resumo, sem poluir o mapa de navegação com marcadores/linhas extras.
          }
          if (matched) dirt++;
        }
        if (bases) atualizarResumoBases();
      } catch {
        failures++;
      }
    }
    if (lookup.signal.aborted) return;
    if (samples.length < 2) failures++;
    consultaBasesPoliciaisConcluida = true;
    consultaBasesPoliciaisIncompleta = failures > 0;
    atualizarResumoBases();
    const areasDeEscape = await catalogoEscape;
    if (lookup.signal.aborted) return;
    const proximas = areasDeEscape?.registros.map(row=>aplicarCorrecaoCatalogo(row,'escape')).filter(Boolean).filter(area =>
      pontosDeProgressoDaRota(restrictionCoordinates(area), 150).length > 0
    ) || [];
    const totais = [
      rotuloContagem(bases, 'base policial', 'bases policiais'),
      rotuloContagem(acidentesNaRota.length, 'acidente recente', 'acidentes recentes'),
      rotuloContagem(viadutosNaRota.length, 'viaduto', 'viadutos'),
      ...(routeEdges.size ? [rotuloContagem(dirt, 'trecho sem pavimento', 'trechos sem pavimento')] : [])
    ];
    details.replaceChildren(criarSecaoResumoRota('No trajeto', [
      totais.join(' · '),
      failures ? 'Parte da consulta de superfície está indisponível.' : '',
      !routeEdges.size ? 'O serviço de rota não forneceu dados para comparar o pavimento.' : ''
    ]));
    if (pedagiosNaRota.length) {
      const secao = criarSecaoResumoRota('Pedágios', [
        rotuloContagem(pedagiosNaRota.length, 'ponto próximo à rota', 'pontos próximos à rota'),
        resumoPedagios.texto
      ]);
      const lista = document.createElement('ul');
      for (const praca of pedagiosNaRota) {
        const item = document.createElement('li');
        item.textContent = descreverPedagioNaRota(praca, axleCount);
        lista.append(item);
      }
      secao.append(lista);
      const nota = document.createElement('p');
      nota.className = 'small';
      nota.textContent = 'Estimativa de tarifa integral por proximidade ao trajeto, sem aplicar descontos ou eixos suspensos. Confirme o sentido de cobrança e a tarifa vigente. A lista pode estar incompleta.';
      secao.append(nota);
      details.append(secao);
    } else {
      details.append(criarSecaoResumoRota('Pedágios', ['Nenhum ponto identificado no catálogo disponível. Isso não confirma uma rota sem cobrança.']));
    }
    if (proximas.length) details.append(criarSecaoResumoRota('Áreas de escape', proximas.map(descreverAreaDeEscape)));
    verificarRestricoesDaRota(route);
  }

  let catalogoAreasDeEscape;
  let catalogoAreasDeEscapeCarregado = null;
  let rotaIndiceAreasDeEscape = null;
  let indiceAreasDeEscape = null;
  const ZOOM_AREAS_DE_ESCAPE = 14;
  const DISTANCIA_AREA_DE_ESCAPE_ROTA_METROS = 150;

  /** detalhes e pedagios — carregar areas de escape. Operações: faz uma consulta de rede. Caminhos: ./dados/areas-de-escape-antt.json. */
  function carregarAreasDeEscape() {
    catalogoAreasDeEscape ??= fetch('./dados/areas-de-escape-antt.json', {signal: AbortSignal.timeout(5000)})
      .then(resposta => {
        if (!resposta.ok) throw new Error('Catálogo de áreas de escape indisponível');
        return resposta.json();
      })
      .catch(() => {
        catalogoAreasDeEscape = undefined;
        return null;
      });
    return catalogoAreasDeEscape;
  }

  /** detalhes e pedagios — descrever area de escape. */
  function descreverAreaDeEscape(area) {
    return `${area.rodovia}/${area.uf}, km ${area.km.toLocaleString('pt-BR')} · sentido ${area.sentido} · ${area.municipio}`;
  }

  /** detalhes e pedagios — area de escape visivel. */
  function areaDeEscapeVisivel(ponto, zoom, indiceRota) {
    return !!ponto && (zoom >= ZOOM_AREAS_DE_ESCAPE ||
      (!!indiceRota && pontosDeProgressoDaRota(ponto, DISTANCIA_AREA_DE_ESCAPE_ROTA_METROS, indiceRota).length > 0));
  }

  /** detalhes e pedagios — renderizar areas de escape. Operações: atualiza o conteúdo da tela. */
  function renderizarAreasDeEscape(catalogo = catalogoAreasDeEscapeCarregado) {
    if (catalogo) catalogoAreasDeEscapeCarregado = catalogo;
    if (!catalogo || !areasDeEscapeLayer || !map) return;
    const zoom = map.getZoom();
    if (rotaIndiceAreasDeEscape !== currentRoute) {
      rotaIndiceAreasDeEscape = currentRoute;
      indiceAreasDeEscape = null;
    }
    if (zoom < ZOOM_AREAS_DE_ESCAPE && currentRoute && !indiceAreasDeEscape) {
      indiceAreasDeEscape = criarIndiceProgressoDaRota(currentRoute);
    }
    areasDeEscapeLayer.clearLayers();
    for (const original of catalogo.registros) {
      const area=aplicarCorrecaoCatalogo(original,'escape'); if(!area) continue;
      const ponto = restrictionCoordinates(area);
      if (!areaDeEscapeVisivel(ponto, zoom, indiceAreasDeEscape)) continue;
      const popup = document.createElement('div');
      const titulo = document.createElement('strong');
      titulo.textContent = 'Área de escape';
      const local = document.createElement('p');
      local.textContent = descreverAreaDeEscape(area);
      const fonte = document.createElement('a');
      fonte.href = catalogo.fonte;
      fonte.target = '_blank';
      fonte.rel = 'noopener noreferrer';
      fonte.textContent = 'Fonte ANTT';
      popup.append(titulo, local, fonte);
      if (area.observacao) { const nota = document.createElement('p'); nota.textContent = area.observacao; popup.append(nota); }
      registrarPontoEditavel(L.marker(ponto, {title:'Área de escape',icon:L.divIcon({className:'road-asset-marker road-asset-marker--escape',html:roadPointIconHtml('escape_area'),iconSize:[36,36],iconAnchor:[18,18]})})
        .bindPopup(popup),area).addTo(areasDeEscapeLayer);
    }
  }

  let catalogoPedagios;
  let pedagiosAnttDisponiveis = [];
  let indiceTarifasPedagiosDisponivel = null;

  /** detalhes e pedagios — carregar pedagios antt. Operações: faz uma consulta de rede. */
  function carregarPedagiosAntt() {
    const carregar = path => fetch(path, {signal: AbortSignal.timeout(8000)}).then(resposta => {
      if (!resposta.ok) throw new Error('Catálogo de pedágios indisponível');
      return resposta.json();
    });
    catalogoPedagios ??= Promise.all([
      carregar('./dados/pedagios-antt.json').catch(() => null),
      carregar('./dados/pedagios-sp.json').catch(() => null),
      carregar('./dados/tarifas-pedagios-br.json?v=106').catch(() => null)
    ]).then(([federais,estaduais,tarifas]) => {
      let indiceNovo = null;
      try { if(tarifas) indiceNovo = globalThis.TarifasPedagiosGPS.indexar(tarifas); }
      catch(error){console.warn('Tarifas oficiais indisponíveis:',error.message);}
      if(indiceNovo) indiceTarifasPedagiosDisponivel = indiceNovo;
      const indice = indiceTarifasPedagiosDisponivel;
      const pracas=[...(Array.isArray(federais)?federais:[]),...(Array.isArray(estaduais)?estaduais:[])];
      const catalogosCompletos=Array.isArray(federais)&&Array.isArray(estaduais);
      // Uma falha temporária não deve substituir o último conjunto de pontos completo.
      if(!catalogosCompletos && pedagiosAnttDisponiveis.length) { catalogoPedagios=undefined; return pedagiosAnttDisponiveis; }
      if(!catalogosCompletos||!indiceNovo) catalogoPedagios=undefined;
      const hoje=indice?globalThis.TarifasPedagiosGPS.hojeBrasil():null;
      
        // Validadores registram a passagem para fins de controle, não são praças tarifárias.
        pedagiosAnttDisponiveis = pracas.filter(row => row.toll_mode !== 'validator')
          .map(row=>indice?globalThis.TarifasPedagiosGPS.aplicar(row,indice,hoje):row)
          .map(row => ({
          name: row.nome,
          city: row.municipio,
          state_code: row.uf,
          road_name: row.rodovia,
          km: row.km,
          latitude: row.latitude,
          longitude: row.longitude,
          description: [row.concessionaria, row.sentido, row.fonte || 'ANTT'].filter(Boolean).join(' · '),
          toll_price_by_axle: row.toll_price_by_axle,
          tariff_source_url: row.tariff_source_url,
          tariff_source_updated_at: row.tariff_source_updated_at,
          tariff_effective_from: row.tariff_effective_from,
          tariff_checked_at: row.tariff_checked_at,
          tariff_source_name: row.tariff_source_name,
          tariff_note: row.tariff_note,
          toll_mode: row.toll_mode,
          verification_status: 'official'
        }));
        return pedagiosAnttDisponiveis;
      })
      .catch(() => {
        catalogoPedagios = undefined;
        return pedagiosAnttDisponiveis;
      });
    return catalogoPedagios;
  }

  /** detalhes e pedagios — combinar pedagios. */
  function combinarPedagios(pracasAntt) {
    const cadastrados = roadTollRows.map(row => ({row, ponto: restrictionCoordinates(row)}))
      .filter(item => item.ponto);
    const pracas = [...roadTollRows];
    for (const original of pracasAntt) {
      const row=aplicarCorrecaoCatalogo(original,'pedagio'); if(!row) continue;
      const coincidente = cadastrados.some(({row: manual, ponto: [lat, lon]}) =>
        (!manual.state_code || manual.state_code === row.state_code) &&
        distanciaEntrePontos(lat, lon, row.latitude, row.longitude) <= 120
      );
      if (!coincidente) pracas.push(row);
    }
    return pracas;
  }

  /** detalhes e pedagios — rotulo contagem. */
  function rotuloContagem(total, singular, plural) {
    return `${total} ${total === 1 ? singular : plural}`;
  }

  /** detalhes e pedagios — criar secao resumo rota. Operações: atualiza o conteúdo da tela. */
  function criarSecaoResumoRota(titulo, linhas) {
    const secao = document.createElement('div');
    secao.className = 'route-summary-section';
    const rotulo = document.createElement('strong');
    rotulo.textContent = titulo;
    secao.append(rotulo);
    for (const texto of linhas.filter(Boolean)) {
      const linha = document.createElement('p');
      linha.textContent = texto;
      secao.append(linha);
    }
    return secao;
  }

  /** Valor cadastrado por categoria; zero é uma tarifa válida, vazio não é. */
  function tarifaPedagioPorEixo(praca, eixos) {
    if (!Number.isInteger(eixos) || eixos < 2 || eixos > 9) return null;
    const valor = praca.toll_price_by_axle?.[eixos];
    if ((typeof valor === 'number' || typeof valor === 'string' && valor.trim()) &&
        Number.isFinite(Number(valor)) && Number(valor) >= 0) return Number(valor);
    return null;
  }

  /** Município e UF nunca são inferidos de nomes de rodovias ou praças. */
  function descreverPedagioNaRota(praca, eixos) {
    const cidade = String(praca.city || '').trim();
    const uf = String(praca.state_code || '').trim();
    const local = [cidade || 'Município não informado', uf].filter(Boolean).join(' – ');
    const km = praca.km != null && String(praca.km).trim() !== '' ? 'km ' + praca.km : '';
    const modo = praca.toll_mode === 'free_flow' ? 'Free Flow' :
      praca.toll_mode === 'conventional' ? 'Pedágio convencional' : '';
    const distancia = Number.isFinite(praca.progresso_rota_m) ?
      'Aprox. ' + (praca.progresso_rota_m / 1000).toLocaleString('pt-BR', {maximumFractionDigits:1}) + ' km da origem' : '';
    const valor = tarifaPedagioPorEixo(praca, eixos);
    const preco = valor !== null ? valor.toLocaleString('pt-BR', {style:'currency', currency:'BRL'}) :
      Number.isInteger(eixos) && eixos >= 2 && eixos <= 9 ? 'Tarifa não cadastrada para ' + eixos + ' eixos' : 'Configure os eixos para consultar a tarifa';
    const vigencia = valor !== null && praca.tariff_effective_from && praca.tariff_source_name ?
      praca.tariff_source_name + ' · desde ' + praca.tariff_effective_from.split('-').reverse().join('/') : '';
    return [praca.name || 'Praça sem nome', local, praca.road_name, km, modo, distancia, preco, vigencia].filter(Boolean).join(' · ');
  }

  /** detalhes e pedagios — resumir tarifas pedagios. */
  function resumirTarifasPedagios(pracas, eixos) {
    if (!pracas.length) return {texto: '', faltantes: []};
    if (!Number.isInteger(eixos) || eixos < 2 || eixos > 9) {
      return {texto: 'Configure a quantidade de eixos no perfil para estimar o pedágio.', faltantes: []};
    }

    let total = 0;
    const faltantes = [];
    for (const praca of pracas) {
      const valor = tarifaPedagioPorEixo(praca, eixos);
      if (valor !== null) {
        total += valor;
      } else {
        faltantes.push(praca.name || 'Praça sem nome');
      }
    }

    const moeda = total.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
    let texto = '';
    if (!faltantes.length) texto = `Estimativa: ${moeda} (${eixos} eixos).`;
    else if (faltantes.length < pracas.length) texto = `Total parcial: ${moeda} (${eixos} eixos).`;
    else texto = 'Nenhuma tarifa cadastrada para ' + eixos + ' eixos.';
    return {texto, faltantes};
  }

  let officialRoadRows = [];
  let roadTollRows = [];
  let policeBaseRows = [];
  let policeBasePage = 1;
  let policeBaseCenter = null;
  const POLICE_BASE_PAGE_SIZE = 10;
  let roadsidePlaceRows = [];
  let clearanceRows = [];
  const bridgeBulletin = [
    ["11-14", "389,79"], ["11-21", "396,38"], ["11-28", "396,93"],
    ["12-05", "403,60"], ["12-12", "418,37"]
  ].map(([day, km]) => ({
    road_name: "BR-464", state_code: "MG", city: "Delfinópolis–Sacramento",
    description: "Km " + km + " · Interdição nos dois sentidos para manutenção de ponte. Afeta todas as carretas. O desvio do DNIT inclui balsa com capacidade para essas dimensões não informada.",
    valid_from: "2026-" + day + "T07:00:00-03:00",
    valid_until: "2026-" + day + "T17:00:00-03:00",
    verification_status: "verified",
    source: "https://www.gov.br/dnit/pt-br/central-de-conteudos/noticias-alerta-de-servicos/dnit-alerta-para-interdicoes-programadas-na-br-464-mg-entre-delfinopolis-e-sacramento"
  }));
  let officialRoadError = false;
  /** detalhes e pedagios — official source. */
  function officialSource(row) {
    const status = String(row.verification_status ?? "").trim().toLowerCase();
    if (!["official", "verified", "verificado", "verificada"].includes(status)) return null;
    try {
      const url = new URL(row.source_url || row.source);
      return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }

  /** detalhes e pedagios — render official road alerts. Operações: atualiza o conteúdo da tela. Elementos: #officialRoadList. */
  function renderOfficialRoadAlerts() {
    const list = document.getElementById("officialRoadList");
    const height = Number(obterPerfilCaminhao().height_m) || 4.40;
    const length = Number(obterPerfilCaminhao().length_m) || null;
    const now = Date.now();
    /** detalhes e pedagios — date. */
    const date = value => new Date(value).toLocaleString("pt-BR");
    list.replaceChildren();
    if (officialRoadError) list.append("Consulta ao banco indisponível. Confira o boletim incorporado abaixo.");
    for (const row of [...bridgeBulletin, ...officialRoadRows]) {
      const source = officialSource(row);
      if (!source || (row.valid_until && Date.parse(row.valid_until) <= now)) continue;
      const alert = document.createElement("article");
      alert.className = "card";
      const title = document.createElement("strong");
      title.textContent = [row.road_name, row.state_code, row.city].filter(Boolean).join(" · ");
      const change = document.createElement("div");
      change.textContent = row.description;
      const limits = document.createElement("div");
      const impact = [];
      if (row.max_height_m != null) {
        impact.push("Limite de altura " + row.max_height_m + " m");
        if (height != null && height > Number(row.max_height_m)) impact.push("Sua altura excede o limite");
      }
      if (row.max_length_m != null) {
        impact.push("Limite de comprimento " + row.max_length_m + " m");
        const lengths = (length == null ? [25, 30] : [length]).filter(value => value > Number(row.max_length_m));
        if (lengths.length) impact.push("Acima do limite: " + lengths.map(value => value + " m").join(" e "));
      }
      limits.textContent = impact.join(" · ");
      const period = document.createElement("div");
      const start = row.valid_from ? date(row.valid_from) : "início não informado";
      const end = row.valid_until ? date(row.valid_until) : "término não informado";
      period.textContent = (row.valid_from && Date.parse(row.valid_from) > now ? "Previsto · " : "") + start + " → " + end;
      const link = document.createElement("a");
      link.href = source;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Abrir comunicado oficial";
      alert.append(title, change, limits, period, link);
      list.append(alert);
    }
    if (!list.childNodes.length) list.textContent = "Nenhum comunicado verificado com link está disponível nos dados carregados.";
  }

  