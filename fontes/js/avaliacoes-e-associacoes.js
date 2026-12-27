/* AVALIACOES E ASSOCIACOES */
/** avaliacoes e associacoes — abrir detalhes posto. Operações: pode exibir avisos, atualiza o conteúdo da tela, registra eventos. Elementos: #fuelStationDetail, #fuelStationList, #fuelRatingSummary. */
async function abrirDetalhesPosto(stationId) {
      const station = fuelStations.find(row => row.id === stationId);
      if (!station) {
        aviso('Este posto não está disponível na lista atual.', 'warn');
        return;
      }
      selectedFuelStationId = station.id;
      const detail = document.getElementById('fuelStationDetail');
      detail.hidden = false;
      const resumoPosto = [
        station.source === 'openstreetmap' ? 'Informações importadas do OpenStreetMap.' : 'Local marcado pela administração.',
        station.osm_brand && 'Marca: ' + station.osm_brand,
        station.osm_operator && 'Operadora: ' + station.osm_operator,
        station.osm_address && 'Endereço: ' + station.osm_address,
        station.osm_phone && 'Telefone: ' + station.osm_phone,
        station.osm_opening_hours && 'Horário: ' + station.osm_opening_hours,
        station.osm_fuel_types && 'Combustíveis: ' + station.osm_fuel_types,
        station.osm_services && 'Serviços: ' + station.osm_services
      ].filter(Boolean).join(' · ');
      detail.innerHTML = '<div class="card"><strong>' + textoSeguro(station.name || 'Posto de combustível') +
        '</strong><p class="small">' + textoSeguro(resumoPosto || 'O perfil empresarial ainda não foi preenchido.') + '</p><p id="fuelRatingSummary" class="fuel-rating">Carregando avaliações…</p><button class="btn full" type="button" id="fuelStationRouteButton">Traçar rota até aqui</button><button class="btn secondary full" type="button" onclick="voltarListaPostos()">Voltar à lista</button></div>' +
        '<div id="fuelReviewsList"></div>' +
        '<form id="fuelReviewForm" class="card">' +
        '<h3>Avaliar este posto</h3>' +
        '<div class="fuel-review-field"><label for="fuelReviewRating">Sua nota</label>' +
        '<select id="fuelReviewRating" required><option value="5">★★★★★ — Muito bom</option><option value="4">★★★★ — Bom</option><option value="3">★★★ — Regular</option><option value="2">★★ — Ruim</option><option value="1">★ — Muito ruim</option></select></div>' +
        '<div class="fuel-review-field"><label for="fuelReviewComment">Comentário (opcional)</label>' +
        '<textarea id="fuelReviewComment" maxlength="300" rows="3" placeholder="Compartilhe sua experiência com respeito."></textarea></div>' +
        '<p class="small fuel-review-hint">Uma avaliação por conta. Você pode editar sua nota depois.</p>' +
        '<button class="btn full" type="submit">Salvar avaliação</button><p id="fuelReviewStatus" class="small" aria-live="polite"></p></form>';
      globalThis.prePerfisGPS?.montar(detail.querySelector('.card'),station,{expandido:true});
      detail.querySelector('#fuelStationRouteButton')?.addEventListener('click', () => routeToFixedPoint(station.name || 'Posto de combustível', station.location.latitude, station.location.longitude));
      if (!currentUser) {
        document.getElementById('fuelStationList').hidden = true;
        detail.querySelector('#fuelReviewForm')?.remove();
        const rating = detail.querySelector('#fuelRatingSummary');
        if (rating) rating.textContent = 'Entre na sua conta para consultar e enviar avaliações.';
        return;
      }
      if (['master', 'admin'].includes(currentAdminRole)) {
        const editButton = document.createElement('button');
        editButton.className = 'btn secondary full';
        editButton.type = 'button';
        editButton.textContent = 'Editar e associar posto real';
        editButton.addEventListener('click', () => void editarAssociacaoPosto(station.id));
        detail.querySelector('.card')?.append(editButton);
      }
      document.getElementById('fuelStationList').hidden = true;
      try {
        const snapshot = await db.collection('fuel_station_reviews')
          .where('station_id', '==', station.id).limit(100).get();
        if (selectedFuelStationId !== station.id) return;
        const reviews = snapshot.docs.map(doc => doc.data());
        const average = reviews.length ? reviews.reduce((sum, row) => sum + Number(row.rating || 0), 0) / reviews.length : 0;
        document.getElementById('fuelRatingSummary').textContent = reviews.length
          ? '★ ' + average.toFixed(1).replace('.', ',') + ' de 5 · ' + reviews.length + (reviews.length === 1 ? ' avaliação' : ' avaliações')
          : 'Ainda sem avaliações';
        const reviewList = document.getElementById('fuelReviewsList');
        reviewList.replaceChildren();
        reviews.sort((a, b) => (b.updated_at?.toMillis?.() || 0) - (a.updated_at?.toMillis?.() || 0));
        for (const review of reviews) {
          const card = document.createElement('article');
          card.className = 'card';
          const score = document.createElement('strong');
          score.className = 'fuel-rating';
          score.textContent = '★'.repeat(Math.max(1, Math.min(5, Number(review.rating) || 1))) + ' · ' + Number(review.rating || 0) + '/5';
          card.append(score);
          if (review.comment) {
            const comment = document.createElement('p');
            comment.className = 'small';
            comment.textContent = review.comment;
            card.append(comment);
          }
          reviewList.append(card);
        }
        const ownRef = db.collection('fuel_station_reviews').doc(station.id + '_' + currentUser.uid);
        const own = await ownRef.get();
        if (own.exists && selectedFuelStationId === station.id) {
          document.getElementById('fuelReviewRating').value = String(own.data().rating || 5);
          document.getElementById('fuelReviewComment').value = own.data().comment || '';
        }
        document.getElementById('fuelReviewForm').addEventListener('submit', salvarAvaliacaoPosto);
      } catch (error) {
        document.getElementById('fuelRatingSummary').textContent = 'Avaliações indisponíveis no momento.';
        console.warn('Avaliações de postos indisponíveis:', error.code || error.message);
      }
    }

    /** avaliacoes e associacoes — salvar avaliacao posto. Operações: pode exibir avisos, atualiza o conteúdo da tela. Elementos: #fuelReviewStatus, #fuelReviewRating, #fuelReviewComment. */
    async function salvarAvaliacaoPosto(event) {
      event.preventDefault();
      const user = currentUser;
      const stationId = selectedFuelStationId;
      if (!user || !stationId) {
        aviso('Entre na conta para salvar uma avaliação.', 'warn');
        return;
      }
      const status = document.getElementById('fuelReviewStatus');
      const rating = Number(document.getElementById('fuelReviewRating').value);
      const comment = document.getElementById('fuelReviewComment').value.trim();
      if (!Number.isInteger(rating) || rating < 1 || rating > 5 || comment.length > 300) {
        status.textContent = 'Confira a nota e o limite de 300 caracteres.';
        return;
      }
      status.textContent = 'Salvando sua avaliação…';
      const ref = db.collection('fuel_station_reviews').doc(stationId + '_' + user.uid);
      try {
        const old = await ref.get();
        const record = {
          station_id: stationId,
          user_id: user.uid,
          rating,
          comment,
          updated_at: firebase.firestore.FieldValue.serverTimestamp()
        };
        if (!old.exists) record.created_at = firebase.firestore.FieldValue.serverTimestamp();
        await ref.set(record, {merge: true});
        status.textContent = 'Avaliação salva. Obrigado por ajudar outros motoristas.';
        await abrirDetalhesPosto(stationId);
      } catch (error) {
        status.textContent = 'Não foi possível salvar. Confira a conexão e as regras do Firestore.';
        console.warn('Falha ao salvar avaliação:', error.code || error.message);
      }
    }

    /** avaliacoes e associacoes — voltar lista postos. Elementos: #fuelStationDetail, #fuelStationList. */
    function voltarListaPostos() {
      document.getElementById('fuelStationDetail').hidden = true;
      document.getElementById('fuelStationList').hidden = false;
      selectedFuelStationId = null;
    }

    /** avaliacoes e associacoes — editar associacao posto. Operações: pode exibir avisos, atualiza o conteúdo da tela, registra eventos. Elementos: #fuelStationList, #fuelStationDetail. */
    async function editarAssociacaoPosto(stationId, masterMapEditUid = null, freshStation = null) {
      if (masterMapEditUid && (!masterPodeEditarMapa() || currentUser.uid !== masterMapEditUid)) return;
      if (!['master', 'admin'].includes(currentAdminRole) || !currentUser) {
        aviso('Acesso administrativo necessário.', 'error');
        return;
      }
      const station = freshStation || fuelStations.find(row => row.id === stationId);
      if (!station) {
        aviso('Este posto não está disponível na lista atual.', 'warn');
        return;
      }

      fuelStationEditManualPoint = null;
      selectedFuelStationId = station.id;
      const list = document.getElementById('fuelStationList');
      const detail = document.getElementById('fuelStationDetail');
      list.hidden = true;
      detail.hidden = false;
      detail.replaceChildren();

      const form = document.createElement('form');
      form.className = 'card admin-form';
      const heading = document.createElement('h3');
      heading.textContent = 'Editar e associar posto';
      const explanation = document.createElement('p');
      explanation.className = 'small';
      explanation.textContent = 'Escolha uma das duas ações. Para mesclar, associe um posto encontrado no mapa ou marque manualmente a posição real. A edição mantém o mesmo cadastro e preserva as avaliações.';
      const nameLabel = document.createElement('label');
      nameLabel.htmlFor = 'fuelAdminEditName';
      nameLabel.textContent = 'Nome que aparecerá no app';
      const nameInput = document.createElement('input');
      nameInput.id = 'fuelAdminEditName';
      nameInput.maxLength = 120;
      nameInput.required = true;
      nameInput.value = station.name || '';
      const cityInput = document.createElement('input'); cityInput.maxLength = 80; cityInput.value = station.city || ''; cityInput.id = 'fuelAdminEditCity';
      const stateInput = document.createElement('input'); stateInput.maxLength = 2; stateInput.value = station.state_code || ''; stateInput.id = 'fuelAdminEditState';
      const cityLabel = document.createElement('label'); cityLabel.htmlFor = cityInput.id; cityLabel.textContent = 'Cidade';
      const stateLabel = document.createElement('label'); stateLabel.htmlFor = stateInput.id; stateLabel.textContent = 'UF';

      const modeLabel = document.createElement('label');
      modeLabel.htmlFor = 'fuelAdminEditMode';
      modeLabel.textContent = 'O que deseja fazer?';
      const modeSelect = document.createElement('select');
      modeSelect.id = 'fuelAdminEditMode';
      const keepOption = document.createElement('option');
      keepOption.value = 'keep';
      keepOption.textContent = masterMapEditUid ? 'Manter a localização atual e editar os dados' : 'Manter a localização atual e editar somente o nome';
      const mergeOption = document.createElement('option');
      mergeOption.value = 'merge';
      mergeOption.textContent = 'Mesclar com o posto real e mover o marcador para ele';
      modeSelect.append(keepOption, mergeOption);

      const osmLabel = document.createElement('label');
      osmLabel.htmlFor = 'fuelAdminEditOsm';
      osmLabel.textContent = 'Posto real encontrado no mapa';
      const candidateSelect = document.createElement('select');
      candidateSelect.id = 'fuelAdminEditOsm';
      candidateSelect.disabled = true;
      const candidatePlaceholder = document.createElement('option');
      candidatePlaceholder.value = '';
      candidatePlaceholder.textContent = 'Carregando correspondências…';
      candidateSelect.append(candidatePlaceholder);

      const mapPick = document.createElement('button');
      mapPick.className = 'btn secondary full';
      mapPick.type = 'button';
      mapPick.textContent = 'Marcar manualmente a posição real no mapa';
      mapPick.addEventListener('click', () => {
        if ((masterMapEditUid && (!masterPodeEditarMapa() || currentUser.uid !== masterMapEditUid)) || !['master', 'admin'].includes(currentAdminRole)) {
          aviso('Acesso administrativo necessário.', 'error');
          return;
        }
        adminPinTarget = 'fuel-edit';
        fecharPaineis();
        aviso('Toque no mapa exatamente na posição do posto real.');
      });

      const preview = document.createElement('p');
      preview.id = 'fuelAdminEditPreview';
      preview.className = 'small';
      preview.setAttribute('aria-live', 'polite');
      preview.textContent = 'Buscando postos mapeados em até 350 m…';
      const status = document.createElement('p');
      status.className = 'small';
      status.setAttribute('aria-live', 'polite');
      const actions = document.createElement('div');
      actions.className = 'field-grid';
      const save = document.createElement('button');
      save.className = 'btn full';
      save.type = 'submit';
      save.textContent = masterMapEditUid ? 'Salvar alterações' : 'Salvar associação';
      save.disabled = true;
      const cancel = document.createElement('button');
      cancel.className = 'btn secondary full';
      cancel.type = 'button';
      cancel.textContent = 'Cancelar';
      cancel.addEventListener('click', () => {
        fuelStationEditManualPoint = null;
        void abrirDetalhesPosto(station.id);
      });
      actions.append(save, cancel);
      if (masterPodeEditarMapa()) {
        const remove = document.createElement('button');
        remove.type = 'button'; remove.className = 'btn danger full'; remove.textContent = 'Excluir este ponto';
        remove.addEventListener('click', async () => {
          remove.disabled = true;
          try { await excluirRegistroAdmin('fuel_stations', station.id, station.name || 'este posto'); }
          finally { remove.disabled = false; }
        });
        actions.append(remove);
      }
      form.append(
        heading, explanation, nameLabel, nameInput, ...(masterMapEditUid ? [cityLabel,cityInput,stateLabel,stateInput] : []), modeLabel, modeSelect,
        osmLabel, candidateSelect, mapPick, preview, status, actions
      );
      detail.append(form);

      let candidates = [];
      try {
        candidates = await buscarPostosOSMProximos(
          station.location.latitude,
          station.location.longitude,
          350
        );
        if (selectedFuelStationId !== station.id) return;
        candidateSelect.replaceChildren();
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = candidates.length
          ? 'Selecione o posto real correto'
          : 'Nenhuma correspondência retornada; marque no mapa';
        candidateSelect.append(placeholder);
        for (const candidate of candidates) {
          const info = metadadosPostoOSM(candidate.item);
          const option = document.createElement('option');
          option.value = String(candidate.item.type) + '_' + String(candidate.item.id);
          const label = info.name || info.data.osm_brand || info.data.osm_operator || 'Posto mapeado';
          option.textContent = label + ' · ' + Math.round(candidate.distance) + ' m · ' +
            String(candidate.item.type) + '/' + String(candidate.item.id);
          candidateSelect.append(option);
        }
        preview.textContent = candidates.length
          ? 'Escolha a correspondência correta. A outra opção mantém o marcador onde está.'
          : 'Não encontrei postos mapeados em até 350 m. Você pode marcar a posição real no mapa.';
      } catch (error) {
        candidateSelect.replaceChildren();
        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.textContent = 'Busca externa indisponível; marque no mapa';
        candidateSelect.append(placeholder);
        preview.textContent = 'Não consegui consultar o mapa. A opção de marcar manualmente a posição real continua disponível.';
        console.warn('Consulta de postos para edição indisponível:', error.code || error.message);
      }
      save.disabled = false;

      /** avaliacoes e associacoes — selected candidate. */
      const selectedCandidate = () => candidates.find(row =>
        String(row.item.type) + '_' + String(row.item.id) === candidateSelect.value
      );
      /** avaliacoes e associacoes — update preview. Operações: atualiza o conteúdo da tela. */
      const updatePreview = () => {
        const candidate = selectedCandidate();
        if (modeSelect.value === 'keep') {
          preview.textContent = masterMapEditUid ? 'A localização atual será mantida; os dados informados serão atualizados.' : 'A localização atual será mantida; somente o nome será alterado.';
          return;
        }
        if (candidate) {
          const info = metadadosPostoOSM(candidate.item);
          if (info.name) nameInput.value = info.name;
          preview.textContent = [
            'Correspondência selecionada: ' + (info.name || 'Posto mapeado'),
            'Distância: ' + Math.round(candidate.distance) + ' m',
            info.data.osm_brand && 'Marca: ' + info.data.osm_brand,
            info.data.osm_address && 'Endereço: ' + info.data.osm_address,
            info.data.osm_fuel_types && 'Combustíveis: ' + info.data.osm_fuel_types,
            info.data.osm_services && 'Serviços: ' + info.data.osm_services
          ].filter(Boolean).join(' · ');
          return;
        }
        if (fuelStationEditManualPoint?.stationId === station.id) {
          preview.textContent = 'Ponto real marcado no mapa. O marcador atual será movido para essa posição.';
          return;
        }
        preview.textContent = 'Escolha o posto real encontrado ou marque sua posição no mapa para mover o marcador.';
      };
      modeSelect.addEventListener('change', () => {
        candidateSelect.disabled = modeSelect.value !== 'merge' || candidates.length === 0;
        updatePreview();
      });
      candidateSelect.addEventListener('change', updatePreview);
      modeSelect.dispatchEvent(new Event('change'));

      form.addEventListener('submit', async event => {
        event.preventDefault();
        if ((masterMapEditUid && (!masterPodeEditarMapa() || currentUser.uid !== masterMapEditUid)) || !['master', 'admin'].includes(currentAdminRole) || !currentUser) {
          status.textContent = 'Acesso administrativo necessário.';
          return;
        }
        const name = nameInput.value.trim().slice(0, 120);
        if (!name) {
          status.textContent = 'Informe o nome que deve aparecer no app.';
          return;
        }
        const candidate = modeSelect.value === 'merge' ? selectedCandidate() : null;
        const point = fuelStationEditManualPoint?.stationId === station.id
          ? fuelStationEditManualPoint
          : null;
        if (modeSelect.value === 'merge' && !candidate && !point) {
          status.textContent = 'Para mesclar, selecione o posto real encontrado ou marque a posição real no mapa.';
          return;
        }
        const moving = modeSelect.value === 'merge';
        const confirmText = candidate
          ? 'Associar “' + name + '” ao posto real do mapa a ' + Math.round(candidate.distance) +
            ' m e mover o marcador para lá? O cadastro e as avaliações serão preservados.'
          : point
            ? 'Mover o marcador para o ponto real marcado no mapa? O cadastro e as avaliações serão preservados.'
            : masterMapEditUid ? 'Manter a localização atual e salvar os dados editados?' : 'Manter a localização atual e alterar somente o nome para “' + name + '”?';
        if (!window.confirm(confirmText)) return;

        save.disabled = true;
        status.textContent = 'Salvando alterações…';
        try {
          const update = {
            name,
            verification_status: 'verified',
            updated_at: firebase.firestore.FieldValue.serverTimestamp()
          };
          if (candidate) {
            const osm = metadadosPostoOSM(candidate.item);
            update.location = new firebase.firestore.GeoPoint(candidate.lat, candidate.lng);
            Object.assign(update, osm.data);
          } else if (point && moving) {
            update.location = new firebase.firestore.GeoPoint(point.lat, point.lng);
          }
          if (masterMapEditUid) {
            const role = await db.collection('admin_users').doc(masterMapEditUid).get({source:'server'});
            if (!masterPodeEditarMapa() || currentUser.uid !== masterMapEditUid || role.data()?.role !== 'master') throw new Error('Acesso master necessário');
            update.city = cityInput.value.trim();
            update.state_code = stateInput.value.trim().toUpperCase();
            await db.collection('fuel_stations').doc(station.id).update(update);
          } else await db.collection('fuel_stations').doc(station.id).set(update, {merge: true});
          fuelStationEditManualPoint = null;
          status.textContent = moving
            ? 'Posto associado; o marcador foi movido e as avaliações foram preservadas.'
            : masterMapEditUid ? 'Dados atualizados; a localização atual foi mantida.' : 'Nome atualizado; a localização atual foi mantida.';
          await carregarPostosCombustivel();
          await abrirDetalhesPosto(station.id);
        } catch (error) {
          status.textContent = 'Não foi possível salvar. Confira a conexão e as regras do Firestore.';
          console.warn('Falha ao editar posto:', error.code || error.message);
        } finally {
          save.disabled = false;
        }
      });
    }

    const CHAVE_PAINEL_ATIVO = 'gpsActivePanelSession';
    const TEMPO_RETORNO_PAINEL_MS = 5 * 60 * 1000;

    