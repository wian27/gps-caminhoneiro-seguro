/* RASCUNHOS E ENVIO */
/** rascunhos e envio — chave rascunho trecho. */
function chaveRascunhoTrecho(type = 'dirt') {
    if (!currentUser?.uid) return null;
    return type === 'restriction' ? 'gpsRestrictionDraft:' + currentUser.uid : 'gpsUnpavedDraft:' + currentUser.uid;
  }

  /** rascunhos e envio — obter rascunho trecho. Operações: lê dados locais. */
  function obterRascunhoTrecho(type = 'dirt') {
    const key = chaveRascunhoTrecho(type);
    if (!key) return null;
    try {
      const draft = JSON.parse(localStorage.getItem(key) || 'null');
      return draft?.version === 1 && draft.fields ? draft : null;
    } catch {
      return null;
    }
  }

  /** rascunhos e envio — atualizar acoes rascunho trecho. Operações: atualiza o conteúdo da tela. Elementos: #saveUnpavedDraftButton, #unpavedDraftCard, #unpavedDraftSummary. */
  function atualizarAcoesRascunhoTrecho() {
    const saveButton = document.getElementById('saveUnpavedDraftButton');
    const dirtCard = document.getElementById('unpavedDraftCard');
    const dirtSummary = document.getElementById('unpavedDraftSummary');
    const dirtResume = document.getElementById('resumeUnpavedDraftButton');
    const restrictionCard = document.getElementById('restrictionDraftCard');
    const restrictionSummary = document.getElementById('restrictionDraftSummary');
    const restrictionResume = document.getElementById('resumeRestrictionDraftButton');
    if (!saveButton || !dirtCard || !dirtSummary || !dirtResume || !restrictionCard || !restrictionSummary || !restrictionResume) return;

    const type = document.getElementById('adminRecordType')?.value;
    saveButton.hidden = !(['dirt','restriction'].includes(type) && !adminRecordEdit);
    saveButton.textContent = rascunhoTrechoCarregado === type
      ? 'Salvar progresso no rascunho e liberar o formulário'
      : type === 'restriction'
        ? 'Guardar início da restrição e liberar o formulário'
        : 'Guardar início do trecho e liberar o formulário';

    const dirtDraft = obterRascunhoTrecho('dirt');
    dirtCard.hidden = !dirtDraft;
    if (dirtDraft) {
      const savedAt = new Date(Number(dirtDraft.savedAt) || Date.now()).toLocaleString('pt-BR');
      dirtSummary.textContent = rascunhoTrechoCarregado === 'dirt'
        ? 'Rascunho aberto (' + savedAt + '). Informe o ponto final e salve o trecho quando chegar ao fim.'
        : 'Início salvo em rascunho (' + savedAt + '). Você pode continuar outros cadastros e retomar depois para informar o ponto final.';
      dirtResume.hidden = rascunhoTrechoCarregado === 'dirt';
    } else dirtResume.hidden = true;

    const restrictionDraft = obterRascunhoTrecho('restriction');
    restrictionCard.hidden = !restrictionDraft;
    if (restrictionDraft) {
      const savedAt = new Date(Number(restrictionDraft.savedAt) || Date.now()).toLocaleString('pt-BR');
      restrictionSummary.textContent = rascunhoTrechoCarregado === 'restriction'
        ? 'Rascunho aberto (' + savedAt + '). Confira os critérios e informe o fim da restrição, se houver, antes de salvar.'
        : 'Início e critérios salvos em rascunho (' + savedAt + '). Você pode continuar outros cadastros e retomar depois.';
      restrictionResume.hidden = rascunhoTrechoCarregado === 'restriction';
    } else restrictionResume.hidden = true;
  }

  /** rascunhos e envio — salvar rascunho trecho. Operações: pode exibir avisos, grava dados locais. Elementos: #adminRecordType, #adminFormStatus, #adminLat. */
  async function salvarRascunhoTrecho() {
    if (!['master','admin'].includes(currentAdminRole) || !currentUser) {
      aviso('Acesso administrativo necessário para salvar o rascunho.', 'error');
      return;
    }
    const type = document.getElementById('adminRecordType').value;
    if (!['dirt','restriction'].includes(type) || adminRecordEdit) {
      aviso('Selecione um novo trecho sem pavimento ou uma nova restrição para salvar o rascunho.', 'error');
      return;
    }
    const status = document.getElementById('adminFormStatus');
    const latText = document.getElementById('adminLat').value.trim();
    const lngText = document.getElementById('adminLng').value.trim();
    const lat = latText === '' ? NaN : Number(latText);
    const lng = lngText === '' ? NaN : Number(lngText);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setAdminFormStatus(status, 'Marque o ponto inicial antes de guardar o rascunho.', 'error');
      return;
    }
    const existingDraft = obterRascunhoTrecho(type);
    if (existingDraft && rascunhoTrechoCarregado !== type
        && !window.confirm('Já existe um rascunho deste tipo neste aparelho. Substituir esse rascunho pelo atual?')) return;
    const saveButton = document.getElementById('saveUnpavedDraftButton');
    saveButton.disabled = true;
    setAdminFormStatus(status, 'Guardando o início e os dados deste rascunho no aparelho…');
    try {
      if (!document.getElementById('adminCity').value || !document.getElementById('adminState').value) {
        await preencherCidadeUfPorCoordenadas(lat, lng, 'road');
      }
      const endLatText = document.getElementById('adminEndLat').value.trim();
      const endLngText = document.getElementById('adminEndLng').value.trim();
      const endLat = endLatText === '' ? NaN : Number(endLatText);
      const endLng = endLngText === '' ? NaN : Number(endLngText);
      if (Number.isFinite(endLat) && Number.isFinite(endLng)
          && (!document.getElementById('adminEndCity').value || !document.getElementById('adminEndState').value)) {
        await preencherCidadeUfPorCoordenadas(endLat, endLng, 'end');
      }
      const fields = {};
      const fieldIds = type === 'restriction' ? CAMPOS_RASCUNHO_RESTRICAO : CAMPOS_RASCUNHO_TRECHO;
      for (const id of fieldIds) fields[id] = document.getElementById(id)?.value || '';
      localStorage.setItem(chaveRascunhoTrecho(type), JSON.stringify({version:1, kind:type, owner:currentUser.uid, savedAt:Date.now(), fields}));
      document.getElementById('adminRoadForm').reset();
      encerrarEdicaoRegistroAdmin();
      rascunhoTrechoCarregado = null;
      atualizarCamposAdmin();
      setAdminFormStatus(status, type === 'restriction'
        ? 'Início e critérios da restrição guardados em rascunho. O formulário está livre para outro cadastro.'
        : 'Início do trecho guardado em rascunho. O formulário está livre para outro cadastro.');
      aviso(type === 'restriction'
        ? 'Restrição guardada separadamente. Você pode fazer outro cadastro e retomá-la depois.'
        : 'Trecho sem pavimento guardado separadamente. Você pode fazer outro cadastro e retomá-lo depois.', 'ok', 8000);
    } catch (error) {
      setAdminFormStatus(status, 'Não consegui guardar o rascunho neste aparelho. Verifique o espaço disponível.', 'error');
      console.warn('Falha ao salvar rascunho da rodovia:', error);
    } finally {
      saveButton.disabled = false;
      atualizarAcoesRascunhoTrecho();
    }
  }

  /** rascunhos e envio — retomar rascunho rodovia. Operações: pode exibir avisos. Elementos: #adminRoadForm, #adminRecordType, #adminFormStatus. */
  function retomarRascunhoRodovia(type) {
    const draft = obterRascunhoTrecho(type);
    if (!draft) {
      atualizarAcoesRascunhoTrecho();
      aviso('Não há rascunho deste tipo salvo neste aparelho.', 'warn');
      return;
    }
    const form = document.getElementById('adminRoadForm');
    const hasCurrentData = Array.from(form.querySelectorAll('input, textarea'))
      .some(field => String(field.value || '').trim());
    if (hasCurrentData && !window.confirm('Retomar o rascunho vai substituir os dados que estão no formulário. Continuar?')) return;
    form.reset();
    encerrarEdicaoRegistroAdmin();
    document.getElementById('adminRecordType').value = type;
    const fieldIds = type === 'restriction' ? CAMPOS_RASCUNHO_RESTRICAO : CAMPOS_RASCUNHO_TRECHO;
    for (const id of fieldIds) {
      const field = document.getElementById(id);
      if (field) field.value = String(draft.fields[id] || '');
    }
    rascunhoTrechoCarregado = type;
    atualizarCamposAdmin();
    setAdminFormStatus(document.getElementById('adminFormStatus'), type === 'restriction'
      ? 'Rascunho da restrição retomado. Confira os critérios e informe o fim, se necessário; nada foi enviado ao banco.'
      : 'Rascunho do trecho retomado. Marque o ponto final quando chegar ao fim; nada foi enviado ao banco ainda.');
    form.scrollIntoView({behavior:'smooth', block:'start'});
    atualizarAcoesRascunhoTrecho();
  }

  /** rascunhos e envio — retomar rascunho trecho. */
  function retomarRascunhoTrecho() { retomarRascunhoRodovia('dirt'); }
  /** rascunhos e envio — retomar rascunho restricao. */
  function retomarRascunhoRestricao() { retomarRascunhoRodovia('restriction'); }

  /** rascunhos e envio — excluir rascunho rodovia. Operações: pode exibir avisos. */
  function excluirRascunhoRodovia(type) {
    const key = chaveRascunhoTrecho(type);
    if (!key || !obterRascunhoTrecho(type)) return;
    if (!window.confirm('Excluir o rascunho salvo deste aparelho?')) return;
    localStorage.removeItem(key);
    if (rascunhoTrechoCarregado === type) rascunhoTrechoCarregado = null;
    atualizarAcoesRascunhoTrecho();
    aviso('Rascunho excluído deste aparelho.', 'ok');
  }

  /** rascunhos e envio — excluir rascunho trecho. */
  function excluirRascunhoTrecho() { excluirRascunhoRodovia('dirt'); }
  /** rascunhos e envio — excluir rascunho restricao. */
  function excluirRascunhoRestricao() { excluirRascunhoRodovia('restriction'); }

  /** rascunhos e envio — set admin form status. Operações: atualiza o conteúdo da tela. */
  function setAdminFormStatus(element, message, type = 'info') {
    if (!element) return;
    element.textContent = message;
    element.classList.remove('admin-form-status--success', 'admin-form-status--error');
    if (type === 'success') element.classList.add('admin-form-status', 'admin-form-status--success');
    else if (type === 'error') element.classList.add('admin-form-status', 'admin-form-status--error');
    else element.classList.remove('admin-form-status');
  }

  const adminRoadForm = document.getElementById('adminRoadForm');
  const adminRoadStatus = document.getElementById('adminFormStatus');
  /** rascunhos e envio — limpar sucesso ao iniciar novo registro. */
  function limparSucessoAoIniciarNovoRegistro() {
    if (adminRoadStatus?.classList.contains('admin-form-status--success')) {
      setAdminFormStatus(adminRoadStatus, '');
    }
  }
  adminRoadForm?.addEventListener('input', limparSucessoAoIniciarNovoRegistro);
  adminRoadForm?.addEventListener('change', limparSucessoAoIniciarNovoRegistro);

  document.getElementById('adminFuelStationForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = document.getElementById('adminFuelStatus');
    const submitButton = form.querySelector('button[type="submit"]');
    if (!['master', 'admin'].includes(currentAdminRole) || !currentUser) {
      setAdminFormStatus(status, 'Acesso administrativo necessário.', 'error');
      return;
    }
    const latText = document.getElementById('adminFuelLat').value.trim();
    const lngText = document.getElementById('adminFuelLng').value.trim();
    const lat = latText === '' ? NaN : Number(latText);
    const lng = lngText === '' ? NaN : Number(lngText);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      setAdminFormStatus(status, 'Toque em “Usar minha localização atual” ou marque o posto no mapa antes de salvar.', 'error');
      return;
    }
    if (!document.getElementById('adminFuelCity').value || !document.getElementById('adminFuelState').value) {
      setAdminFormStatus(status, 'Identificando cidade e UF do posto…');
      await preencherCidadeUfPorCoordenadas(lat, lng, 'fuel');
    }
    const name = document.getElementById('adminFuelName').value.trim().slice(0, 120);
    const city = document.getElementById('adminFuelCity').value.trim();
    const stateCode = document.getElementById('adminFuelState').value.trim().toUpperCase();
    submitButton.disabled = true;
    setAdminFormStatus(status, 'Conferindo o cadastro interno e os postos mapeados neste local…');
    try {
      const [savedSnapshot, osmResult] = await Promise.all([
        consultaPostosFaixaLatitude(lat-.001,lat+.001).limit(201).get({source:'server'}),
        buscarPostoOSMProximo(lat, lng).then(value => ({value})).catch(error => ({error}))
      ]);
      if (savedSnapshot.docs.length >= 201) throw new Error('Consulta de duplicidades muito ampla; tente novamente sem cadastrar outro ponto.');
      const postoOSM = osmResult.value || null;
      const osmMatches = postoOSM ? await db.collection('fuel_stations').where('osm_id','==',String(postoOSM.item.id)).limit(101).get({source:'server'}) : null;
      if (osmMatches && osmMatches.docs.length >= 101) throw new Error('Muitos registros com o mesmo identificador OSM. Revise o cadastro.');
      const candidatos = new Map([...savedSnapshot.docs,...(osmMatches?.docs || [])].map(doc => [doc.id,{id:doc.id,...doc.data()}]));
      const postosSalvos = [...candidatos.values()].filter(row => row.verification_status === 'verified' && Number.isFinite(row.location?.latitude) && Number.isFinite(row.location?.longitude));
      const erroOSM = Boolean(osmResult.error);
      const idOSM = postoOSM ? String(postoOSM.item.type) + '_' + String(postoOSM.item.id) : '';
      const cadastroOSM = postoOSM
        ? postosSalvos.find(row => row.osm_type === String(postoOSM.item.type) && row.osm_id === String(postoOSM.item.id))
        : null;
      const cadastroProximo = cadastroOSM || postosSalvos
        .map(row => ({
          row,
          distance: distanciaMetrosPostos(lat, lng, row.location.latitude, row.location.longitude)
        }))
        .filter(candidate => candidate.distance <= 80)
        .sort((a, b) => a.distance - b.distance)[0]?.row || null;

      if (cadastroProximo) {
        const distancia = distanciaMetrosPostos(lat, lng, cadastroProximo.location.latitude, cadastroProximo.location.longitude);
        const nomeExistente = cadastroProximo.name || 'Posto cadastrado';
        const infoOSM = postoOSM
          ? ' Encontrei também os dados do OpenStreetMap' + (postoOSM.distance <= 120 ? ' a ' + Math.round(postoOSM.distance) + ' m.' : '.') + ' Se confirmar, vou anexá-los ao mesmo cadastro.'
          : '';
        const reutilizar = window.confirm(
          'Já existe “' + nomeExistente + '” na base própria, a aproximadamente ' + Math.round(distancia) + ' m deste ponto.' +
          infoOSM + '\n\nOK: atualizar e aproveitar esse cadastro, sem criar outro.\nCancelar: informar que é outro posto.'
        );
        if (reutilizar) {
          setAdminFormStatus(status, 'Atualizando o cadastro existente…');
          const info = postoOSM ? metadadosPostoOSM(postoOSM.item) : null;
          const nomeAtualizado = name || info?.name || cadastroProximo.name;
          await persistirPostoCombustivel(
            db.collection('fuel_stations').doc(cadastroProximo.id),
            cadastroProximo.location.latitude,
            cadastroProximo.location.longitude,
            nomeAtualizado,
            info?.data || null,
            city,
            stateCode
          );
          setAdminFormStatus(status, 'Cadastro existente atualizado. Nenhum posto duplicado foi criado.', 'success');
          form.reset();
          await carregarPostosCombustivel();
          return;
        }
        const confirmarSeparado = window.confirm(
          'Confirma que este é realmente outro posto, diferente de “' + nomeExistente + '”, e deseja cadastrar um novo ponto?'
        );
        if (!confirmarSeparado) {
          setAdminFormStatus(status, 'Cadastro cancelado; nenhum posto foi alterado.');
          return;
        }
      }

      if (postoOSM && !cadastroProximo) {
        const info = metadadosPostoOSM(postoOSM.item);
        const nomeEncontrado = name || info.name || 'Posto mapeado';
        const importar = window.confirm(
          'Encontrei “' + nomeEncontrado + '” no OpenStreetMap, a aproximadamente ' +
          Math.round(postoOSM.distance) + ' m.\n\nOK: importar as informações e guardar este posto no banco do GPS.\nCancelar: informar que é outro posto.'
        );
        if (importar) {
          setAdminFormStatus(status, 'Salvando as informações encontradas no banco do GPS…');
          const id = 'osm_' + idOSM;
          const ref = db.collection('fuel_stations').doc(id);
          await persistirPostoCombustivel(ref, postoOSM.lat, postoOSM.lng, nomeEncontrado, info.data, city, stateCode);
          setAdminFormStatus(status, 'Posto encontrado e salvo no banco do GPS. Não foi criado um ponto duplicado.', 'success');
          form.reset();
          await carregarPostosCombustivel();
          return;
        }
        const confirmarSeparado = window.confirm(
          'Confirma que o posto mapeado é outro estabelecimento e deseja salvar o ponto informado manualmente?'
        );
        if (!confirmarSeparado) {
          status.textContent = 'Cadastro cancelado; nenhum posto foi alterado.';
          return;
        }
      } else if (!postoOSM && erroOSM && !cadastroProximo) {
        const continuar = window.confirm(
          'Não consegui consultar o OpenStreetMap agora. A busca no banco próprio não encontrou um posto próximo. Deseja continuar com o cadastro manual?'
        );
        if (!continuar) {
          setAdminFormStatus(status, 'Cadastro cancelado; a verificação externa não foi concluída.');
          return;
        }
      } else if (!postoOSM && !cadastroProximo) {
        const continuar = window.confirm(
          'Não encontrei um posto cadastrado ou mapeado até 120 m deste ponto. Deseja confirmar o cadastro de um novo posto?'
        );
        if (!continuar) {
          setAdminFormStatus(status, 'Cadastro cancelado.');
          return;
        }
      }

      setAdminFormStatus(status, 'Salvando novo posto…');
      const ref = db.collection('fuel_stations').doc();
      await persistirPostoCombustivel(ref, lat, lng, name || '', null, city, stateCode);
      setAdminFormStatus(status, name
        ? 'Posto “' + name + '” cadastrado no banco do GPS.'
        : 'Local do posto cadastrado no banco do GPS.', 'success');
      form.reset();
      await carregarPostosCombustivel();
    } catch (error) {
      const codigoErro = String(error.code || 'erro-desconhecido').replace(/^firestore\//, '');
      const mensagemErro = codigoErro === 'permission-denied'
        ? 'O Firestore recusou o cadastro (' + codigoErro + '). Publique as regras atuais do arquivo firestore.rules no Firebase e tente novamente.'
        : 'Não foi possível salvar o posto (' + codigoErro + '). Confira a conexão e tente novamente.';
      setAdminFormStatus(status, mensagemErro, 'error');
      console.warn('Falha na verificação ou cadastro do posto:', error.code || error.message);
    } finally {
      submitButton.disabled = false;
    }
  });

  document.getElementById('adminRecordType').addEventListener('change', atualizarCamposAdmin);
  document.getElementById('adminTollPerAxle').addEventListener('input', () => atualizarTarifasPorEixo());
  document.getElementById('adminRoadForm').addEventListener('reset', () => queueMicrotask(() => atualizarTarifasPorEixo(false)));
  atualizarCamposAdmin();
  document.getElementById('adminRoadForm').addEventListener('submit', async event => {
    event.preventDefault();
    if (!['master', 'admin'].includes(currentAdminRole) || !currentUser) { aviso('Acesso administrativo necessário.', 'error'); return; }
    const escolhido = document.getElementById('adminRecordType').value;
    const categoria = tiposEstabelecimento[escolhido];
    const type = categoria ? 'truck_gate' : escolhido;
    if (adminRecordEdit?.masterMapEditUid && (!masterPodeEditarMapa() || currentUser.uid !== adminRecordEdit.masterMapEditUid)) return aviso('Apenas masters podem salvar esta edição.', 'error');
    const submittedAsNewRecord = !adminRecordEdit;
    const latText = document.getElementById('adminLat').value.trim();
    const lngText = document.getElementById('adminLng').value.trim();
    const lat = latText === '' ? NaN : Number(latText);
    const lng = lngText === '' ? NaN : Number(lngText);
    const status = document.getElementById('adminFormStatus');
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) { setAdminFormStatus(status, 'Use sua localização atual ou marque o ponto no mapa antes de salvar.', 'error'); return; }
    const name = document.getElementById('adminName').value.trim();
    const original = adminRecordEdit?.original || null;
    const common = {
      name,
      road_name: document.getElementById('adminRoadName').value.trim(),
      km: document.getElementById('adminKm').value.trim(),
      city: document.getElementById('adminCity').value.trim(),
      state_code: document.getElementById('adminState').value.trim().toUpperCase(),
      description: document.getElementById('adminDescription').value.trim(),
      source_url: document.getElementById('adminSource').value.trim(),
      verification_status: 'verified',
      created_by: original?.created_by || currentUser.uid,
      created_at: original?.created_at || firebase.firestore.FieldValue.serverTimestamp(),
      updated_at: firebase.firestore.FieldValue.serverTimestamp()
    };
    /** rascunhos e envio — optional number. */
    const optionalNumber = id => document.getElementById(id).value === '' ? null : Number(document.getElementById(id).value);
    let collection;
    if (categoria) {
      common.facility_type = escolhido;
      common.description = [categoria,common.description].filter(Boolean).join(' • ');
      if (common.description.length>500) return setAdminFormStatus(status,'Encurte a descrição do estabelecimento.','error');
    }
    let record = {...common};
    if (type === 'truck_gate' && (!name || !common.city || !Object.values(ADMIN_UFS).includes(common.state_code) ||
        lat < -34 || lat > 6 || lng < -74 || lng > -28)) {
      setAdminFormStatus(status, 'Informe a empresa, o município, a UF e marque a entrada no Brasil.', 'error');
      return;
    }
    if (type === 'viaduto') {
      const height = optionalNumber('adminHeight');
      const width = optionalNumber('adminWidth');
      if (!Number.isFinite(height) || height <= 0) { setAdminFormStatus(status, 'Informe a altura livre do viaduto.', 'error'); return; }
      if (width != null && (!Number.isFinite(width) || width <= 0)) { setAdminFormStatus(status, 'Informe uma largura válida ou deixe o campo em branco.', 'error'); return; }
      collection = 'road_clearances';
      record = {...record, location: new firebase.firestore.GeoPoint(lat, lng), clearance_height_m: height, clearance_width_m: width};
    } else if (type === 'restriction') {
      collection = 'road_restrictions';
      record = {...record, location: new firebase.firestore.GeoPoint(lat, lng)};
      const vehicle = document.getElementById('adminRestrictedVehicle').value;
      const axles = optionalNumber('adminRestrictedAxles');
      const weight = optionalNumber('adminRestrictedWeight');
      if (vehicle && !['all','articulated','rigid'].includes(vehicle)) { setAdminFormStatus(status, 'Selecione um veículo válido.', 'error'); return; }
      if (axles != null && (!Number.isInteger(axles) || axles < 2 || axles > 20)) { setAdminFormStatus(status, 'Informe de 2 a 20 eixos.', 'error'); return; }
      if (weight != null && (!Number.isFinite(weight) || weight <= 0)) { setAdminFormStatus(status, 'Informe um PBTC positivo em toneladas.', 'error'); return; }
      if (vehicle) record.restricted_vehicle_type = vehicle;
      if (axles != null) record.restricted_axles = axles;
      if (weight != null) record.restricted_pbtc_above_t = weight;
      const finalKm = document.getElementById('adminRestrictionEndKm').value.trim();
      if (finalKm) record.end_km = finalKm;
      const endLat = document.getElementById('adminEndLat').value.trim();
      const endLng = document.getElementById('adminEndLng').value.trim();
      if (endLat || endLng) {
        if (!endLat || !endLng || !Number.isFinite(Number(endLat)) || !Number.isFinite(Number(endLng)) || Math.abs(Number(endLat)) > 90 || Math.abs(Number(endLng)) > 180) { setAdminFormStatus(status, 'Marque um ponto final válido ou deixe as duas coordenadas vazias.', 'error'); return; }
        record.end_location = new firebase.firestore.GeoPoint(Number(endLat), Number(endLng));
        record.end_city = document.getElementById('adminEndCity').value.trim();
        record.end_state_code = document.getElementById('adminEndState').value.trim().toUpperCase();
        for (const key of ['geometry','path']) {
          if (Array.isArray(original?.[key]) && original[key].length > 1) {
            const middle = original[key].slice(1,-1).map(pontoParaCampoAdmin).filter(Boolean);
            record[key] = [record.location,...middle.map(p=>new firebase.firestore.GeoPoint(p.lat,p.lng)),record.end_location];
          }
        }
      }
      for (const [field, id] of [['max_height_m','adminMaxHeight'], ['max_width_m','adminMaxWidth'], ['max_length_m','adminMaxLength']]) {
        const value = optionalNumber(id); if (value != null) record[field] = value;
      }
      const surface = document.getElementById('adminSurface').value;
      if (surface) record.surface = surface;
      const start = document.getElementById('adminBlockedStart').value;
      const end = document.getElementById('adminBlockedEnd').value;
      if (!!start !== !!end) { setAdminFormStatus(status, 'Preencha os dois horários ou deixe ambos vazios.', 'error'); return; }
      if (start) { record.blocked_hours_start = start; record.blocked_hours_end = end; }
      const validFrom = document.getElementById('adminValidFrom').value;
      const validUntil = document.getElementById('adminValidUntil').value;
      if (validFrom && validUntil && new Date(validFrom) > new Date(validUntil)) { setAdminFormStatus(status, 'O fim da vigência deve ser posterior ao início.', 'error'); return; }
      for (const [field, id] of [['valid_from','adminValidFrom'], ['valid_until','adminValidUntil']]) {
        const value = document.getElementById(id).value;
        if (value) record[field] = firebase.firestore.Timestamp.fromDate(new Date(value));
      }
    } else if (type === 'weigh_station') {
      const allDay = document.getElementById('adminWeigh24h').checked;
      const start = document.getElementById('adminWeighStart').value, end = document.getElementById('adminWeighEnd').value;
      const days = Array.from(document.querySelectorAll('#adminWeighDays input:checked'), el=>Number(el.value));
      if (!allDay && (!!start !== !!end || ((start || end) && !days.length))) { setAdminFormStatus(status, 'Informe os dois horários e os dias, ou deixe o horário desconhecido.', 'error'); return; }
      collection = 'road_restrictions';
      record = {...record, record_type:type, location:new firebase.firestore.GeoPoint(lat,lng),
        weigh_direction:document.getElementById('adminWeighDirection').value.trim(),
        weigh_operator:document.getElementById('adminWeighOperator').value.trim(),
        weigh_24h:allDay, weigh_start:allDay?'':start, weigh_end:allDay?'':end, weigh_days:days};
    } else if (type === 'police_base') {
      collection = 'road_restrictions';
      record = {...record, record_type:'police_base', location:new firebase.firestore.GeoPoint(lat, lng)};
    } else if (['restaurant', 'snack_bar', 'cabana', 'dealership', 'tire_shop', 'truck_workshop', 'auto_electrician', 'truck_accessories', 'road_support_base', 'parking','truck_gate'].includes(type)) {
      collection = 'road_restrictions';
      record = {...record, record_type: type, location: new firebase.firestore.GeoPoint(lat, lng)};
    } else if (type === 'toll') {
      const base = optionalNumber('adminTollPerAxle');
      if (base != null && !calcularTarifasPorEixo(base)) { setAdminFormStatus(status, 'Informe um valor por eixo válido, ou deixe o campo vazio.', 'error'); return; }
      if (base != null) atualizarTarifasPorEixo();
      const prices = {...(original?.toll_price_by_axle || {})};
      for (let axle = 2; axle <= 9; axle++) {
        const value = optionalNumber('adminTollAxle' + axle);
        if (value != null && (!Number.isFinite(value) || value < 0)) { setAdminFormStatus(status, 'Informe tarifas válidas, zero ou maior.', 'error'); return; }
        if (value != null) prices[String(axle)] = value;
      }
      collection = 'road_restrictions';
      record = {
        ...record,
        record_type: 'toll',
        location: new firebase.firestore.GeoPoint(lat, lng),
        toll_price_per_axle: base,
        ...(Object.keys(prices).length ? {toll_price_by_axle: prices} : {})
      };
    } else if (type === 'radar' || type === 'speed_bump') {
      const speedLimit = optionalNumber(type === 'radar' ? 'adminRadarSpeedLimit' : 'adminSpeedBumpSpeed');
      if (type === 'radar' && (!speedLimit || speedLimit < 1 || speedLimit > 200)) {
        setAdminFormStatus(status, 'Informe um limite para caminhões entre 1 e 200 km/h.', 'error');
        return;
      }
      if (speedLimit != null && (speedLimit < 1 || speedLimit > 200)) {
        setAdminFormStatus(status, 'A velocidade precisa ficar entre 1 e 200 km/h.', 'error');
        return;
      }
      collection = 'road_restrictions';
      record = {
        ...record,
        alert_type: type,
        location: new firebase.firestore.GeoPoint(lat, lng),
        ...(speedLimit != null ? {speed_limit_kmh: speedLimit} : {})
      };
    } else {
      const endLatText = document.getElementById('adminEndLat').value.trim();
      const endLngText = document.getElementById('adminEndLng').value.trim();
      const endLat = endLatText === '' ? NaN : Number(endLatText);
      const endLng = endLngText === '' ? NaN : Number(endLngText);
      if (!Number.isFinite(endLat) || !Number.isFinite(endLng) || Math.abs(endLat) > 90 || Math.abs(endLng) > 180) { setAdminFormStatus(status, 'Use sua localização atual ou marque o ponto final no mapa.', 'error'); return; }
      collection = 'road_segments';
      record = {
        ...record,
        surface: type === 'mountain_pass' ? 'mountain' : 'unpaved',
        ...(type === 'mountain_pass' ? {record_type: 'mountain_pass'} : {}),
        start_location: new firebase.firestore.GeoPoint(lat, lng),
        end_location: new firebase.firestore.GeoPoint(endLat, endLng),
        end_city: document.getElementById('adminEndCity').value.trim(),
        end_state_code: document.getElementById('adminEndState').value.trim().toUpperCase(),
        geometry: [new firebase.firestore.GeoPoint(lat, lng), ...coordenadasRegistroAdmin(original || {}).slice(1,-1).map(p => new firebase.firestore.GeoPoint(p.lat,p.lng)), new firebase.firestore.GeoPoint(endLat, endLng)]
      };
    }
    setAdminFormStatus(status, 'Salvando registro…');
    let registroGravado = false;
    let pontoEnfileiradoOffline = false;
    try {
      if (adminRecordEdit) {
        if (collection !== adminRecordEdit.collection) throw new Error('O tipo do registro não pode ser alterado durante a edição.');
        const editedRecord = {...record};
        if (type === 'restriction') {
          for (const field of ['max_height_m', 'max_width_m', 'max_length_m', 'surface', 'blocked_hours_start', 'blocked_hours_end', 'valid_from', 'valid_until', 'restricted_vehicle_type', 'restricted_axles', 'restricted_pbtc_above_t', 'end_km', 'end_location', 'end_city', 'end_state_code']) {
            if (!(field in editedRecord)) editedRecord[field] = null;
          }
        }
        if (type === 'radar' || type === 'speed_bump') editedRecord.speed_limit_kmh = record.speed_limit_kmh ?? null;
        if (currentAdminRole === 'admin') {
          const requestRef = db.collection('admin_update_requests').doc();
          const requestData = {
            target_collection: collection,
            target_id: adminRecordEdit.id,
            proposed_data: editedRecord,
            record_type: type,
            record_name: name || adminRecordEdit.original.name || adminRecordEdit.original.road_name || 'Registro sem nome',
            submitter_name: String(currentUser.displayName || currentUser.email || '').slice(0, 120),
            created_by: currentUser.uid,
            status: 'pending',
            created_at: firebase.firestore.FieldValue.serverTimestamp()
          };
          if (!navigator.onLine) {
            const savedRequest = {...requestData, proposed_data:{...requestData.proposed_data}};
            delete savedRequest.created_at;
            delete savedRequest.proposed_data.updated_at;
            enfileirarPontoAdmin({kind:'admin_update_request', requestId:requestRef.id, request:serializarPontoOffline(savedRequest)});
            pontoEnfileiradoOffline = true;
            setAdminFormStatus(status, 'Alteração guardada neste aparelho. Será enviada para aprovação quando a internet voltar.', 'success');
          } else {
            await requestRef.set(requestData);
            setAdminFormStatus(status, 'Alteração enviada. Ela será aplicada após aprovação de um master.', 'success');
          }
          registroGravado = true;
        } else {
          const ref = db.collection(collection).doc(adminRecordEdit.id);
          const auditRef = db.collection('admin_audit_logs').doc();
          const updated = {...editedRecord, updated_at: firebase.firestore.FieldValue.serverTimestamp()};
          const auditRecord = criarRegistroAuditoria('update', collection, adminRecordEdit.id, updated, type);
          if (!navigator.onLine) {
            const savedRecord = {...updated};
            delete savedRecord.updated_at;
            const savedAudit = {...auditRecord};
            delete savedAudit.created_at;
            enfileirarPontoAdmin({
              kind:'update', collection, documentId:ref.id, auditId:auditRef.id,
              record:serializarPontoOffline(savedRecord), audit:serializarPontoOffline(savedAudit)
            });
            pontoEnfileiradoOffline = true;
            setAdminFormStatus(status, 'Alteração guardada neste aparelho e aguardando sincronização.', 'success');
          } else {
            const batch = db.batch();
            batch.set(ref, updated, {merge: true});
            batch.set(auditRef, auditRecord);
            await batch.commit();
            setAdminFormStatus(status, 'Alteração aplicada e registrada na auditoria.', 'success');
          }
          registroGravado = true;
        }
      } else {
        const recordRef = db.collection(collection).doc();
        const auditRef = db.collection('admin_audit_logs').doc();
        const auditRecord = criarRegistroAuditoria('insert', collection, recordRef.id, record, type);
        if (!navigator.onLine) {
          const savedRecord = {...record};
          delete savedRecord.created_at;
          delete savedRecord.updated_at;
          const savedAudit = {...auditRecord};
          delete savedAudit.created_at;
          enfileirarPontoAdmin({
            kind:'create', collection, documentId:recordRef.id, auditId:auditRef.id,
            record:serializarPontoOffline(savedRecord), audit:serializarPontoOffline(savedAudit)
          });
          pontoEnfileiradoOffline = true;
          setAdminFormStatus(status, 'Ponto guardado neste aparelho e aguardando sincronização.', 'success');
        } else {
          const batch = db.batch();
          batch.set(recordRef, record);
          batch.set(auditRef, auditRecord);
          await batch.commit();
          setAdminFormStatus(status, type === 'toll'
            ? 'Pedágio salvo com sucesso e registro incluído na auditoria.'
            : 'Registro salvo e a inclusão foi registrada na auditoria.', 'success');
        }
        registroGravado = true;
      }
      event.target.reset();
      encerrarEdicaoRegistroAdmin();
      document.getElementById('adminMaxHeight').value = '';
      document.getElementById('adminMaxWidth').value = '';
      document.getElementById('adminMaxLength').value = '';
      document.getElementById('adminRadarSpeedLimit').value = '';
      document.getElementById('adminSpeedBumpSpeed').value = '';
      if (['dirt','restriction'].includes(type) && submittedAsNewRecord) {
        const draftKey = chaveRascunhoTrecho(type);
        if (draftKey) localStorage.removeItem(draftKey);
        if (rascunhoTrechoCarregado === type) rascunhoTrechoCarregado = null;
      }
      atualizarAcoesRascunhoTrecho();
      atualizarCamposAdmin();
      atualizarResumoPontosAdminPendentes();
      if (!pontoEnfileiradoOffline) {
        if (collection === 'road_clearances') await carregarViadutosOficiais();
        if (collection === 'road_restrictions') await loadOfficialAlerts();
        if (collection === 'road_segments') await carregarSegmentosAdministrativos();
        await carregarRegistrosAdmin();
      }
    } catch (error) {
      const codigoErro = String(error.code || 'erro-desconhecido').replace(/^firestore\//, '');
      const nomeRegistro = type === 'toll' ? 'pedágio' : 'registro';
      if (registroGravado) {
        setAdminFormStatus(status, 'O ' + nomeRegistro + ' foi salvo, mas a lista não atualizou (' + codigoErro + '). Atualize a Administração.', 'success');
      } else if (codigoErro === 'permission-denied') {
        setAdminFormStatus(status, 'O Firestore recusou salvar o ' + nomeRegistro + ' (permission-denied). Publique as regras atuais do arquivo firestore.rules e tente novamente.', 'error');
      } else {
        setAdminFormStatus(status, 'Falha ao salvar o ' + nomeRegistro + ' (' + codigoErro + '). Confira a conexão e tente novamente.', 'error');
      }
      console.warn('Registro administrativo recusado:', error.code || error.message);
    }
  });

  // Base histórica INTERMAT (julho/2021). Apenas referência visual:
  // não alimentar bloqueios de rota ou avisos de piso confirmado com dados antigos.
  let catalogoTerraMt = null;
  let consultaTerraMt = null;
  let ultimaJanelaTerraMt = '';
  const LIMITE_TERRA_MT = [[-18.2,-61.7],[-8.6,-50.3]];

  