/* POSTOS */
/** postos — marcar ponto posto admin. Operações: pode exibir avisos. */
function marcarPontoPostoAdmin() {
      if (!['master', 'admin'].includes(currentAdminRole)) {
        aviso('Acesso administrativo necessário.', 'error');
        return;
      }
      adminPinTarget = 'fuel';
      fecharPaineis();
      aviso('Toque no mapa no local do posto para marcar as coordenadas.', 'ok');
    }

    /** postos — distancia metros postos. */
    function distanciaMetrosPostos(latA, lngA, latB, lngB) {
      return L.latLng(latA, lngA).distanceTo(L.latLng(latB, lngB));
    }

    /** postos — metadados posto osm. */
    function metadadosPostoOSM(item) {
      const tags = item.tags || {};
      const endereco = [
        tags['addr:street'],
        tags['addr:housenumber'],
        tags['addr:suburb'],
        tags['addr:city'],
        tags['addr:state'],
        tags['addr:postcode']
      ].filter(Boolean).join(', ').slice(0, 240);
      const combustiveis = Object.keys(tags)
        .filter(key => key.startsWith('fuel:') && tags[key] === 'yes')
        .map(key => key.slice(5).replaceAll('_', ' '))
        .join(', ').slice(0, 160);
      const nomesServicos = {
        toilets: 'banheiro',
        shower: 'chuveiro',
        restaurant: 'restaurante',
        shop: 'loja',
        car_wash: 'lavagem',
        compressed_air: 'ar para pneus',
        atm: 'caixa eletrônico'
      };
      const servicos = Object.keys(nomesServicos)
        .filter(key => tags[key] === 'yes')
        .map(key => nomesServicos[key])
        .join(', ').slice(0, 200);
      const dados = {
        source: 'openstreetmap',
        osm_type: String(item.type || ''),
        osm_id: String(item.id || '')
      };
      const opcionais = {
        osm_brand: String(tags.brand || '').slice(0, 120),
        osm_operator: String(tags.operator || '').slice(0, 120),
        osm_address: endereco,
        osm_phone: String(tags.phone || tags['contact:phone'] || '').slice(0, 60),
        osm_opening_hours: String(tags.opening_hours || '').slice(0, 120),
        osm_fuel_types: combustiveis,
        osm_services: servicos
      };
      for (const [key, value] of Object.entries(opcionais)) {
        if (value) dados[key] = value;
      }
      return {
        name: String(tags.name || tags.brand || tags.operator || '').trim().slice(0, 120),
        data: dados
      };
    }

    /** postos — buscar postos osmproximos. Operações: agenda uma ação, faz uma consulta de rede. */
    async function buscarPostosOSMProximos(lat, lng, raioMetros = 120) {
      const latTexto = Number(lat).toFixed(6);
      const lngTexto = Number(lng).toFixed(6);
      const raio = Math.max(1, Math.min(500, Math.round(Number(raioMetros) || 120)));
      const query = '[out:json][timeout:10];(node(around:' + raio + ',' + latTexto + ',' + lngTexto + ')["amenity"="fuel"];way(around:' + raio + ',' + latTexto + ',' + lngTexto + ')["amenity"="fuel"];relation(around:' + raio + ',' + latTexto + ',' + lngTexto + ')["amenity"="fuel"];);out center tags;';
      const endpoints = [
        'https://overpass-api.de/api/interpreter',
        'https://overpass.private.coffee/api/interpreter'
      ];
      let resultado = null;
      let ultimoErro = null;
      for (const endpoint of endpoints) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        try {
          const response = await fetch(endpoint + '?data=' + encodeURIComponent(query), {
            signal: controller.signal,
            headers: {'Accept': 'application/json'}
          });
          if (!response.ok) throw new Error('HTTP ' + response.status);
          const dados = await response.json();
          if (!Array.isArray(dados.elements)) throw new Error('Resposta inválida do OpenStreetMap.');
          resultado = dados;
          break;
        } catch (error) {
          ultimoErro = error;
          console.warn('Consulta de postos falhou em uma fonte OpenStreetMap:', error.message || error);
        } finally {
          clearTimeout(timeout);
        }
      }
      if (!resultado) throw ultimoErro || new Error('Fontes de consulta indisponíveis.');
      return resultado.elements.map(item => {
        const ponto = item.center || item;
        if (!Number.isFinite(Number(ponto.lat)) || !Number.isFinite(Number(ponto.lon))) return null;
        return {
          item,
          lat: Number(ponto.lat),
          lng: Number(ponto.lon),
          distance: distanciaMetrosPostos(lat, lng, Number(ponto.lat), Number(ponto.lon))
        };
      }).filter(item => item && item.distance <= raio)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 12);
    }

    /** postos — buscar posto osmproximo. */
    async function buscarPostoOSMProximo(lat, lng) {
      return (await buscarPostosOSMProximos(lat, lng, 120))[0] || null;
    }

    /** postos — persistir posto combustivel. */
    async function persistirPostoCombustivel(ref, lat, lng, name, osmData, city = '', stateCode = '') {
      const anterior = await ref.get();
      const anteriorData = anterior.exists ? anterior.data() : {};
      const registro = {
        location: anteriorData.location || new firebase.firestore.GeoPoint(lat, lng),
        verification_status: 'verified',
        updated_at: firebase.firestore.FieldValue.serverTimestamp()
      };
      if (!anterior.exists) {
        registro.created_by = currentUser.uid;
        registro.created_at = firebase.firestore.FieldValue.serverTimestamp();
      }
      const nomeFinal = String(name || anteriorData.name || '').trim().slice(0, 120);
      if (nomeFinal) registro.name = nomeFinal;
      if (osmData) Object.assign(registro, osmData);
      if (city) registro.city = String(city).trim().slice(0, 80);
      if (stateCode) registro.state_code = String(stateCode).trim().toUpperCase().slice(0, 2);
      const auditRef = db.collection('admin_audit_logs').doc();
      const batch = db.batch();
      batch.set(ref, registro, {merge: true});
      batch.set(auditRef, criarRegistroAuditoria(anterior.exists ? 'update' : 'insert', 'fuel_stations', ref.id, {
        ...anteriorData,
        ...registro,
        name: nomeFinal || registro.name || anteriorData.name || 'Posto sem nome',
        location: registro.location
      }, 'posto de combustível'));
      await batch.commit();
      return anterior.exists;
    }
    let cacheConsultaPostos = {uid:null,at:0};
    let consultaPostosEmCurso = null, proximaConsultaPostos = 0;
    /** postos — consulta postos faixa latitude. */
    function consultaPostosFaixaLatitude(south,north) {
      const GeoPoint = firebase.firestore.GeoPoint;
      return db.collection('fuel_stations').where('verification_status','==','verified').where('location','>=',new GeoPoint(Math.max(-90,south),-180))
        .where('location','<=',new GeoPoint(Math.min(90,north),180)).orderBy('location');
    }
    /** postos — centro consulta postos. */
    function centroConsultaPostos() {
      if (!map) return null;
      if (map.getZoom() >= MIN_ZOOM_PONTOS_MAPA) return map.getCenter();
      if (ultimaPosicaoGps?.coords) return {lat:ultimaPosicaoGps.coords.latitude,lng:ultimaPosicaoGps.coords.longitude};
      return null;
    }
    /** postos — faixa consulta postos. */
    function faixaConsultaPostos(center) {
      const base = Math.round(center.lat*2)/2;
      return {key:String(base),south:base-.8,north:base+.8};
    }
    /** postos — aplicar postos da faixa. Operações: atualiza o conteúdo da tela. */
    function aplicarPostosDaFaixa(cache, center, status) {
      fuelStations = cache.rows.filter(row => distanciaMetrosPostos(center.lat,center.lng,row.location.latitude,row.location.longitude) <= 60000);
      status.textContent = fuelStations.length ? fuelStations.length+' posto(s) verificado(s) em até 60 km.' : 'Nenhum posto da base própria encontrado em até 60 km.';
      if (cache.partial) status.textContent += ' Consulta parcial: amplie a busca manualmente pelo catálogo de referência ou tente outra região.';
      renderFuelStationMarkers(); atualizarRotulosPostosCombustivel(); renderFuelStationList(); atualizarSugestoesAbertas();
    }
    /** postos — carregar postos combustivel. Operações: atualiza o conteúdo da tela. Elementos: #fuelStationStatus. */
    async function carregarPostosCombustivel(reutilizar = false) {
      const status = document.getElementById('fuelStationStatus');
      if (!db) { status.textContent = 'Base de postos indisponível no momento.'; return; }
      const uid = currentUser?.uid ?? null, center = centroConsultaPostos();
      if (!center) { status.textContent = 'Aproxime o mapa ou permita a localização para consultar postos próximos.'; return; }
      const faixa = faixaConsultaPostos(center);
      const cacheValido = cacheConsultaPostos.uid === uid && cacheConsultaPostos.key === faixa.key;
      if (cacheValido && (reutilizar && Date.now()-cacheConsultaPostos.at < 15*60000 || !navigator.onLine || Date.now() < proximaConsultaPostos)) {
        aplicarPostosDaFaixa(cacheConsultaPostos,center,status); return;
      }
      if (!navigator.onLine || Date.now() < proximaConsultaPostos) { status.textContent = 'Postos próximos indisponíveis no momento; catálogo de referência permanece no mapa.'; return; }
      if (consultaPostosEmCurso) return;
      const token = {uid,key:faixa.key}; consultaPostosEmCurso = token;
      status.textContent = 'Carregando postos próximos…';
      try {
        const snapshot = await consultaPostosFaixaLatitude(faixa.south,faixa.north).limit(301).get();
        if ((currentUser?.uid ?? null) !== uid || consultaPostosEmCurso !== token) return;
        const rows = snapshot.docs.slice(0,300).map(doc => ({...doc.data(),id:doc.id,_gpsEditCollection:'fuel_stations'}))
          .filter(row => row.verification_status === 'verified' && Number.isFinite(row.location?.latitude) && Number.isFinite(row.location?.longitude));
        cacheConsultaPostos = {uid,key:faixa.key,at:Date.now(),rows,partial:snapshot.docs.length>=301 || Boolean(snapshot.metadata?.fromCache)};
        const atual = centroConsultaPostos();
        if (atual && faixaConsultaPostos(atual).key === faixa.key) aplicarPostosDaFaixa(cacheConsultaPostos,atual,status);
      } catch (error) {
        if ((currentUser?.uid ?? null) !== uid) return;
        if (String(error.code).endsWith('resource-exhausted')) proximaConsultaPostos = Date.now()+15*60000;
        else proximaConsultaPostos = Date.now()+60000;
        status.textContent = 'Não foi possível atualizar postos próximos. Os dados já carregados permanecem disponíveis.';
        console.warn('Postos indisponíveis:', error.code || error.message);
      } finally {
        if (consultaPostosEmCurso === token) {
          consultaPostosEmCurso = null;
          const atual = centroConsultaPostos();
          if ((currentUser?.uid ?? null) === uid && atual && faixaConsultaPostos(atual).key !== faixa.key) void carregarPostosCombustivel(true);
        }
      }
    }

    let catalogoPostosAnp = [];
    let camadaPostosAnp = null;
    let consultaPostosAnp;

    // O catálogo automático é rodoviário: não incluir postos de bairro.
    // Endereço rodoviário e venda de diesel são indícios, não prova de acesso para carretas.
    /** postos — endereco posto rodoviario. */
    function enderecoPostoRodoviario(address, city) {
      /** postos — norm. */
      const norm = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
      const value = norm(address);
      return /\b(?:RODOVIA|ROD\.?|ESTRADA\s+(?:FEDERAL|ESTADUAL)|(?:BR|AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO|ERS|RSC|MGC|LMG|AMG|CMG|L MG)\s*[- ]?\s*\d{2,4}|ANEL\s+(?:RODO(?:VIARIO)?|VIARIO)|CONTORNO\s+RODOVIARIO)\b/.test(value) ||
        (norm(city) === 'GOVERNADOR VALADARES' && /\bRIO\s*\/?\s*BAHIA\b/.test(value) && /\bKM\b/.test(value));
    }

    /** postos — carregar postos anp. Operações: faz uma consulta de rede. */
    function carregarPostosAnp() {
      consultaPostosAnp ??= Promise.allSettled(
        ['./dados/postos-anp-mg.json','./dados/postos-anp-mt.json','./dados/postos-anp-sp.json','./dados/postos-anp-pr.json','./dados/postos-anp-sul.json','./dados/postos-anp-ms.json','./dados/postos-anp-br-adicionais.json'].map(path =>
          fetch(path,{signal:AbortSignal.timeout(path.endsWith('postos-anp-br-adicionais.json') ? 25000 : 8000)}).then(response => {
            if (!response.ok) throw new Error('HTTP '+response.status);
            return response.json();
          }).then(rows => {
            if (!Array.isArray(rows)) throw new Error('Catálogo inválido');
            return rows;
          })
        )
      ).then(parts => {
        const rows = parts.flatMap(part => part.status === 'fulfilled' ? part.value : []);
        if (parts.every(part => part.status === 'rejected')) throw new Error('Catálogos indisponíveis');
        return rows;
      }).then(rows => {
          if (!Array.isArray(rows)) throw new Error('Catálogo inválido');
          catalogoPostosAnp = rows.filter(row => row.source === 'ANP' && ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'].includes(row.state_code) &&
            row.name && enderecoPostoRodoviario(row.address,row.city) && Array.isArray(row.diesel) &&
            row.diesel.some(product => /diesel/i.test(product)) && restrictionCoordinates(row)?.every(Number.isFinite));
          renderPostosAnp();
        }).catch(error => {
          consultaPostosAnp = undefined;
          console.warn('Catálogo público de postos indisponível:',error.message);
        });
      return consultaPostosAnp;
    }

    /** postos — render postos anp. Operações: atualiza o conteúdo da tela. */
    function renderPostosAnp() {
      if (!map || !fuelStationLayer) return;
      camadaPostosAnp ??= L.layerGroup();
      if (!fuelStationLayer.hasLayer(camadaPostosAnp)) camadaPostosAnp.addTo(fuelStationLayer);
      camadaPostosAnp.clearLayers();
      if (map.getZoom() < Math.max(11,MIN_ZOOM_PONTOS_MAPA)) return;
      const bounds = map.getBounds().pad(.1);
      for (const original of catalogoPostosAnp) {
        const station=aplicarCorrecaoCatalogo(original,'anp'); if(!station) continue;
        const point = restrictionCoordinates(station);
        if (!point || !bounds.contains(point)) continue;
        if (fuelStations.some(manual => {
          const q = restrictionCoordinates(manual);
          return q && distanciaEntrePontos(point[0],point[1],q[0],q[1]) <= 80;
        })) continue;
        const popup = document.createElement('div');
        const title = document.createElement('strong'); title.textContent = station.name;
        const address = document.createElement('p');
        address.textContent = [station.address,station.city,station.state_code].filter(Boolean).join(' · ');
        const products = document.createElement('p');
        products.textContent = (station.diesel || []).join(' · ');
        const note = document.createElement('p');
        note.textContent = ['Fonte: cadastro público ANP.', station.truck_service_note, 'Coordenadas não confirmadas em campo; confirme a entrada, as condições de acesso para o seu veículo e a disponibilidade do combustível.'].filter(Boolean).join(' ');
        popup.append(title,address,products,note);
        globalThis.prePerfisGPS?.montar(popup,station);
        registrarPontoEditavel(L.marker(point,{icon:L.divIcon({className:'fuel-marker',html:roadPointIconHtml('local_gas_station'),iconSize:[36,36],iconAnchor:[18,18]}),title:station.name}).bindPopup(popup),station).addTo(camadaPostosAnp);
      }
    }

    /** Exibe os postos de combustível no mapa. Operações: atualiza o conteúdo da tela. */
    function renderFuelStationMarkers() {
      if (!fuelStationLayer) return;
      fuelStationLayer.clearLayers();
      fuelNameMarkers = [];
      renderPostosAnp();
      if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
      for (const group of agruparPontosFixos(fuelStations, station => [station.location.latitude, station.location.longitude])) {
        const groupedMarker = criarMarcadorGrupoFixo(group, 'postos'); if (groupedMarker) { groupedMarker.addTo(fuelStationLayer); continue; }
        const station = group.rows[0]; const point = [station.location.latitude, station.location.longitude];
        const icon = L.divIcon({
          className: 'fuel-marker',
          html: roadPointIconHtml('local_gas_station'),
          iconSize: [36, 36], iconAnchor: [18, 18]
        });
        const stationName = station.name || 'Posto de combustível';
        const marker = L.marker(point, {icon, title: stationName});
        marker.bindPopup(textoSeguro(stationName));
        const labelName = String(station.name || '').trim();
        const labelIsGeneric = /^posto de combust[ií]vel$/i.test(labelName);
        if (labelName && !labelIsGeneric && station.source !== 'openstreetmap') {
          const labelContent = document.createElement('span');
          labelContent.textContent = labelName;
          marker.bindTooltip(labelContent, {
            permanent: true,
            direction: 'auto',
            offset: [22, 0],
            className: 'fuel-name-label',
            opacity: 1
          });
          fuelNameMarkers.push(marker);
        }
        marker.on('click', () => {
          abrirPainel('fuelPanel');
          void abrirDetalhesPosto(station.id);
        });
        registrarPontoEditavel(marker, station).addTo(fuelStationLayer);
      }

    }

    /** postos — atualizar rotulos postos combustivel. */
    function atualizarRotulosPostosCombustivel() {
      if (!map) return;
      const mostrar = map.getZoom() >= 13;
      for (const marker of fuelNameMarkers) {
        if (mostrar) marker.openTooltip();
        else marker.closeTooltip();
      }
    }

    /** Monta a lista de postos de combustível. Operações: atualiza o conteúdo da tela, registra eventos. Elementos: #fuelStationList. */
    function renderFuelStationList() {
      const list = document.getElementById('fuelStationList');
      if (!list) return;
      list.replaceChildren();
      const center = map?.getCenter();
      const rows = [...fuelStations].sort((a, b) => {
        if (!center) return 0;
        return map.distance(center, L.latLng(a.location.latitude, a.location.longitude))
          - map.distance(center, L.latLng(b.location.latitude, b.location.longitude));
      });
      if (!rows.length) {
        const note = document.createElement('p');
        note.className = 'small';
        note.textContent = 'Nenhum posto próximo carregado da base própria. Confira também os pontos de referência no mapa.';
        list.append(note);
        return;
      }
      for (const station of rows) {
        const card = document.createElement('article');
        card.className = 'card';
        const title = document.createElement('strong');
        title.textContent = station.name || 'Posto de combustível';
        const detail = document.createElement('p');
        detail.className = 'small';
        const distanceKm = center ? map.distance(center, L.latLng(station.location.latitude, station.location.longitude)) / 1000 : null;
        const informacoesOSM = [
          station.osm_brand && 'Marca: ' + station.osm_brand,
          station.osm_operator && 'Operadora: ' + station.osm_operator,
          station.osm_address && 'Endereço: ' + station.osm_address,
          station.osm_phone && 'Telefone: ' + station.osm_phone,
          station.osm_opening_hours && 'Horário: ' + station.osm_opening_hours,
          station.osm_fuel_types && 'Combustíveis: ' + station.osm_fuel_types,
          station.osm_services && 'Serviços: ' + station.osm_services
        ].filter(Boolean);
        const distanciaTexto = distanceKm == null
          ? ''
          : 'A cerca de ' + distanceKm.toFixed(1).replace('.', ',') + ' km do centro do mapa.';
        detail.textContent = [
          station.source === 'openstreetmap' ? 'Dados importados do OpenStreetMap.' : 'Localização marcada pela administração.',
          ...informacoesOSM,
          distanciaTexto
        ].filter(Boolean).join(' · ');
        const button = document.createElement('button');
        button.className = 'btn secondary full';
        button.type = 'button';
        button.textContent = currentUser ? 'Ver detalhes e avaliações' : 'Ver detalhes e traçar rota';
        button.addEventListener('click', () => void abrirDetalhesPosto(station.id));
        card.append(title, detail, button);
        list.append(card);
      }
    }

    