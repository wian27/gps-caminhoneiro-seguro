/* VIADUTOS E PARADAS */
/** viadutos e paradas — texto seguro. */
function textoSeguro(valor) {
      return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
    }

    /** viadutos e paradas — icone viaduto. */
    function iconeViaduto(classe) {
      return L.divIcon({
        className: '',
        html: `<div class="marker-viaduto ${classe}" aria-label="Viaduto">${roadPointIconHtml("alt_route")}</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
        popupAnchor: [0, -16]
      });
    }

    /** viadutos e paradas — carregar viadutos oficiais. */
    async function carregarViadutosOficiais(reutilizar = false) {
      if (!db) return;
      let data;
      try {
        const snapshot = await lerCatalogoRodoviario("road_clearances",db.collection("road_clearances")
          .where("verification_status", "in", ["official", "verified"]),reutilizar);
        data = snapshot.docs.map(doc => {
          const row = doc.data();
          return {...row, id:doc.id, _gpsEditCollection:'road_clearances', latitude: row.location?.latitude, longitude: row.location?.longitude};
        }).filter(row => Number.isFinite(row.latitude) && Number.isFinite(row.longitude));
        clearanceRows = data;
      } catch (error) {
        console.warn(error);
        return;
      }
      renderizarViadutosOficiais();
      atualizarSugestoesAbertas();
    }

    /** viadutos e paradas — renderizar viadutos oficiais. */
    function renderizarViadutosOficiais() {
      if (!clearanceLayer) return;
      clearanceLayer.clearLayers();
      if (!map || map.getZoom() < MIN_ZOOM_PONTOS_MAPA) return;
      const bounds = map.getBounds().pad(.25);
      const data = clearanceRows.filter(row => pontoNaJanelaMapa([row.latitude,row.longitude],bounds));

      const truck = obterPerfilCaminhao();

      const alturaNecessaria =
        Number(truck.height_m || 0) +
        Number(truck.margin_m || 0.15);

      data.forEach(viaduto => {
        const alturaLivre = Number(viaduto.clearance_height_m || 0);

        const larguraLivre = Number(viaduto.clearance_width_m || 0);
        const larguraCaminhao = Number(truck.width_m || 0);
        let classe = 'unknown';
        const verificacoes = [];
        let bloqueado = false;
        if (alturaNecessaria > 0 && alturaLivre > 0) {
          const alturaOk = alturaLivre >= alturaNecessaria;
          const alturaAbaixoDoCaminhao = alturaLivre < Number(truck.height_m || 0);
          verificacoes.push(alturaAbaixoDoCaminhao
            ? 'ATENÇÃO: viaduto mais baixo que a altura configurada do caminhão.'
            : alturaOk
              ? 'Altura compatível com a margem de segurança.'
              : 'ATENÇÃO: altura insuficiente para a margem de segurança deste caminhão.');
          bloqueado ||= !alturaOk || alturaAbaixoDoCaminhao;
        } else verificacoes.push('Altura do caminhão ou do viaduto não informada.');
        if (larguraCaminhao > 0 && larguraLivre > 0) {
          const larguraOk = larguraLivre >= larguraCaminhao;
          verificacoes.push(larguraOk ? 'Largura compatível.' : 'ATENÇÃO: largura insuficiente para este caminhão.');
          bloqueado ||= !larguraOk;
        } else if (larguraCaminhao > 0) verificacoes.push('Largura livre do viaduto não informada.');
        if (bloqueado) classe = 'blocked';
        else if (alturaNecessaria > 0 && alturaLivre > 0 && (!larguraCaminhao || larguraLivre > 0)) classe = 'safe';
        const situacao = verificacoes.join(' ');

        const linkFonte = officialSource({source: viaduto.source_url, verification_status: viaduto.verification_status})
          ? `<p><a href="${textoSeguro(viaduto.source_url)}" target="_blank" rel="noopener">Abrir fonte oficial</a></p>`
          : '';

        const popup = `
          <strong>${textoSeguro(viaduto.name || 'Viaduto')}</strong>
          <p><b>Rodovia:</b> ${textoSeguro(viaduto.road_name || 'Não informada')}</p>
          <p><b>KM:</b> ${textoSeguro(viaduto.km || 'Não informado')}</p>
          <p><b>Altura:</b> ${alturaLivre ? alturaLivre.toFixed(2) + ' m' : 'Não informada'}</p>
          <p><b>Largura:</b> ${larguraLivre ? larguraLivre.toFixed(2) + ' m' : 'Não informada'}</p>
          <p><b>Situação:</b> ${situacao}</p>
          <p><b>Fonte:</b> ${textoSeguro(viaduto.source_name || (viaduto.source_url ? 'Fonte externa' : 'WS Controle Financeiro'))}</p>
          ${linkFonte}
        `;

        registrarPontoEditavel(L.marker(
          [Number(viaduto.latitude), Number(viaduto.longitude)],
          { icon: iconeViaduto(classe) }
        )
          .bindPopup(popup), viaduto)
          .addTo(clearanceLayer);
      });
    }

    /** viadutos e paradas — adicionar parada. Operações: atualiza o conteúdo da tela, insere elementos na página, registra eventos. Elementos: #stopsContainer. */
    function adicionarParada(valor = '') {
      quantidadeParadas++;

      const container = document.getElementById('stopsContainer');
      const linha = document.createElement('div');
      const id = quantidadeParadas;

      linha.className = 'stop-row';
      linha.id = `stopRow${id}`;

      linha.innerHTML = `
        <div class="stop-search route-field-with-clear">
          <input type="search" id="stopInput${id}" name="gps_stop_location_${id}" form="gpsLocationSearchForm" data-gps-location-search="true" data-lpignore="true" data-1p-ignore="true" data-bwignore="true" value="${textoSeguro(valor)}" placeholder="Parada ${id}: cidade, endereço ou ponto" autocomplete="off" autocapitalize="words" autocorrect="off" spellcheck="false" inputmode="search" aria-label="Parada ${id}" aria-autocomplete="list" aria-controls="stopSuggestions${id}" />
          <button type="button" class="route-field-clear" aria-label="Limpar parada ${id}" title="Limpar parada" onclick="limparCampoRota('stopInput${id}')" hidden>×</button>
          <div class="suggestion-list" id="stopSuggestions${id}" role="listbox" aria-label="Sugestões para parada ${id}"></div>
        </div>
        <button type="button" class="remove-stop-button" title="Remover parada" aria-label="Remover parada ${id}" onclick="removerParada(${id})">
          <span class="material-symbol" aria-hidden="true">delete</span>
        </button>
      `;

      container.appendChild(linha);
      const campo = document.getElementById(`stopInput${id}`);
      sincronizarBotaoLimparCampo(campo);
      campo.addEventListener('input', () => {
        selectedRoutePointCoordinates.delete(campo.id);
        sincronizarBotaoLimparCampo(campo);
        agendarSugestoesParada(id);
      });
      campo.addEventListener('focus', () => agendarSugestoesParada(id, 250));
    }

    /** viadutos e paradas — remover parada. Operações: pode exibir avisos. */
    async function removerParada(id) {
      const linha = document.getElementById(`stopRow${id}`);

      if (!linha) return;

      clearTimeout(stopSuggestionTimers.get(`stopInput${id}`));
      stopSuggestionControllers.get(`stopInput${id}`)?.abort();
      stopSuggestionTimers.delete(`stopInput${id}`);
      stopSuggestionControllers.delete(`stopInput${id}`);
      selectedRoutePointCoordinates.delete(`stopInput${id}`);
      linha.remove();

      if (currentRoute) {
        aviso('Atualizando a rota sem a parada removida...', 'ok');
        await calcularRota(true);
      }
    }

    /** viadutos e paradas — obter paradas informadas. */
    function obterParadasInformadas() {
      return Array.from(document.querySelectorAll('#stopsContainer input[id^="stopInput"]'))
        .filter(campo => campo.value.trim().length > 0);
    }

    /** viadutos e paradas — criar marcador parada. */
    function criarMarcadorParada(coordenadas, numero, nome) {
      return L.marker(coordenadas, {
        icon: L.divIcon({
          className: '',
          html: `
            <div style="
              width:32px;
              height:32px;
              display:grid;
              place-items:center;
              border-radius:50%;
              background:#146c43;
              border:3px solid:#ffffff;
              color:#ffffff;
              font-weight:800;
              box-shadow:0 2px 8px rgba(0,0,0,.35);
            ">${numero}</div>
          `,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
          popupAnchor: [0, -14]
        })
      })
        .bindPopup(`<strong>Parada ${numero}</strong><br>${textoSeguro(nome)}`)
        .addTo(stopsLayer);
    }

    /** viadutos e paradas — formatar distancia. */
    function formatarDistancia(metros) {
      return `${(metros / 1000).toFixed(1)} km`;
    }

    /** viadutos e paradas — formatar duracao. */
    function formatarDuracao(segundos) {
      const minutos = Math.round(segundos / 60);

      if (minutos < 60) return `${minutos} min`;

      const horas = Math.floor(minutos / 60);
      const minutosRestantes = minutos % 60;

      return minutosRestantes
        ? `${horas} h ${minutosRestantes} min`
        : `${horas} h`;
    }

    /** viadutos e paradas — erro de rota. */
    function erroDeRota(codigo, campo = '') {
      const erro = new Error(codigo);
      erro.routeErrorCode = codigo;
      erro.routeField = campo;
      return erro;
    }

    /** viadutos e paradas — mensagem erro de rota. */
    function mensagemErroDeRota(erro) {
      const idioma = idiomaDoTelefone();
      const campos = {
        pt: {origin:'a origem', destination:'o destino', stop:'a parada'},
        en: {origin:'the origin', destination:'the destination', stop:'the stop'},
        es: {origin:'el origen', destination:'el destino', stop:'la parada'}
      };
      const campo = campos[idioma]?.[erro?.routeField] || (idioma === 'en' ? 'the location' : idioma === 'es' ? 'el lugar' : 'o local');
      const mensagens = {
        pt: {
          offline: 'O celular está sem conexão com a internet. Confira os dados móveis ou o Wi-Fi e tente novamente.',
          timeout: 'A consulta demorou para responder. Tente calcular a rota novamente em alguns instantes.',
          'address-network': 'Não consegui consultar o serviço de busca de endereços. Se a internet está funcionando, tente novamente em instantes.',
          'route-network': 'Não consegui acessar o serviço de rotas. A internet pode estar funcionando; o serviço pode estar instável. Tente novamente em instantes.',
          'address-service': 'O serviço de busca de endereços está temporariamente indisponível. Tente novamente em instantes.',
          'route-service': 'O serviço de rotas está temporariamente indisponível. Tente novamente em instantes.',
          'place-not-found': `Não encontrei ${campo}. Confira o nome e, se possível, informe também a cidade e o estado.`,
          'no-route': 'Não foi encontrada uma rota entre os locais informados. Confira a origem, o destino e as paradas.',
          'no-segment': 'Não encontrei uma via próxima de um dos locais informados. Ajuste o endereço ou marque o ponto no mapa.'
        },
        en: {
          offline: 'This phone has no internet connection. Check mobile data or Wi-Fi and try again.',
          timeout: 'The request took too long to respond. Try calculating the route again in a moment.',
          'address-network': 'I could not reach the address search service. If your internet is working, try again shortly.',
          'route-network': 'I could not reach the routing service. Your internet may be working; the service may be temporarily unavailable. Try again shortly.',
          'address-service': 'The address search service is temporarily unavailable. Try again shortly.',
          'route-service': 'The routing service is temporarily unavailable. Try again shortly.',
          'place-not-found': `I could not find ${campo}. Check the name and include the city and state if possible.`,
          'no-route': 'No route was found between the locations. Check the origin, destination, and stops.',
          'no-segment': 'No nearby road was found for one of the locations. Adjust the address or mark the point on the map.'
        },
        es: {
          offline: 'Este teléfono no tiene conexión a internet. Compruebe los datos móviles o el Wi-Fi e inténtelo de nuevo.',
          timeout: 'La consulta tardó demasiado en responder. Intente calcular la ruta de nuevo en unos instantes.',
          'address-network': 'No pude acceder al servicio de búsqueda de direcciones. Si internet funciona, inténtelo de nuevo en breve.',
          'route-network': 'No pude acceder al servicio de rutas. Es posible que internet funcione y el servicio esté inestable. Inténtelo de nuevo en breve.',
          'address-service': 'El servicio de búsqueda de direcciones no está disponible temporalmente. Inténtelo de nuevo en breve.',
          'route-service': 'El servicio de rutas no está disponible temporalmente. Inténtelo de nuevo en breve.',
          'place-not-found': `No encontré ${campo}. Compruebe el nombre e indique también la ciudad y el estado si es posible.`,
          'no-route': 'No se encontró una ruta entre los lugares indicados. Compruebe el origen, el destino y las paradas.',
          'no-segment': 'No encontré una vía cercana a uno de los lugares indicados. Ajuste la dirección o marque el punto en el mapa.'
        }
      };
      const catalogo = mensagens[idioma] || mensagens.en;
      return catalogo[erro?.routeErrorCode] || (idioma === 'pt'
        ? 'Não foi possível calcular a rota. Confira os endereços e tente novamente.'
        : idioma === 'es'
          ? 'No fue posible calcular la ruta. Revise las direcciones e inténtelo de nuevo.'
          : 'Could not calculate the route. Check the locations and try again.');
    }

    