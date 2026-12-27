/* EDICAO E MARCADORES */
/** edicao e marcadores — tipo alerta fixo. */
function tipoAlertaFixo(row) {
    const valor = String(row.alert_type || row.hazard_type || row.record_type || row.kind || row.type || '').toLowerCase().replace(/[ -]/g, '_');
    if (['radar', 'radar_fixo', 'speed_camera', 'fixed_speed_camera'].includes(valor)) return 'radar';
    if (['speed_bump', 'speed_hump', 'lombada', 'quebra_molas'].includes(valor)) return 'speed_bump';
    return null;
  }

  const correcoesCatalogoMapa = new Map();
  /** edicao e marcadores — chave ponto catalogo. */
  function chavePontoCatalogo(row, fonte) {
    if (!row || !fonte) return null;
    const p = restrictionCoordinates(row);
    if (!p) return null;
    const identidade = row.id || [row.state_code || row.uf || '',row.road_name || row.rodovia || '',row.name || row.nome || '',...p.map(n=>n.toFixed(6))].join('|');
    return encodeURIComponent(fonte + ':' + identidade);
  }

  /** edicao e marcadores — aplicar correcao catalogo. */
  function aplicarCorrecaoCatalogo(row, fonte) {
    const key = chavePontoCatalogo(row, fonte);
    if (!key) return null;
    const correction = correcoesCatalogoMapa.get(key);
    if (correction?.removed === true) return null;
    const patch = correction?.patch || {};
    const result = {...row,...patch,_gpsCatalogKey:key,_gpsCatalogSource:fonte};
    if (Number.isFinite(patch.latitude) && Number.isFinite(patch.longitude)) result.location = {latitude:patch.latitude,longitude:patch.longitude};
    if (fonte === 'escape') {
      result.rodovia = patch.road_name || row.rodovia;
      result.uf = patch.state_code || row.uf;
      result.municipio = patch.city || row.municipio;
    }
    return result;
  }

  /** edicao e marcadores — carregar correcoes catalogo. */
  async function carregarCorrecoesCatalogo(reutilizar = false) {
    if (!db) return;
    try {
      const snapshot = await lerCatalogoRodoviario('catalog_point_overrides',db.collection('catalog_point_overrides'),reutilizar);
      correcoesCatalogoMapa.clear();
      snapshot.docs.forEach(doc=>correcoesCatalogoMapa.set(doc.id,doc.data()));
    } catch (error) { console.warn('Correções de catálogo indisponíveis:',error.code || error.message); }
  }

  /** edicao e marcadores — dados ponto editavel. */
  function dadosPontoEditavel(row, layer) {
    if (row?._gpsEditCollection && row.id) return {collection:row._gpsEditCollection,id:row.id,layer};
    if (row?._gpsCatalogKey) return {catalog:true,row,layer};
    return null;
  }

  /** edicao e marcadores — abrir edicao catalogo mapa. Operações: pode exibir avisos, atualiza o conteúdo da tela, registra eventos. Elementos: #catalogPointEditPanel. */
  async function abrirEdicaoCatalogoMapa(point) {
    if (!masterPodeEditarMapa() || !db) return;
    const uid = currentUser.uid, row=point.row, key=row._gpsCatalogKey;
    const p = restrictionCoordinates(row);
    if (!key || !p) return;
    try {
      const role=await db.collection('admin_users').doc(uid).get({source:'server'});
      if (!role.exists || role.data()?.role !== 'master' || !masterPodeEditarMapa() || currentUser.uid !== uid) return aviso('A edição é exclusiva dos masters.', 'warn');
    } catch (error) { return aviso('Não foi possível confirmar a permissão de master.', 'error'); }
    if (adminRecordEdit && !window.confirm('Descartar a edição anterior?')) return;
    if (adminRecordEdit) cancelarEdicaoRegistroAdmin();
    point.layer?.closePopup?.();
    const panel=document.getElementById('catalogPointEditPanel');
    panel.replaceChildren();
    const heading=document.createElement('div'); heading.className='panel-header';
    const title=document.createElement('h2'); title.textContent='Editar ponto importado';
    const close=document.createElement('button'); close.className='btn close-btn'; close.type='button'; close.textContent='✕'; close.addEventListener('click',()=>fecharPaineis());
    heading.append(title,close);
    const note=document.createElement('p'); note.className='small'; note.textContent='A alteração será aplicada no GPS Caminhoneiro Seguro. A fonte original permanece intacta. Exclua somente se confirmar que o cadastro está incorreto.';
    const form=document.createElement('form'); form.className='admin-form card';
    const fields={};
    /** edicao e marcadores — field. Operações: atualiza o conteúdo da tela. */
    const field=(key,label,value,type='text',max=160)=>{
      const l=document.createElement('label'); l.textContent=label;
      const input=document.createElement('input'); input.type=type; input.value=value ?? ''; input.maxLength=max;
      if(type==='number') input.step='any';
      l.append(input); form.append(l); fields[key]=input;
    };
    field('name','Nome',row.name || row.nome || (row._gpsCatalogSource==='escape'?'Área de escape':'Ponto importado'));
    field('road_name','Rodovia',row.road_name || row.rodovia,'text',60);
    field('city','Cidade',row.city || row.municipio,'text',80);
    field('state_code','UF',row.state_code || row.uf,'text',2);
    field('latitude','Latitude',p[0],'number'); field('longitude','Longitude',p[1],'number');
    fields.latitude.required=true; fields.longitude.required=true;
    if (tipoAlertaFixo(row)==='radar') field('speed_limit_kmh','Limite de velocidade para caminhões (km/h)',row.speed_limit_kmh,'number');
    field('description','Descrição',row.description || row.observacao,'text',500);
    const status=document.createElement('p'); status.className='small'; status.setAttribute('aria-live','polite');
    const save=document.createElement('button'); save.type='submit'; save.className='btn full'; save.textContent='Salvar alterações';
    const remove=document.createElement('button'); remove.type='button'; remove.className='btn danger full'; remove.textContent='Excluir este ponto';
    const cancel=document.createElement('button'); cancel.type='button'; cancel.className='btn secondary full'; cancel.textContent='Cancelar edição'; cancel.addEventListener('click',()=>fecharPaineis());
    form.append(save,cancel,remove,status);panel.append(heading,note,form);
    let busy=false;
    /** edicao e marcadores — persist. Operações: atualiza o conteúdo da tela, pode exibir avisos. */
    async function persist(removed) {
      if (busy || !masterPodeEditarMapa() || currentUser.uid!==uid) return;
      const latitude=Number(fields.latitude.value), longitude=Number(fields.longitude.value);
      if (!removed && (!fields.latitude.value || !fields.longitude.value || !Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)) { status.textContent='Informe coordenadas válidas.'; return; }
      const patch={};
      if (!removed) {
        for(const k of ['name','road_name','city','state_code','description']) patch[k]=fields[k].value.trim();
        patch.state_code=patch.state_code.toUpperCase(); patch.latitude=latitude; patch.longitude=longitude;
        if(fields.speed_limit_kmh) {
          const speed=Number(fields.speed_limit_kmh.value);
          if(!fields.speed_limit_kmh.value || !Number.isFinite(speed)||speed<1||speed>200) {status.textContent='Informe um limite válido entre 1 e 200 km/h.';return;}
          patch.speed_limit_kmh=speed;
        }
      }
      if (removed && !window.confirm('Excluir este ponto importado do GPS? A fonte oficial será preservada.')) return;
      busy=true; save.disabled=true; remove.disabled=true; status.textContent='Salvando…';
      try {
        const ref=db.collection('catalog_point_overrides').doc(key);
        const roleRef=db.collection('admin_users').doc(uid);
        const auditRef=db.collection('admin_audit_logs').doc();
        const data={removed,patch,updated_at:firebase.firestore.FieldValue.serverTimestamp()};
        await db.runTransaction(async tx=>{
          const role=await tx.get(roleRef);
          if(!role.exists||role.data()?.role!=='master'||!masterPodeEditarMapa()||currentUser.uid!==uid) throw Error('Permissão de master necessária.');
          tx.set(ref,data);
          const auditRow=removed?{...row,location:{latitude:p[0],longitude:p[1]}}:{...row,...patch,location:{latitude,longitude}};
          const auditType=row.record_type||({pedagio:'toll',anp:'fuel_stations',escape:'escape_area'}[row._gpsCatalogSource])||row._gpsCatalogSource;
          tx.set(auditRef,criarRegistroAuditoria(removed?'delete':'update','catalog_point_overrides',key,auditRow,auditType));
        });
        correcoesCatalogoMapa.set(key,{removed,patch});
        try {localStorage.removeItem('gpsPublicRoadCatalog:v1:catalog_point_overrides');}catch{}
        fecharPaineis();
        await loadOfficialAlerts(true);
        renderizarAreasDeEscape(); renderPostosAnp();
        if(row._gpsCatalogSource==='osm-policia') agendarCarregamentoCamadasMapa();
        if(currentRoute) void loadRouteDetails(currentRoute);
        aviso(removed?'Ponto removido do GPS.':'Ponto corrigido no GPS.', 'ok');
      } catch(error) {
        status.textContent='Não foi possível salvar. '+(String(error.code).endsWith('permission-denied')?'Confira a publicação das regras do catálogo no Firebase.':(error.code||'Confira a conexão.'));
      } finally {busy=false;save.disabled=false;remove.disabled=false;}
    }
    form.addEventListener('submit',event=>{event.preventDefault();void persist(false);});
    remove.addEventListener('click',()=>void persist(true));
    abrirPainel('catalogPointEditPanel');
  }

  /** edicao e marcadores — registrar ponto editavel. */
  function registrarPontoEditavel(layer, row) {
    const point = dadosPontoEditavel(row,layer);
    if (!point) return layer;
    /** edicao e marcadores — register. */
    const register = () => {
      const element = layer.getElement?.();
      if (element) pontosEditaveisMapa.set(element, point);
    };
    layer.on('add', register);
    register();
    return layer;
  }
  /** edicao e marcadores — ponto editavel do evento. */
  function pontoEditavelDoEvento(event) {
    const element = event.target?.closest?.('.leaflet-marker-icon, .leaflet-interactive');
    return element ? pontosEditaveisMapa.get(element) : null;
  }
  /** edicao e marcadores — master pode editar mapa. */
  function masterPodeEditarMapa() {
    return temAcessoAoPainelAdmin() && currentAdminRole === 'master';
  }
  /** edicao e marcadores — abrir edicao ponto mapa. Operações: pode exibir avisos. */
  async function abrirEdicaoPontoMapa(point) {
    if (!masterPodeEditarMapa() || !db || !point) return;
    if (point.catalog) return abrirEdicaoCatalogoMapa(point);
    if (point.group) {
      map.setView(point.group.point, Math.min(17,Math.max(15,map.getZoom()+2)),{animate:false});
      aviso('Grupo expandido. Segure o ponto individual para editar.', 'ok'); return;
    }
    const uid = currentUser.uid;
    if (!['road_restrictions','road_clearances','road_segments','fuel_stations'].includes(point.collection)) return;
    point.layer.closePopup?.();
    try {
      const [role, snapshot] = await Promise.all([db.collection('admin_users').doc(uid).get({source:'server'}), db.collection(point.collection).doc(point.id).get({source:'server'})]);
      if (!role.exists || role.data()?.role !== 'master') { aviso('A edição pelo mapa é exclusiva dos masters.', 'warn'); return; }
      if (!masterPodeEditarMapa() || currentUser.uid !== uid) return;
      if (!snapshot.exists) { aviso('Este ponto não está mais cadastrado.', 'warn'); return; }
      const row = {...snapshot.data(), id:snapshot.id, collection:point.collection};
      if (adminRecordEdit && !window.confirm('Descartar a edição anterior e abrir este ponto?')) return;
      adminMapPointDraft = null;
      adminPinTarget = null;
      encerrarEdicaoRegistroAdmin();
      if (point.collection === 'fuel_stations') {
        abrirPainel('fuelPanel');
        await editarAssociacaoPosto(row.id, uid, row);
      } else {
        iniciarEdicaoRegistroAdmin(row);
        if (adminRecordEdit) adminRecordEdit.masterMapEditUid = uid;
      }
    } catch (error) {
      aviso('Não foi possível abrir este ponto para edição. Verifique a conexão e as permissões.', 'error');
      console.warn('Edição de ponto do mapa:', error.code || error.message);
    }
  }
  /** Desenha as restrições no mapa. */
  function renderRestrictionMarkers() {
    if (!restrictionLayer) return;
    restrictionLayer.clearLayers();
    globalThis.RestricoesCaminhoesSP?.desenhar(map, restrictionLayer, L);
    if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    for (const row of restrictionRows) {
      if (!['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase())) continue;
      if (row.is_road_segment || tipoAlertaFixo(row) || row.record_type === 'police_base') continue;
      const point = restrictionCoordinates(row);
      if (point) {
        registrarPontoEditavel(L.marker(point, {
          icon: L.divIcon({className: 'road-asset-marker road-asset-marker--restriction', html: roadPointIconHtml('truck_prohibited'), iconSize: [36,36], iconAnchor: [18,18]}),
          title: row.description || row.road_name || 'Restrição de rodovia'
        }).bindPopup(montarPopupRestricao(row)), row).addTo(restrictionLayer);
      }
      if (row.end_location) {
        const end = [Number(row.end_location.latitude ?? row.end_location.lat),Number(row.end_location.longitude ?? row.end_location.lng)];
        if (end.every(Number.isFinite)) registrarPontoEditavel(L.marker(end, {icon:L.divIcon({className:'road-asset-marker road-asset-marker--restriction',html:roadPointIconHtml('truck_prohibited'),iconSize:[36,36],iconAnchor:[18,18]}),title:'Fim da restrição'}).bindPopup(montarPopupRestricao(row)), row).addTo(restrictionLayer);
      }
      const line = row.geometry || row.path;
      if (Array.isArray(line) && line.length > 1) {
        const coordinates = line.map(value => [Number(value.latitude ?? value.lat), Number(value.longitude ?? value.lng)])
          .filter(value => value.every(Number.isFinite));
        if (coordinates.length > 1) {
          registrarPontoEditavel(L.polyline(coordinates, {color: '#ba3b35', weight: 7, dashArray: '5 7'})
            .bindPopup(montarPopupRestricao(row)), row).addTo(restrictionLayer);
        }
      }
    }
  }


  /** Exibe os alertas fixos da rodovia. Operações: atualiza o conteúdo da tela. */
  function renderFixedRoadAlerts() {
    if (!roadAlertLayer) return;
    roadAlertLayer.clearLayers();
    if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    const now = Date.now();
    const bounds = map.getBounds().pad(.25);
    for (const row of fixedRoadAlertRows) {
      if (!['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase())) continue;
      if (row.valid_from && Date.parse(row.valid_from) > now) continue;
      if (row.valid_until && Date.parse(row.valid_until) <= now) continue;
      const type = tipoAlertaFixo(row);
      const point = restrictionCoordinates(row);
      if (!type || !pontoNaJanelaMapa(point,bounds)) continue;
      const radar = type === 'radar';
      const label = radar ? 'Radar fixo' : 'Lombada ou quebra-molas';
      const iconName = radar ? 'speed_camera' : 'speed_bump';
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = row.name || label;
      const detail = document.createElement('p');
      const limit = Number(row.speed_limit_kmh);
      detail.textContent = [row.road_name, row.km && 'KM ' + row.km, row.city, row.state_code,
        limit > 0 ? (radar ? 'Limite caminhão ' : 'Velocidade recomendada ') + limit + ' km/h' : 'Velocidade não informada'
      ].filter(Boolean).join(' · ');
      popup.append(title, detail);
      if (row.source_url) {
        const source = document.createElement('a');
        source.href = row.source_url;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        source.textContent = 'Fonte do cadastro';
        popup.append(source);
      }
      const marker = L.marker(point, {
        icon: L.divIcon({className: 'road-asset-marker road-asset-marker--' + type, html: roadPointIconHtml(iconName), iconSize: [36,36], iconAnchor: [18,18]}),
        title: row.name || label
      }).bindPopup(popup);
      registrarPontoEditavel(marker, row).addTo(roadAlertLayer);
    }
  }

  /** Desenha os marcadores de pedágio. Operações: atualiza o conteúdo da tela. */
  function renderTollMarkers(targetLayer = tollLayer) {
    if (!targetLayer) return;
    targetLayer.clearLayers();
    if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
    const validRows = combinarPedagios(pedagiosAnttDisponiveis).filter(row =>
      ['official','verified','admin_verified'].includes(String(row.verification_status || '').toLowerCase()) &&
      restrictionCoordinates(row)?.every(Number.isFinite)
    );
    for (const group of agruparPontosFixos(validRows, restrictionCoordinates)) {
      const groupedMarker = criarMarcadorGrupoFixo(group, 'pedágios');
      if (groupedMarker) { groupedMarker.addTo(targetLayer); continue; }
      const row = group.rows[0];
      const point = restrictionCoordinates(row);
      if (!point?.every(Number.isFinite)) continue;
      const popup = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = row.name || 'Praça de pedágio';
      const detail = document.createElement('p');
      detail.textContent = [row.road_name, row.km && 'KM ' + row.km, row.city, row.state_code,
        row.description].filter(Boolean).join(' · ');
      popup.append(title, detail);
      const axles = Number(obterPerfilCaminhao().axles || 0);
      let tariff = tarifaPedagioPorEixo(row,axles);
      if (tariff===null && !row.tariff_source_url && row.toll_price_per_axle != null && String(row.toll_price_per_axle).trim() !== '' &&
          Number.isFinite(Number(row.toll_price_per_axle)) && Number(row.toll_price_per_axle)>=0 && Number.isInteger(axles) && axles>=2 && axles<=9) {
        tariff = Number(row.toll_price_per_axle) * axles;
      }
      if (tariff != null && tariff !== '' && Number.isFinite(Number(tariff))) {
        const price = document.createElement('p');
        price.textContent = 'Estimativa para ' + axles + ' eixos: ' +
          Number(tariff).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
        popup.append(price);
      }
      if (row.tariff_source_url) {
        if (tariff===null && Number.isInteger(axles) && axles>=2 && axles<=9) {
          const line=document.createElement('p'); line.textContent='Tarifa não confirmada para '+axles+' eixos.'; popup.append(line);
        }
        if (row.tariff_effective_from) {
          const line=document.createElement('p'); line.textContent='Vigência da tabela: '+row.tariff_effective_from.split('-').reverse().join('/'); popup.append(line);
        }
        const note = document.createElement('p'); note.textContent = (row.toll_mode === 'free_flow' ? 'Pedágio eletrônico sem cancela. ' : '') + (row.tariff_note || 'Confirme a tarifa vigente com a concessionária.'); popup.append(note);
        const source = document.createElement('a'); source.href = row.tariff_source_url; source.target = '_blank'; source.rel = 'noopener noreferrer'; source.textContent = 'Tabela '+(row.tariff_source_name||'ANTT') + (row.tariff_source_updated_at ? ' · ' + row.tariff_source_updated_at.split('-').reverse().join('/') : ''); popup.append(source);
      }
      const marker = L.marker(point, {
        icon: L.divIcon({className:'road-asset-marker road-asset-marker--toll', html:roadPointIconHtml('toll'), iconSize:[36,36], iconAnchor:[18,18]}),
        title: row.name || 'Praça de pedágio'
      }).bindPopup(popup);
      registrarPontoEditavel(marker, row).addTo(targetLayer);
    }
  }

  /** edicao e marcadores — ponto na janela mapa. */
  function pontoNaJanelaMapa(point, bounds = map?.getBounds().pad(.25)) {
    return Boolean(point?.every(Number.isFinite) && (!bounds || bounds.contains(point)));
  }

  /** edicao e marcadores — agrupar pontos fixos. */
  function agruparPontosFixos(rows, getPoint) {
    if (!map) return [];
    const bounds = map.getBounds().pad(.25);
    const zoom = map.getZoom(); const groups = new Map();
    for (const row of rows) {
      const point = getPoint(row); if (!pontoNaJanelaMapa(point,bounds)) continue;
      if (zoom >= 15) { groups.set('single-' + groups.size, {rows:[row], point}); continue; }
      const pixel = map.project(point, zoom); const key = Math.floor(pixel.x / 68) + ':' + Math.floor(pixel.y / 68);
      const group = groups.get(key) || {rows:[], points:[]}; group.rows.push(row); group.points.push(point); groups.set(key, group);
    }
    return [...groups.values()].map(group => {
      if (group.point) return group;
      const latitude = group.points.reduce((sum, point) => sum + point[0], 0) / group.points.length;
      const longitude = group.points.reduce((sum, point) => sum + point[1], 0) / group.points.length;
      return {rows:group.rows, point:[latitude, longitude]};
    });
  }
  /** edicao e marcadores — criar marcador grupo fixo. */
  function criarMarcadorGrupoFixo(group, label) {
    if (group.rows.length < 2) return null;
    const marker = L.marker(group.point, {icon:L.divIcon({className:'fixed-point-cluster', html:'<span>' + group.rows.length + '</span>', iconSize:[48,48], iconAnchor:[24,24]}), title:group.rows.length + ' ' + label});
    marker.on('click', () => map.setView(group.point, Math.min(16, map.getZoom() + 2), {animate:true}));
    /** edicao e marcadores — register. */
    const register=()=>{const element=marker.getElement?.();if(element)pontosEditaveisMapa.set(element,{group,layer:marker});};
    marker.on('add',register);register();return marker;
  }

  const fonteRadaresPrf = 'https://www.gov.br/prf/pt-br/assuntos/fiscalizacao-de-velocidade/radares-fixos';
  let catalogoRadaresPrf;

  