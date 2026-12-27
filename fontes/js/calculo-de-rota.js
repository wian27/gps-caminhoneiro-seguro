/* CALCULO DE ROTA */
/** Consulta o Nominatim em português e cancela a espera depois de 15 segundos. Operações: agenda uma ação, faz uma consulta de rede. */
async function buscarEndereco(texto, campo = 'local informado') {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let resposta;
      try {
        resposta = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(texto)}`,
          { headers: { 'Accept-Language': 'pt-BR' }, signal: controller.signal }
        );
      } catch (erro) {
        if (erro?.name === 'AbortError') throw erroDeRota('timeout');
        if (!navigator.onLine) throw erroDeRota('offline');
        throw erroDeRota('address-network');
      } finally {
        clearTimeout(timer);
      }
      if (!resposta.ok) throw erroDeRota('address-service');
      let resultados;
      try { resultados = await resposta.json(); }
      catch { throw erroDeRota('address-service'); }
      if (!Array.isArray(resultados) || !resultados.length) throw erroDeRota('place-not-found', campo);
      return [Number(resultados[0].lat), Number(resultados[0].lon)];
    }

    /** calculo de rota — ler coordenadas. */
    function lerCoordenadas(texto) {
      const partes = texto.split(',').map(valor => Number(valor.trim()));

      return partes.length === 2 && partes.every(Number.isFinite)
        ? partes
        : null;
    }

    /** calculo de rota — usar localizacao atual. Operações: pode exibir avisos, grava dados locais. Elementos: #locateButton, #originInput. */
    function usarLocalizacaoAtual() {
      if (!navigator.geolocation) {
        aviso('Abra o GPS em uma página segura e permita a localização.', 'error');
        return;
      }

      const botao = document.getElementById('locateButton');
      mapFollowEnabled = true;
      iniciarAcompanhamentoMapa();
      botao.disabled = true;
      aviso('Buscando sua localização…');
      navigator.geolocation.getCurrentPosition(
        posicao => {
          botao.disabled = false;
          const ponto = mostrarPosicaoGps(posicao);
          mapFollowEnabled = true;
          iniciarAcompanhamentoMapa();
          document.getElementById('originInput').value = 'Meu local';
          selectedRoutePointCoordinates.delete('originInput');
          sincronizarBotaoLimparCampo(document.getElementById('originInput'));
          try { localStorage.setItem('gpsLastOrigin', JSON.stringify(ponto)); } catch {}
          const zoom = 16;
          const painel = document.querySelector('.route-box').getBoundingClientRect();
          const mapa = map.getContainer().getBoundingClientRect();
          const encoberto = painel.right >= mapa.left + mapa.width / 2
            ? Math.max(0, Math.min(painel.bottom - mapa.top, mapa.height - 70))
            : 0;
          const centro = map.project(ponto, zoom).subtract([0, encoberto / 2]);
          map.setView(map.unproject(centro, zoom), zoom, {animate:false});
          aviso('Localização atual definida como origem.');
        },
        erro => {
          botao.disabled = false;
          avisoLocalizacaoComAcao(erro);
        },
        opcoesGps
      );
    }

    /** Lê origem e destino. Se faltar um deles, abre a busca e devolve false antes de consultar o trajeto. Operações: pode exibir avisos, lê dados locais, agenda uma ação, faz uma consulta de rede, atualiza o conteúdo da tela. Elementos: #originInput, #destinationInput, #navigationRoutesButton. */
    async function calcularRota(recalculando = false) {
      revisarPreenchimentoAutomaticoGps();
      const origemTexto = document.getElementById('originInput').value.trim();
      const destinoTexto = document.getElementById('destinationInput').value.trim();

      if (!origemTexto || !destinoTexto) {
        expandirBuscaDeRota();
        if (!origemTexto && destinoTexto) document.getElementById('originInput').focus();
        aviso('Informe origem e destino.', 'warn');
        return false;
      }

      if (!globalThis.GPSSelecaoRotas?.pontoParaEvitar) {
        aviso('Atualização de rotas disponível. Reabra o GPS quando estiver estacionado.', 'warn', 10000);
        return false;
      }
      try {
        if (!recalculando) {
          aviso('Calculando rotas para caminhão…', 'ok');
        }

        const camposParada = obterParadasInformadas();
        const paradasTexto = camposParada.map(campo => campo.value.trim());

        let origemSalva = null;
        if (/^meu local$/i.test(origemTexto)) { try { origemSalva = JSON.parse(localStorage.getItem('gpsLastOrigin') || 'null'); } catch {} }
        const origem = selectedRoutePointCoordinates.get('originInput') || lerCoordenadas(origemTexto) ||
          (Array.isArray(origemSalva) && origemSalva.length === 2 && origemSalva.every(Number.isFinite) ? origemSalva : null) ||
          await buscarEndereco(origemTexto, 'origin');

        const fixedDestination = selectedFixedRouteDestination?.name === destinoTexto ? selectedFixedRouteDestination.coordinates : null;
        const destino = selectedRoutePointCoordinates.get('destinationInput') || fixedDestination || lerCoordenadas(destinoTexto) || await buscarEndereco(destinoTexto, 'destination');

        const paradasCoordenadas = [];

        for (let indice = 0; indice < paradasTexto.length; indice++) {
          const parada = paradasTexto[indice];
          const coordenada = selectedRoutePointCoordinates.get(camposParada[indice].id) ||
            lerCoordenadas(parada) || await buscarEndereco(parada, 'stop');

          paradasCoordenadas.push(coordenada);
        }

        const todosPontos = [
          origem,
          ...paradasCoordenadas,
          destino
        ];

        const truck = parametrosDoCaminhao(obterPerfilCaminhao());
        const resultado = await consultarCaminhao(todosPontos, truck);
        // Se todas as opções têm uma inversão crítica, peça uma única busca adicional
        // evitando a junção identificada na resposta. Nunca crie uma rota em linha reta.
        // Mantenha paradas explícitas; para elas, a prévia permite revisar o acesso.
        if (todosPontos.length===2) {
          const evitar=GPSSelecaoRotas.pontoParaEvitar(resultado.routes);
          if (evitar) {
            try {
              const desvio=await consultarCaminhao(todosPontos,truck,false,evitar);
              const melhores=desvio.routes.filter(r=>{
                const analise=GPSSelecaoRotas.analisarCurvas(r);
                return !analise.criticas.length && !analise.incompleta &&
                  GPSSelecaoRotas.destinoPreservado(r,resultado.routes[0],todosPontos);
              });
              if (melhores.length) resultado.routes=[...melhores,...resultado.routes];
            } catch (erro) {
              console.warn('Não foi encontrado um desvio adicional verificado pelo motor.',erro.routeErrorCode||erro.message);
            }
          }
        }

        if (!recalculando && document.body.classList.contains('navigation-mode')) {
          encerrarViagem(true, true);
        }
        // O cálculo da rota não depende da disponibilidade do catálogo estadual.
        let prazoCatalogo;
        try {
          const catalogo = globalThis.RestricoesCaminhoesSP?.carregar();
          catalogoSPPronto = Boolean(await Promise.race([
            catalogo, new Promise(resolve => { prazoCatalogo = setTimeout(() => resolve(null), 4000); })
          ]));
        } catch (erro) {
          catalogoSPPronto = false;
          console.warn('Falha ao consultar restrições estaduais', erro);
        } finally { clearTimeout(prazoCatalogo); }
        const anteriores = routeAlternatives;
        routeAlternatives = resultado.routes.slice(0, 3);
        avaliarAlternativasRotas();
        if (!paradasCoordenadas.length && avaliacoesRotas.length &&
          avaliacoesRotas.every(a=>a.dadosDisponiveis && a.bloqueios.length)) {
          const desvios=await buscarDesvioRestricoes(routeAlternatives[0],avaliacoesRotas[0],origem,destino,truck);
          if (desvios.length) { routeAlternatives.push(...desvios); avaliarAlternativasRotas(); }
        }
        if (recalculando && document.body.classList.contains('navigation-mode') &&
            impedirRotaIncompativel(avaliacoesRotas[GPSSelecaoRotas.recomendada(avaliacoesRotas)])) {
          routeAlternatives = anteriores;
          avaliarAlternativasRotas();
          return false;
        }
        document.getElementById('navigationRoutesButton').textContent = `🛣️ Rotas (${routeAlternatives.length})`;
        selectedRouteIndex = GPSSelecaoRotas.recomendada(avaliacoesRotas);
        etapasFaladas = new Set();

        if (!recalculando) {
          tripStartedForCurrentRoute = false;
        }

        stopsLayer.clearLayers();

        paradasCoordenadas.forEach((coordenadas, indice) => {
          criarMarcadorParada(
            coordenadas,
            indice + 1,
            paradasTexto[indice]
          );
        });

        exibirAlternativasDeRota();
        selecionarRota(selectedRouteIndex, recalculando);

        document.getElementById('startTripButton').style.display = 'block';

        if (GPSSelecaoRotas.riscoCritico(avaliacoesRotas[selectedRouteIndex])) {
          aviso('Nenhuma alternativa sem manobra crítica foi encontrada. Confira o acesso, o sentido da via e a sinalização antes de executar a manobra.', 'warn', 12000);
        } else if (recalculando) {
          aviso('Rota atualizada com sucesso.', 'ok');
        } else if (paradasTexto.length) {
          aviso(`Rota calculada com ${paradasTexto.length} parada(s).`, 'ok');
        } else {
          aviso(`${routeAlternatives.length} opção(ões) de rota encontrada(s).`, 'ok');
        }
        return true;
      } catch (erro) {
        if (erro.routeErrorCode === 'truck-profile') {
          aviso('Medidas fora dos limites do motor. Revise Meu caminhão. Nenhuma rota nova foi calculada.', 'error', 10000);
          return false;
        }
        if (erro.routeErrorCode === 'truck-limit') {
          aviso('Limite do servidor de caminhões. Aguarde antes de tentar novamente.', 'warn', 10000);
          return false;
        }
        aviso(mensagemErroDeRota(erro), 'error');
        return false;
      }
    }

    /** calculo de rota — buscar desvio restricoes. Operações: agenda uma ação, faz uma consulta de rede. Caminhos: https. */
    async function buscarDesvioRestricoes(rota,avaliacao,origem,destino,truck) {
      const evento=avaliacao.bloqueios[0], duracao=Number(rota.duration)*1000;
      if (!evento || !duracao) return [];
      const fracao=(evento.chegada-avaliacao.avaliadoEm)/duracao;
      const pontos=GPSSelecaoRotas.pontosDeDesvio(rota,fracao);
      const alternativas=[];
      for (const ponto of pontos) {
        try {
          const dados = await consultarCaminhao([origem,ponto,destino], truck, true);
          if (!Number.isFinite(dados.waypoints?.[1]?.distance) || dados.waypoints[1].distance>800) continue;
          const candidata=dados.routes?.[0];
          if (!candidata?.geometry?.coordinates?.length) continue;
          const teste=avaliarRestricoesOpcao(candidata);
          if (teste.dadosDisponiveis && !GPSSelecaoRotas.riscoCritico(teste) && !teste.bloqueios.length && !teste.incertezas.length &&
            !alternativas.some(r=>JSON.stringify(r.geometry)===JSON.stringify(candidata.geometry))) alternativas.push(candidata);
        } catch (erro) {
          if (erro.routeErrorCode !== 'no-route' && erro.routeErrorCode !== 'no-segment') break;
        }
        if (alternativas.length) break;
      }
      return alternativas;
    }

    /** calculo de rota — exibir alternativas de rota. Operações: atualiza o conteúdo da tela. Elementos: #routeAlternatives, #routePreviewOptions, #routePreviewDock. */
    function exibirAlternativasDeRota() {
      const container = document.getElementById('routeAlternatives');

      if (!routeAlternatives.length) {
        container.innerHTML = '';
        document.getElementById('routePreviewOptions').innerHTML = '';
        document.getElementById('routePreviewDock').hidden = true;
        document.body.classList.remove('route-preview-mode', 'route-edit-open', 'mobile-route-expanded');
        document.querySelector('.route-box').hidden = false;
        sincronizarBotaoReabrirPrevia();
        return;
      }

      const recomendada = GPSSelecaoRotas.recomendada(avaliacoesRotas);
      // Compartilha a mesma avaliação e o mesmo texto entre as duas prévias.
      const opcoes = routeAlternatives.map((rota, indice) => {
        const dados = avaliacoesRotas[indice];
        const destacar = indice === recomendada && dados?.dadosDisponiveis &&
          !dados.avisoMotor && !GPSSelecaoRotas.riscoCritico?.(dados) && !dados.curvas?.incompleta && !dados.perfilIncompleto &&
          !dados.bloqueios.length && !dados.incertezas.length;
        const titulo = `Rota ${indice + 1}` + (destacar ? ' · Melhor avaliada' : '');
        const situacaoPiso = [rotaTemTrechoDeTerra(rota) ? 'terra cadastrada' : '',
          descricaoAvaliacaoRota(indice), informarLiberacaoRota(indice)]
          .filter(Boolean).map(valor => ' · ' + textoSeguro(valor)).join('');
        return {rota, titulo, situacaoPiso};
      });
      const rotasHtml = opcoes.map(({rota, titulo, situacaoPiso}, indice) => {
        const selecionada = indice === selectedRouteIndex ? 'selected' : '';
        return `
          <button class="route-option ${selecionada}" onclick="selecionarRota(${indice})">
            <strong>${titulo}</strong>
            <span>${formatarDistancia(rota.distance)} · ${formatarDuracao(rota.duration)}${situacaoPiso}</span>
          </button>`;
      }).join('');
      const cuidado = '<p class="small">Confira os limites cadastrados. Verifique curvas, ruas estreitas e acesso à portaria.</p>';
      container.innerHTML = cuidado + rotasHtml;

      const opcoesPrevia = document.getElementById('routePreviewOptions');
      opcoesPrevia.innerHTML = opcoes.map(({rota, titulo, situacaoPiso}, indice) => {
        const selecionada = indice === selectedRouteIndex ? 'selected' : '';
        return `
          <button class="route-preview-option ${selecionada}" aria-pressed="${indice === selectedRouteIndex}" onclick="selecionarRota(${indice})">
            <strong>${titulo}</strong>
            <span>${formatarDistancia(rota.distance)} · ${formatarDuracao(rota.duration)}${situacaoPiso}</span>
          </button>`;
      }).join('');
      const rotaEscolhida = routeAlternatives[selectedRouteIndex];
      const motor = document.getElementById('routeEngineNotice');
      const avisoMotor = avaliacoesRotas[selectedRouteIndex]?.avisoMotor || '';
      const origemRota = rotaEscolhida?.perfilValhalla ? 'Valhalla · Caminhão' : 'Rota salva';
      if (motor) motor.textContent = [origemRota, avisoMotor, 'Confira sinalização, curvas e portaria.'].filter(Boolean).join(' · ');
      document.getElementById('routePreviewSummary').textContent = rotaEscolhida
        ? `Exibindo ${selectedRouteIndex === 0 ? "rota principal" : `alternativa ${selectedRouteIndex}`} · ${formatarDistancia(rotaEscolhida.distance)} · ${descricaoAvaliacaoRota(selectedRouteIndex)}. ${informarLiberacaoRota(selectedRouteIndex)}`
        : 'Toque em uma opção para ver no mapa';
      document.getElementById('routePreviewDock').hidden = false;
      sincronizarBotaoReabrirPrevia();
    }

    /** calculo de rota — abrir opcoes de rota na navegacao. Operações: pode exibir avisos, atualiza o conteúdo da tela. Elementos: #routePreviewDock, #routePreviewSummary. */
    function abrirOpcoesDeRotaNaNavegacao() {
      if (routeAlternatives.length < 2) {
        aviso('O serviço de rotas encontrou apenas uma opção para este trecho.', 'warn');
        return;
      }
      document.getElementById('routePreviewDock').hidden = false;
      document.body.classList.add('route-options-open');
      document.getElementById('routePreviewSummary').textContent = 'Toque em uma rota para trocar o percurso';
      sincronizarDetalhesPrevia();
      sincronizarBotaoReabrirPrevia();
    }

    /** calculo de rota — fechar opcoes de rota na navegacao. Elementos: #routePreviewDock. */
    function fecharOpcoesDeRotaNaNavegacao() {
      document.body.classList.remove('route-options-open');
      document.getElementById('routePreviewDock').hidden = true;
      sincronizarBotaoReabrirPrevia();
    }

    /** calculo de rota — recolher painel de rotas no mapa. Elementos: #routePreviewDock. */
    function recolherPainelDeRotasNoMapa() {
      const body = document.body;
      const routeBox = document.querySelector('.route-box');
      const dock = document.getElementById('routePreviewDock');
      const painelAberto = body.classList.contains('route-preview-mode') ||
        body.classList.contains('route-options-open') ||
        body.classList.contains('route-edit-open') ||
        body.classList.contains('mobile-route-expanded') ||
        routeBox?.classList.contains('mobile-expanded');
      if (!painelAberto) return false;

      if (body.classList.contains('route-options-open')) {
        fecharOpcoesDeRotaNaNavegacao();
      } else {
        body.classList.remove('route-preview-mode', 'route-edit-open');
        if (dock) dock.hidden = true;
      }
      body.classList.remove('mobile-route-expanded');
      routeBox?.classList.remove('mobile-expanded');
      if (routeBox && !body.classList.contains('navigation-mode')) routeBox.hidden = routeAlternatives.length > 0;
      sincronizarBotaoReabrirPrevia();
      map?.invalidateSize({pan:false});
      return true;
    }

    /** calculo de rota — sair das rotas. Operações: atualiza o conteúdo da tela, pode exibir avisos. Elementos: #routePreviewDock, #destinationSuggestions, #originInput. */
    function sairDasRotas() {
      if (document.body.classList.contains('navigation-mode')) encerrarViagem(true);

      document.body.classList.remove('route-options-open', 'route-preview-mode', 'route-edit-open', 'mobile-route-expanded');
      document.getElementById('routePreviewDock').hidden = true;
      const routeBox = document.querySelector('.route-box');
      routeBox.classList.remove('mobile-expanded');
      routeBox.hidden = false;
      document.getElementById('destinationSuggestions').classList.remove('open');
      clearTimeout(suggestionTimer);
      suggestionController?.abort();
      cancelarSugestoesDeParadas();
      document.getElementById('originInput').value = '';
      selectedRoutePointCoordinates.clear();
      sincronizarBotaoLimparCampo(document.getElementById('originInput'));
      document.getElementById('destinationInput').value = '';
      limparDestinoPesquisa();
      sincronizarBotaoLimparDestino();
      document.getElementById('routeDetails').textContent = '';
      document.getElementById('routeAlternatives').replaceChildren();
      document.getElementById('routePreviewOptions').replaceChildren();
      document.getElementById('startTripButton').style.display = 'none';

      limparCurvasDaRota();
      if (routeLayer && map?.hasLayer(routeLayer)) map.removeLayer(routeLayer);
      if (alternativePreviewLayer && map?.hasLayer(alternativePreviewLayer)) map.removeLayer(alternativePreviewLayer);
      routeLayer = null;
      alternativePreviewLayer = null;
      if (routeDetailsLayer) routeDetailsLayer.clearLayers();
      if (stopsLayer) stopsLayer.clearLayers();
      currentRoute = null;
      renderizarAreasDeEscape();
      if (typeof map?.setPitch === 'function') map.setPitch(0, {animate:true, duration:0.45});
      if (typeof map?.setBearing === 'function') map.setBearing(0, {animate:true, duration:0.45});
      routeAlternatives = [];
      selectedRouteIndex = 0;
      sincronizarBotaoReabrirPrevia();
      selectedFixedRouteDestination = null;
      tripStartedForCurrentRoute = false;
      map?.invalidateSize({pan:false});
      aviso('Rotas encerradas. Você voltou ao mapa.', 'ok');
    }

    /** calculo de rota — rota tem trecho de terra. */
    function rotaTemTrechoDeTerra(route) {
      const samples = route?.geometry?.coordinates || [];
      const stride = Math.max(1, Math.floor(samples.length / 240));
      const points = samples.filter((_, index) => index % stride === 0);
      /** calculo de rota — as lat lng. */
      const asLatLng = value => [Number(value.latitude ?? value.lat), Number(value.longitude ?? value.lng)];
      /** Calcula a distância entre posições. */
      const distance = (a,b) => { const rad=Math.PI/180; const x=(a[1]-b[1])*111320*Math.cos((a[0]+b[0])*rad/2); const y=(a[0]-b[0])*111320; return Math.hypot(x,y); };
      return roadSegmentRows.some(row => {
        if (row.surface !== 'unpaved') return false;
        const line=row.geometry || [row.start_location,row.end_location];
        return (line || []).some(value => { const p=asLatLng(value); return p.every(Number.isFinite) && points.some(([lng,lat])=>distance([lat,lng],p)<350); });
      });
    }

    /** calculo de rota — selecionar rota. Operações: atualiza o conteúdo da tela, ajusta a área visível do mapa, lê dados locais. Elementos: #navigationInfo, #saveOfflineRouteButton, #loadOfflineRouteButton. */
    function selecionarRota(indice, preservarViagem = false) {
      if (!routeAlternatives[indice]) return;
      const emNavegacao = document.body.classList.contains('navigation-mode');
      if (emNavegacao && impedirRotaIncompativel(avaliarRestricoesOpcao(routeAlternatives[indice]))) return;
      preservarViagem = preservarViagem || emNavegacao;

      const rotaAlterada = selectedRouteIndex !== indice;
      selectedRouteIndex = indice;
      currentRoute = routeAlternatives[indice];
      limparDestinoPesquisa();
      if (emNavegacao && rotaAlterada) navigationStartedAt = Date.now();
      if (emNavegacao) salvarSessaoNavegacaoAtiva();
      atualizarETAdeChegada();
      if (ultimaPosicaoGps) mostrarPosicaoGps(ultimaPosicaoGps);
      etapasFaladas = new Set();

      if (!preservarViagem) {
        tripStartedForCurrentRoute = false;
      }

      if (routeLayer) {
        map.removeLayer(routeLayer);
        routeLayer = null;
      }
      if (alternativePreviewLayer) {
        map.removeLayer(alternativePreviewLayer);
        alternativePreviewLayer = null;
      }

      const mostrarTodas = !document.body.classList.contains('navigation-mode');
      const limitesRotas = L.latLngBounds();
      alternativePreviewLayer = L.layerGroup();

      if (mostrarTodas) {
        const coresAlternativas = ['#e88422', '#8a63c7', '#008b83'];
        routeAlternatives.forEach((rota, rotaIndice) => {
          if (rotaIndice === indice) return;
          const alternativa = L.geoJSON(rota.geometry, {
            interactive: false,
            style: {
              color: GPSSelecaoRotas.riscoCritico?.(avaliacoesRotas[rotaIndice]) ? '#bc6400' : coresAlternativas[rotaIndice % coresAlternativas.length],
              weight: 5,
              opacity: 0.88,
              dashArray: '9 8'
            }
          });
          alternativePreviewLayer.addLayer(alternativa);
          limitesRotas.extend(alternativa.getBounds());
        });
        alternativePreviewLayer.addTo(map);
      }

      routeLayer = L.geoJSON(currentRoute.geometry, {
        style: feature => feature.properties?.segment === 'passed'
          ? {color:'#1a73e8', weight:6, opacity:0.22}
          : {color:'#1a73e8', weight:7, opacity:0.92}
      }).addTo(map);
      limitesRotas.extend(routeLayer.getBounds());
      renderizarAreasDeEscape();
      marcarCurvasDaRota(currentRoute);

      if (emNavegacao) {
        const posicaoAtual = navigationMarker?.getLatLng() || (ultimaPosicaoGps ? L.latLng(ultimaPosicaoGps.coords.latitude, ultimaPosicaoGps.coords.longitude) : limitesRotas.getCenter());
        centralizarPosicao(posicaoAtual, 17);
        document.getElementById('navigationInfo').textContent = `Rota selecionada: ${formatarDistancia(currentRoute.distance)} · ${formatarDuracao(currentRoute.duration)}`;
        fecharOpcoesDeRotaNaNavegacao();
      } else {
        const celular = window.matchMedia('(max-width: 600px)').matches;
        map.fitBounds(limitesRotas, {
          paddingTopLeft: [35, 35],
          paddingBottomRight: [35, Math.min(260, window.innerHeight * (celular ? 0.34 : 0.28))]
        });
      }

      atualizarOrientacaoMapa(emNavegacao ? ultimaPosicaoGps?.coords || null : null);
      document.getElementById('saveOfflineRouteButton').hidden = false;
      const pack = JSON.parse(localStorage.getItem('gpsOfflineRoute') || 'null');
      document.getElementById('loadOfflineRouteButton').hidden = !pack;
      document.getElementById('offlineRouteNote').textContent = pack
        ? 'Rota escolhida pronta para salvar neste aparelho. O fundo de ruas exige um provedor de mapas offline.'
        : 'Salve a rota enquanto estiver conectado. O traçado e as instruções ficam disponíveis sem internet.';
      exibirAlternativasDeRota();
      if (!preservarViagem) abrirPreviaDeRotas();
      if (navigator.onLine) void loadRouteDetails(currentRoute);
      else {
        document.getElementById('routeDetails').textContent = 'Rota offline: o traçado salvo está disponível. Alertas e bases podem estar desatualizados.';
        resumoBases = 'Sem conexão para atualizar bases policiais.';
        consultaBasesPoliciaisConcluida = true;
        consultaBasesPoliciaisIncompleta = true;
        exibirBasesNaNavegacao();
      }
    }

    