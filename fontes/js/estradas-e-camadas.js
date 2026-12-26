/* ESTRADAS E CAMADAS */
/** estradas e camadas — atualizar estradas terra mt. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: ./dados/estradas-terra-mt-intermat.json. */
function atualizarEstradasTerraMt() {
    if (!map || !dirtRoadReferenceMtLayer) return;
    const visivel = map.hasLayer(dirtRoadReferenceMtLayer) && map.getZoom() >= 9 &&
      map.getBounds().intersects(L.latLngBounds(LIMITE_TERRA_MT));
    if (!visivel) {
      dirtRoadReferenceMtLayer.clearLayers();
      ultimaJanelaTerraMt = '';
      return;
    }
    if (!catalogoTerraMt) {
      consultaTerraMt ??= fetch('./dados/estradas-terra-mt-intermat.json',{signal:AbortSignal.timeout(12000)})
        .then(response => {
          if (!response.ok) throw new Error('HTTP '+response.status);
          return response.json();
        }).then(data => {
          if (!Array.isArray(data.segments)) throw new Error('Catálogo inválido');
          catalogoTerraMt = [];
          for (const row of data.segments) {
            if (!['Federal não pavimentada','Estadual não pavimentada'].includes(row.classification) ||
                !Array.isArray(row.paths)) continue;
            for (const path of row.paths) {
              if (!Array.isArray(path) || path.length < 2 || !path.every(p =>
                Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
                p[0] >= -62 && p[0] <= -50 && p[1] >= -19 && p[1] <= -7)) continue;
              const line = path.map(([lng,lat]) => [lat,lng]);
              catalogoTerraMt.push({row,line,bounds:L.latLngBounds(line)});
            }
          }
          atualizarEstradasTerraMt(); atualizarEstradasTerraRs(); atualizarEstradasTerraPr(); atualizarEstradasTerraSc();
        }).catch(error => {
          consultaTerraMt = null;
          console.warn('Referência de estradas MT indisponível:',error.message);
        });
      return;
    }
    const bounds = map.getBounds().pad(.12);
    const key = [map.getZoom(),bounds.getSouth(),bounds.getWest(),bounds.getNorth(),bounds.getEast()]
      .map(n => Number(n).toFixed(3)).join(',');
    if (key === ultimaJanelaTerraMt) return;
    ultimaJanelaTerraMt = key;
    dirtRoadReferenceMtLayer.clearLayers();
    for (const item of catalogoTerraMt) {
      if (!bounds.intersects(item.bounds)) continue;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = item.row.road || 'Rodovia sem pavimento';
      const detail = document.createElement('p');
      detail.textContent = item.row.classification + ' · INTERMAT / MT · julho de 2021.';
      const note = document.createElement('p');
      note.textContent = 'Referência histórica: o trecho pode ter sido pavimentado. Confirme o piso e as condições atuais antes de viajar.';
      popup.append(title,detail,note);
      L.polyline(item.line,{color:'#b45309',weight:4,opacity:.85,dashArray:'4 8',smoothFactor:1.5})
        .bindPopup(popup).addTo(dirtRoadReferenceMtLayer);
    }
  }


  // Referência visual DAER-RS: não altera roteamento nem comprova o piso atual.
  let catalogoTerraRs = null, consultaTerraRs = null, ultimaJanelaTerraRs = '';
  /** estradas e camadas — atualizar estradas terra rs. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: ./dados/estradas-terra-rs-daer.json. */
  function atualizarEstradasTerraRs() {
    if (!map || !dirtRoadReferenceRsLayer) return;
    if (!map.hasLayer(dirtRoadReferenceRsLayer) || map.getZoom() < 9 ||
        !map.getBounds().intersects(L.latLngBounds([[-34,-58],[-27,-49]]))) {
      dirtRoadReferenceRsLayer.clearLayers(); ultimaJanelaTerraRs = ''; return;
    }
    if (!catalogoTerraRs) {
      consultaTerraRs ??= fetch('./dados/estradas-terra-rs-daer.json',{signal:AbortSignal.timeout(12000)})
        .then(r => { if (!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
        .then(data => {
          if (!Array.isArray(data.segments)) throw new Error('Catálogo inválido');
          const items = [];
          for (const row of data.segments) {
            if (row.classification !== 'Revestimento primário – referência DAER' || !Array.isArray(row.paths)) continue;
            for (const path of row.paths) {
              if (!Array.isArray(path) || path.length < 2 || !path.every(p => Array.isArray(p) &&
                Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0]>=-58 && p[0]<=-49 && p[1]>=-34 && p[1]<=-27)) continue;
              const line = path.map(([lng,lat])=>[lat,lng]);
              items.push({row,line,bounds:L.latLngBounds(line)});
            }
          }
          catalogoTerraRs=items; atualizarEstradasTerraRs();
        }).catch(e=>{consultaTerraRs=null; console.warn('Referência DAER indisponível:',e.message);});
      return;
    }
    const bounds=map.getBounds().pad(.12);
    const key=[map.getZoom(),bounds.getSouth(),bounds.getWest(),bounds.getNorth(),bounds.getEast()].map(n=>Number(n).toFixed(3)).join(',');
    if (key===ultimaJanelaTerraRs) return;
    ultimaJanelaTerraRs=key; dirtRoadReferenceRsLayer.clearLayers();
    for (const item of catalogoTerraRs) {
      if (!bounds.intersects(item.bounds)) continue;
      const popup=document.createElement('div'), title=document.createElement('strong'), detail=document.createElement('p'), note=document.createElement('p');
      title.textContent=item.row.road || 'Trecho de referência DAER';
      detail.textContent=[item.row.classification,item.row.code,item.row.start,item.row.end].filter(Boolean).join(' · ');
      note.textContent='Base DAER-RS consultada em 15/12/2026. Data de atualização do traçado não confirmada. O piso pode ter mudado; confirme condições e acesso antes de viajar.';
      popup.append(title,detail,note);
      L.polyline(item.line,{color:'#b45309',weight:4,opacity:.85,dashArray:'4 8',smoothFactor:1.5}).bindPopup(popup).addTo(dirtRoadReferenceRsLayer);
    }
  }

  // Referência visual IAT/DER-PR: não altera roteamento nem comprova o piso atual.
  let catalogoTerraPr = null, consultaTerraPr = null, ultimaJanelaTerraPr = '';
  /** estradas e camadas — atualizar estradas terra pr. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: ./dados/estradas-terra-pr-iat.json. */
  function atualizarEstradasTerraPr() {
    if (!map || !dirtRoadReferencePrLayer) return;
    if (!map.hasLayer(dirtRoadReferencePrLayer) || map.getZoom() < 9 ||
        !map.getBounds().intersects(L.latLngBounds([[-27,-55],[-22,-48]]))) {
      dirtRoadReferencePrLayer.clearLayers(); ultimaJanelaTerraPr = ''; return;
    }
    if (!catalogoTerraPr) {
      consultaTerraPr ??= fetch('./dados/estradas-terra-pr-iat.json',{signal:AbortSignal.timeout(12000)})
        .then(r => { if (!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
        .then(data => {
          if (!Array.isArray(data.segments)) throw new Error('Catálogo inválido');
          const items = [];
          for (const row of data.segments) {
            if (row.classification !== 'Não pavimentado – referência IAT/DER' || !Array.isArray(row.paths)) continue;
            for (const path of row.paths) {
              if (!Array.isArray(path) || path.length < 2 || !path.every(p => Array.isArray(p) &&
                Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0]>=-55 && p[0]<=-48 && p[1]>=-27 && p[1]<=-22)) continue;
              const line = path.map(([lng,lat])=>[lat,lng]);
              items.push({row,line,bounds:L.latLngBounds(line)});
            }
          }
          catalogoTerraPr=items; atualizarEstradasTerraPr();
        }).catch(e=>{consultaTerraPr=null; console.warn('Referência IAT/DER indisponível:',e.message);});
      return;
    }
    const bounds=map.getBounds().pad(.12);
    const key=[map.getZoom(),bounds.getSouth(),bounds.getWest(),bounds.getNorth(),bounds.getEast()].map(n=>Number(n).toFixed(3)).join(',');
    if (key===ultimaJanelaTerraPr) return;
    ultimaJanelaTerraPr=key; dirtRoadReferencePrLayer.clearLayers();
    for (const item of catalogoTerraPr) {
      if (!bounds.intersects(item.bounds)) continue;
      const popup=document.createElement('div'), title=document.createElement('strong'), detail=document.createElement('p'), note=document.createElement('p');
      title.textContent=item.row.road || 'Trecho de referência IAT/DER';
      detail.textContent=[item.row.classification,item.row.code,item.row.start,item.row.end].filter(Boolean).join(' · ');
      note.textContent='Base IAT/DER-PR consultada em 15/12/2026. Data de atualização do traçado não confirmada. O piso pode ter mudado; confirme condições e acesso antes de viajar.';
      popup.append(title,detail,note);
      L.polyline(item.line,{color:'#b45309',weight:4,opacity:.85,dashArray:'4 8',smoothFactor:1.5}).bindPopup(popup).addTo(dirtRoadReferencePrLayer);
    }
  }

  // Referência visual SIE/SC: não altera roteamento nem comprova o piso atual.
  let catalogoTerraSc = null, consultaTerraSc = null, ultimaJanelaTerraSc = '';
  /** estradas e camadas — atualizar estradas terra sc. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: ./dados/estradas-terra-sc-sie.json. */
  function atualizarEstradasTerraSc() {
    if (!map || !dirtRoadReferenceScLayer) return;
    if (!map.hasLayer(dirtRoadReferenceScLayer) || map.getZoom() < 9 ||
        !map.getBounds().intersects(L.latLngBounds([[-30,-54],[-25,-48]]))) {
      dirtRoadReferenceScLayer.clearLayers(); ultimaJanelaTerraSc = ''; return;
    }
    if (!catalogoTerraSc) {
      consultaTerraSc ??= fetch('./dados/estradas-terra-sc-sie.json',{signal:AbortSignal.timeout(12000)})
        .then(r => { if (!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
        .then(data => {
          if (!Array.isArray(data.segments)) throw new Error('Catálogo inválido');
          const items = [];
          for (const row of data.segments) {
            if (row.classification !== 'Não pavimentado – referência SIE/SC' || !Array.isArray(row.paths)) continue;
            for (const path of row.paths) {
              if (!Array.isArray(path) || path.length < 2 || !path.every(p => Array.isArray(p) &&
                Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[0]>=-54 && p[0]<=-48 && p[1]>=-30 && p[1]<=-25)) continue;
              const line = path.map(([lng,lat])=>[lat,lng]);
              items.push({row,line,bounds:L.latLngBounds(line)});
            }
          }
          catalogoTerraSc=items; atualizarEstradasTerraSc();
        }).catch(e=>{consultaTerraSc=null; console.warn('Referência SIE/SC indisponível:',e.message);});
      return;
    }
    const bounds=map.getBounds().pad(.12);
    const key=[map.getZoom(),bounds.getSouth(),bounds.getWest(),bounds.getNorth(),bounds.getEast()].map(n=>Number(n).toFixed(3)).join(',');
    if (key===ultimaJanelaTerraSc) return;
    ultimaJanelaTerraSc=key; dirtRoadReferenceScLayer.clearLayers();
    for (const item of catalogoTerraSc) {
      if (!bounds.intersects(item.bounds)) continue;
      const popup=document.createElement('div'), title=document.createElement('strong'), detail=document.createElement('p'), note=document.createElement('p');
      title.textContent=item.row.road || 'Trecho de referência SIE/SC';
      detail.textContent=[item.row.classification,item.row.surface_description,item.row.code,item.row.start,item.row.end].filter(Boolean).join(' · ');
      note.textContent='Base SIE/SC consultada em 15/12/2026. Classificação SIE 2024. O piso pode ter mudado; confirme condições e acesso antes de viajar.';
      popup.append(title,detail,note);
      L.polyline(item.line,{color:'#b45309',weight:4,opacity:.85,dashArray:'4 8',smoothFactor:1.5}).bindPopup(popup).addTo(dirtRoadReferenceScLayer);
    }
  }

  /** estradas e camadas — agendar carregamento camadas mapa. Operações: agenda uma ação. */
  function agendarCarregamentoCamadasMapa() {
    clearTimeout(mapOverlayTimer);
    mapOverlayTimer = setTimeout(() => { void carregarCamadasMapa(); }, 1100);
  }

  /** estradas e camadas — carregar camadas mapa. Operações: faz uma consulta de rede, atualiza o conteúdo da tela. Caminhos: https. */
  async function carregarCamadasMapa() {
    if (!map || !policeLayer || !dirtRoadLayer) return;
    if (map.getZoom() < MIN_ZOOM_PONTOS_MAPA) {
      policeLayer.clearLayers();
      dirtRoadLayer.clearLayers();
      return;
    }
    renderAdminPoliceBaseMarkers();
    const now = Date.now();
    if (now - mapOverlayLastQuery < 10000) return;
    mapOverlayLastQuery = now;
    mapOverlayController?.abort();
    const controller = new AbortController();
    mapOverlayController = controller;
    const bounds = map.getBounds();
    const bbox = [bounds.getSouth(), bounds.getWest(), bounds.getNorth(), bounds.getEast()]
      .map(value => value.toFixed(4)).join(',');
    const surface = 'unpaved|dirt|earth|ground|gravel|fine_gravel|compacted|sand|mud|laterite';
    const query = `[out:json][timeout:20];(nwr(${bbox})["amenity"="police"];way(${bbox})["highway"]["surface"~"^(${surface})$",i];);out center geom 1000;`;
    try {
      const response = await fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(query), {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)])
      });
      if (!response.ok) throw new Error('Consulta de mapa indisponível');
      const data = await response.json();
      if (controller.signal.aborted || mapOverlayController !== controller) return;
      const bases = L.layerGroup();
      const terra = L.layerGroup();
      for (const item of data.elements || []) {
        const tags = item.tags || {};
        if (tags.amenity === 'police') {
          const point = item.lat != null ? item : item.center;
          if (!point || !Number.isFinite(Number(point.lat)) || !Number.isFinite(Number(point.lon))) continue;
          const catalogRow=aplicarCorrecaoCatalogo({id:item.type+'/'+item.id,record_type:'police_base',name:tags.name||'Base policial mapeada',latitude:Number(point.lat),longitude:Number(point.lon)},'osm-policia');
          if(!catalogRow) continue;
          const catalogPoint=restrictionCoordinates(catalogRow);
          if (policeBaseRows.some(row => {
            const q = restrictionCoordinates(row);
            return ['official','verified','admin_verified','mapped'].includes(String(row.verification_status||'').toLowerCase()) &&
              q && distanciaBasesPoliciaisMetros(catalogPoint,q) <= 150;
          })) continue;
          const popup = document.createElement('div');
          const title = document.createElement('strong');
          title.textContent = catalogRow.name || 'Base policial mapeada';
          popup.append(title);
          const subtype = tags.police || tags.amenity;
          if (subtype) {
            const description = document.createElement('p');
            description.textContent = `Tipo: ${subtype}`;
            popup.append(description);
          }
          registrarPontoEditavel(L.marker(catalogPoint, {
            icon: L.divIcon({className: 'police-base-icon', html: roadPointIconHtml('local_police'), iconSize: [34,34], iconAnchor: [17,17]}),
            title: catalogRow.name || 'Base policial mapeada'
          }).bindPopup(popup),catalogRow).addTo(bases);
          continue;
        }
        if (item.type !== 'way' || !Array.isArray(item.geometry) || item.geometry.length < 2) continue;
        const points = item.geometry.map(point => [Number(point.lat), Number(point.lon)])
          .filter(point => point.every(Number.isFinite));
        if (points.length < 2) continue;
        const popup = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = tags.name || 'Estrada sem pavimento mapeada';
        const description = document.createElement('p');
        description.textContent = `Piso: ${tags.surface || 'não pavimentado'}${tags.highway ? ' · Via: ' + tags.highway : ''}`;
        popup.append(title, description);
        L.polyline(points, {color: '#d97706', weight: 5, opacity: .95, dashArray: '8 7'})
          .bindPopup(popup).addTo(terra);
      }
      policeLayer.clearLayers();
      dirtRoadLayer.clearLayers();
      bases.eachLayer(layer => policeLayer.addLayer(layer));
      terra.eachLayer(layer => dirtRoadLayer.addLayer(layer));
      renderAdminPoliceBaseMarkers();
      const boundsNow = map.getBounds();
      for (const row of roadSegmentRows) {
        const line = (row.geometry || row.path || []).map(value => [Number(value.latitude ?? value.lat), Number(value.longitude ?? value.lng)])
          .filter(value => value.every(Number.isFinite));
        if (line.length < 2 || !line.some(([lat, lng]) => boundsNow.contains([lat, lng]))) continue;
        const popup = document.createElement('div');
        const title = document.createElement('strong');
        const isMountain = row.surface === 'mountain' || row.record_type === 'mountain_pass';
        title.textContent = row.name || row.road_name || (isMountain ? 'Trecho de serra cadastrado' : 'Trecho sem pavimento cadastrado');
        const detail = document.createElement('p');
        detail.textContent = [row.description, row.road_name, row.km && 'KM ' + row.km].filter(Boolean).join(' · ');
        popup.append(title, detail);
        registrarPontoEditavel(L.polyline(line, {color: isMountain ? '#7e57c2' : '#d97706', weight: 7, opacity: .95, dashArray: isMountain ? '4 6' : '9 7'})
          .bindPopup(popup), row).addTo(dirtRoadLayer);
        // One pictogram per visible registered segment; keep the line and editing interaction.
        const segmentPoint = line.find(point => boundsNow.contains(point));
        if (segmentPoint && map.getZoom() >= MIN_ZOOM_PONTOS_MAPA) {
          const kind = isMountain ? 'mountain' : 'dirt';
          const symbol = isMountain ? 'mountain_pass' : 'dirt';
          registrarPontoEditavel(L.marker(segmentPoint,{title:title.textContent,icon:L.divIcon({className:'road-asset-marker road-asset-marker--' + kind,html:roadPointIconHtml(symbol),iconSize:[36,36],iconAnchor:[18,18]})}).bindPopup(popup.cloneNode(true)),row).addTo(dirtRoadLayer);
        }
      }
    } catch (error) {
      if (error.name !== 'AbortError') console.warn('Camadas de bases e pavimento indisponíveis:', error.message);
    }
  }

    