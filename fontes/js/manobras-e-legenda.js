/* MANOBRAS E LEGENDA */
/** manobras e legenda — criar texto da manobra. */
function criarTextoDaManobra(etapa) {
      const manobra = etapa.maneuver || {};
      const tipo = manobra.type || '';
      const direcao = manobra.modifier || '';
      const via = etapa.name || '';
      if (globalThis.GPSSelecaoRotas?.manobraCritica?.(manobra)) return 'Atenção: confira o sentido da via e o espaço para o caminhão antes da conversão';

      let instrucao = 'siga em frente';

      if (tipo === 'turn' || tipo === 'end of road') {
        if (direcao === 'left') instrucao = 'vire à esquerda';
        else if (direcao === 'right') instrucao = 'vire à direita';
        else if (direcao === 'slight left') instrucao = 'mantenha-se levemente à esquerda';
        else if (direcao === 'slight right') instrucao = 'mantenha-se levemente à direita';
        else if (direcao === 'straight') instrucao = 'siga em frente';
        else instrucao = 'faça a próxima conversão';
      } else if (tipo === 'continue' || tipo === 'new name' || tipo === 'notification') {
        instrucao = direcao === 'left'
          ? 'mantenha-se à esquerda'
          : direcao === 'right'
            ? 'mantenha-se à direita'
            : 'siga em frente';
      } else if (tipo === 'roundabout' || tipo === 'rotary') {
        instrucao = 'entre na rotatória';
      } else if (tipo === 'merge') {
        instrucao = 'acesse a via à frente';
      } else if (tipo === 'fork') {
        instrucao = direcao === 'left'
          ? 'mantenha-se à esquerda na bifurcação'
          : direcao === 'right'
            ? 'mantenha-se à direita na bifurcação'
            : 'siga pela bifurcação indicada';
      } else if (tipo === 'arrive') {
        instrucao = 'você chegou ao destino';
      } else if (tipo === 'depart') {
        instrucao = 'siga pela via indicada';
      }

      return via ? `${instrucao} em direção a ${via}` : instrucao;
    }

    /** manobras e legenda — atualizar etade chegada. Operações: atualiza o conteúdo da tela. Elementos: #navigationEta. */
    function atualizarETAdeChegada() {
      const eta = document.getElementById('navigationEta');
      const duracaoRota = Number(currentRoute?.duration);
      if (!eta || !navigationStartedAt || !Number.isFinite(duracaoRota) || duracaoRota < 0) {
        if (eta) eta.textContent = '';
        return;
      }
      const tempoRestante = Math.max(0, duracaoRota - (Date.now() - navigationStartedAt) / 1000);
      const chegada = new Date(Date.now() + tempoRestante * 1000);
      const horaChegada = chegada.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
      eta.textContent = 'Chegada ' + horaChegada + ' · ' + formatarDuracao(tempoRestante)
        + (Number.isFinite(Number(currentRoute.distance)) ? ' · ' + formatarDistancia(Number(currentRoute.distance)) : '');
    }

    let rotaDosAvisosDeManobra = null;
    let avisosDeManobra = new Map();
    let curvasCriticasDaNavegacao = [];
    let avisosCurvasCriticas = new Set();
    const distanciasAvisoManobra = [5000, 2000, 1000, 500, 200, 0];

    /** manobras e legenda — texto curto da manobra. */
    function textoCurtoDaManobra(etapa) {
      const manobra = etapa?.maneuver || {};
      const tipo = String(manobra.type || '');
      const direcao = String(manobra.modifier || '');
      if (globalThis.GPSSelecaoRotas?.manobraCritica?.(manobra)) return 'atenção, confira o sentido da via e o espaço para o caminhão';
      if (tipo === 'roundabout' || tipo === 'rotary') return 'entre na rotatória';
      if (tipo === 'exit roundabout' || tipo === 'exit rotary') return 'saia da rotatória';
      if (direcao === 'uturn') return 'atenção ao retorno, confira o espaço';
      if (direcao === 'sharp left') return 'atenção à conversão fechada à esquerda';
      if (direcao === 'sharp right') return 'atenção à conversão fechada à direita';
      if ((tipo === 'turn' || tipo === 'end of road') && direcao === 'left') return 'vire à esquerda';
      if ((tipo === 'turn' || tipo === 'end of road') && direcao === 'right') return 'vire à direita';
      if (['continue', 'new name', 'notification', 'fork'].includes(tipo) && direcao === 'left') return 'siga à esquerda';
      if (['continue', 'new name', 'notification', 'fork'].includes(tipo) && direcao === 'right') return 'siga à direita';
      return '';
    }

    /** manobras e legenda — distancia na rota ate manobra. */
    function distanciaNaRotaAteManobra(latitudeAtual, longitudeAtual, longitudeManobra, latitudeManobra) {
      const geometria = currentRoute?.geometry;
      const linha = geometria?.type === 'LineString'
        ? geometria.coordinates
        : geometria?.type === 'MultiLineString'
          ? geometria.coordinates.flat()
          : [];
      if (linha.length < 2) return null;

      /** manobras e legenda — projetar na linha. */
      const projetarNaLinha = (longitude, latitude, medidaMinima = 0) => {
        const escalaLongitude = Math.cos(latitude * Math.PI / 180) * 111320;
        let medidaAcumulada = 0;
        let melhor = null;
        for (let i = 1; i < linha.length; i++) {
          const [lonA, latA] = linha[i - 1];
          const [lonB, latB] = linha[i];
          const ax = (lonA - longitude) * escalaLongitude;
          const ay = (latA - latitude) * 111320;
          const bx = (lonB - longitude) * escalaLongitude;
          const by = (latB - latitude) * 111320;
          const dx = bx - ax;
          const dy = by - ay;
          const comprimento = distanciaEntrePontos(latA, lonA, latB, lonB);
          const fracao = dx * dx + dy * dy
            ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)))
            : 0;
          const medida = medidaAcumulada + comprimento * fracao;
          const distancia = Math.hypot(ax + fracao * dx, ay + fracao * dy);
          if (medida >= medidaMinima && (!melhor || distancia < melhor.distancia)) {
            melhor = {medida, distancia};
          }
          medidaAcumulada += comprimento;
        }
        return melhor;
      };

      const posicaoAtual = projetarNaLinha(longitudeAtual, latitudeAtual);
      if (!posicaoAtual) return null;
      const manobra = projetarNaLinha(longitudeManobra, latitudeManobra, Math.max(0, posicaoAtual.medida - 20));
      if (!manobra) return null;
      return Math.max(0, manobra.medida - posicaoAtual.medida);
    }

    /** manobras e legenda — atualizar indicacao de manobra. Operações: atualiza o conteúdo da tela. Elementos: #navigationTurn. */
    function atualizarIndicacaoDeManobra(latitudeAtual, longitudeAtual) {
      const faixa = document.getElementById('navigationTurn');
      const etapas = currentRoute?.legs?.flatMap(leg => leg.steps || []) || [];
      if (rotaDosAvisosDeManobra !== currentRoute) {
        rotaDosAvisosDeManobra = currentRoute;
        avisosDeManobra = new Map();
        curvasCriticasDaNavegacao = globalThis.GPSSelecaoRotas?.analisarCurvas(currentRoute)?.criticas || [];
        avisosCurvasCriticas = new Set();
      }
      // A geometria pode revelar inversões não anunciadas nas instruções do motor.
      // Um alerta separado é emitido uma vez, próximo da localização, sem prescrever a manobra.
      for (const [indice,curva] of curvasCriticasDaNavegacao.entries()) {
        if(!curva.local || avisosCurvasCriticas.has(indice)) continue;
        if(distanciaEntrePontos(latitudeAtual,longitudeAtual,curva.local[1],curva.local[0])<=300) {
          avisosCurvasCriticas.add(indice);
          const alerta='Atenção: manobra crítica nas proximidades. Confira a sinalização e o espaço para o caminhão.';
          aviso(alerta,'warn',8000);
          if(vozAtiva) falar(alerta,true);
          break;
        }
      }
      if (!faixa || !etapas.length) {
        if (faixa) faixa.textContent = 'Aguardando próxima conversão…';
        return;
      }

      for (let indice = 0; indice < etapas.length; indice++) {
        const etapa = etapas[indice];
        const local = etapa.maneuver?.location;
        const critica=local && curvasCriticasDaNavegacao.some(c=>c.local &&
          distanciaEntrePontos(local[1],local[0],c.local[1],c.local[0])<=25);
        const instrucaoCurta = critica ? 'atenção, confira o sentido da via e o espaço para o caminhão' : textoCurtoDaManobra(etapa);
        if (!local || !instrucaoCurta) continue;
        const distancia = distanciaNaRotaAteManobra(latitudeAtual, longitudeAtual, local[0], local[1])
          ?? distanciaEntrePontos(latitudeAtual, longitudeAtual, local[1], local[0]);
        const distanciaInteira = Math.max(0, Math.round(distancia));
        const kmTexto = distancia >= 1000
          ? (distancia / 1000).toLocaleString('pt-BR', {minimumFractionDigits:1, maximumFractionDigits:1}) + ' km'
          : distanciaInteira + ' m';
        faixa.textContent = distancia <= 20
          ? 'Agora: ' + instrucaoCurta
          : instrucaoCurta.charAt(0).toUpperCase() + instrucaoCurta.slice(1) + ' em ' + kmTexto;

        const angulo = globalThis.GPSSelecaoRotas?.anguloConversao?.(etapa.maneuver);
        if (angulo >= 90) faixa.textContent += ' · ' + Math.round(angulo) + '°';
        const avisosEtapa = avisosDeManobra.get(indice) || new Set();
        avisosDeManobra.set(indice, avisosEtapa);
        const proximoAviso = distanciasAvisoManobra.find(valor => distancia <= valor && !avisosEtapa.has(valor));
        if (proximoAviso !== undefined) {
          distanciasAvisoManobra.forEach(valor => { if (valor > proximoAviso) avisosEtapa.add(valor); });
          avisosEtapa.add(proximoAviso);
          if (vozAtiva) {
            const frase = proximoAviso === 0
              ? 'Agora, ' + instrucaoCurta + '.'
              : (proximoAviso >= 1000
                ? 'Em ' + (proximoAviso / 1000).toLocaleString('pt-BR') + ' quilômetros, ' + instrucaoCurta + '.'
                : 'Em ' + proximoAviso + ' metros, ' + instrucaoCurta + '.');
            falar(frase, proximoAviso === 0);
          }
        }
        return;
      }
      faixa.textContent = 'Siga pela rota. Nenhuma conversão próxima.';
    }

    /** manobras e legenda — verificar instrucoes voz. */
    function verificarInstrucoesVoz(latitudeAtual, longitudeAtual) {
      if (!currentRoute || !currentRoute.legs) return;
      atualizarIndicacaoDeManobra(latitudeAtual, longitudeAtual);

      if (!vozAtiva) return;
      const etapas = currentRoute.legs.flatMap(leg => leg.steps || []);
      for (let indice = 0; indice < etapas.length; indice++) {
        const etapa = etapas[indice];
        const localManobra = etapa.maneuver?.location;
        if (!localManobra || etapasFaladas.has(indice)) continue;
        const distancia = distanciaEntrePontos(latitudeAtual, longitudeAtual, localManobra[1], localManobra[0]);
        if (distancia <= 350) {
          etapasFaladas.add(indice);
          break;
        }
      }
    }

  let routeDetailsLayer;
  let communityLayer;
  let pendingReportsLayer;
  const reportLabels = {
    balanca_fixa:"Balança fixa em operação", balanca_movel:"Balança móvel em operação", balanca_encerrada:"Pesagem encerrada",
    radar:"Radar de velocidade", policia:"Polícia ou fiscalização", acidente:"Acidente", interdicao:"Faixa bloqueada ou pista interditada",
    buraco:"Buraco ou pavimento danificado", objeto:"Objeto ou carga caída na pista", obra:"Obra ou manutenção",
    congestionamento:"Congestionamento ou lentidão", veiculo_parado:"Veículo parado ou pane", alagamento:"Alagamento",
    deslizamento:"Deslizamento ou queda de barreira", pista_escorregadia:"Pista escorregadia ou óleo",
    neblina:"Neblina ou baixa visibilidade", animal:"Animal na pista", vento_forte:"Vento forte", outro:"Outro risco na rodovia"
  };
  // Shared pictograms for all road-point rendering paths (no webfont needed).
  /** manobras e legenda — road point emoji. */
  function roadPointEmoji(symbol) {
    const icons = {"weigh_scale":"⚖️","toll":"🛣️","speed_camera":"📷","local_gas_station":"⛽","warning":"🚧","alt_route":"🌉","mountain_pass":"⛰️","escape_area":"🚛","local_police":"👮","restaurant":"🍴","handyman":"🛠️","tire_repair":"🛞","local_parking":"🅿️","speed":"⚠️","traffic_calming":"⚠️","dirt":"🏜️","fastfood":"🍔","cabin":"🛖","store":"🏪","electrical_services":"⚡","shopping_bag":"🛍️","support":"🛟"};
    return Object.prototype.hasOwnProperty.call(icons, symbol) ? icons[symbol] : null;
  }
  /** manobras e legenda — road point pictogram. */
  function roadPointPictogram(symbol) {
    // Local vector drawings inspired by traffic signs; independent of fonts and network.
    const drawings = {
      work_maintenance: '<path d="M12 1 23 12 12 23 1 12Z" fill="#ffcf32" stroke="#222" stroke-width="1.2" stroke-linejoin="round"/><circle cx="9.5" cy="7.5" r="1.5" fill="#222"/><path d="m9 10 3 1.8 2 3.1m-5-5-1.6 4.8-2 3.1m3-4 3 4.5m-1.5-7 3.8-.8 2 2" fill="none" stroke="#222" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="m13 10 4.4 7.1m-2.4.5 3.6-1.8 1.1 2.2-3.5 1.1Z" stroke="#222" stroke-width="1.1" fill="#222" stroke-linejoin="round"/>',
      generic_warning_triangle: '<path d="M12 2.5 22.5 21H1.5Z" fill="#ffcf32" stroke="#222" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 8v6.2" stroke="#222" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17.4" r="1.3" fill="#222"/>',
      speed_bump: '<path d="M12 1 23 12 12 23 1 12Z" fill="#ffcf32" stroke="#222" stroke-width="1.2" stroke-linejoin="round"/><path d="M4.7 15h3.1c.8-3.7 2.1-5.6 4.2-5.6s3.4 1.9 4.2 5.6h3.1v1.5H4.7Z" fill="#222"/>',
      truck_prohibited: '<circle cx="12" cy="12" r="11" fill="#fff" stroke="#d21e2b" stroke-width="2"/><path d="M4.8 7.6h9.5v7H4.8Zm10.4 2h3.1l2 3v2h-5.1Z" fill="#222"/><circle cx="8" cy="15" r="1.7" fill="#222"/><circle cx="17.5" cy="15" r="1.7" fill="#222"/><path d="M4.4 4.4 19.6 19.6" stroke="#d21e2b" stroke-width="2.6" stroke-linecap="round"/>',
      animal_crossing: '<path fill="currentColor" d="M4.1 7.7c1.6-1.1 5.8-1.5 8.1-.7l3 1.1 2-3.4 2.5.2 1.1 1.7 2 .6-.3 2.1-3.8.7-1.5 3.1-.5 6.2h-2l-.8-5.3-2.2.1-1.1 5.2h-2l-.2-5.2-2.6-.5-1.4 5.7H2.4l.5-7.6L1 8l.9-2 1.3 2.4Z"/><path d="m17.4 5.2-1.5-1.8m3.6 1.7 1.8-1.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
      slippery_road: '<g transform="rotate(-18 12 8)"><path d="m6 7 1.7-3h8.6L18 7l1 2v3H5V9Z" fill="currentColor"/><path d="M8 4.9h8l1 2.4H7Z" fill="none" stroke="currentColor" stroke-width=".6"/><path d="M6.5 11.5v2m11-2v2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></g><path d="M7 15c-6 2 2 4-3 7m13-7c-6 2 2 4-3 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
      tire_repair: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="4.6"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="m12 8 0 8m-4-4h8" stroke="currentColor" stroke-width="1.1"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
      cabin: '<path d="M2 10.5 12 2l10 8.5M4.7 9v12h14.6V9M10 21v-7h4v7M7.3 11.5h2.2v2H7.3Zm7.2 0h2.2v2h-2.2Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 17h4m6 0h4M5 19h4m6 0h4M16.5 5V3.5h2.8v4.3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>'
    };
    if (!Object.prototype.hasOwnProperty.call(drawings, symbol)) return null;
    return '<svg class="road-pictogram" data-road-pictogram="' + symbol + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + drawings[symbol] + '</svg>';
  }
  /** Monta o ícone HTML do ponto rodoviário. */
  function roadPointIconHtml(symbol) {
    const pictogram = roadPointPictogram(symbol);
    if (pictogram) return '<span class="point-emoji" aria-hidden="true">' + pictogram + '</span>';
    const emoji = roadPointEmoji(symbol);
    return emoji ? '<span class="point-emoji" aria-hidden="true">' + emoji + '</span>' : '<span class="material-symbol" aria-hidden="true">' + textoSeguro(symbol) + '</span>';
  }
  const reportMarkerStyles = {
    balanca_fixa:["weigh_scale","#146c43"], balanca_movel:["weigh_scale","#8a5a00"], balanca_encerrada:["weigh_scale","#5f6368"],
    radar:["speed_camera","#b3261e"], policia:["local_police","#1967d2"], acidente:["car_crash","#d93025"], interdicao:["block","#b3261e"],
    buraco:["warning","#a15c00"], objeto:["deployed_code","#b06000"], obra:["work_maintenance","#8a5a00"],
    congestionamento:["traffic","#d97706"], veiculo_parado:["minor_crash","#a15c00"], alagamento:["flood","#1769aa"],
    deslizamento:["landslide","#795548"], pista_escorregadia:["slippery_road","#6b5b00"], neblina:["foggy","#5f6368"],
    animal:["animal_crossing","#548235"], vento_forte:["air","#4b6c8b"], outro:["generic_warning_triangle","#8a6500"]
  };

  /** manobras e legenda — renderizar legenda mapa. Operações: atualiza o conteúdo da tela. Elementos: #mapLegendContent. */
  function renderizarLegendaMapa() {
    const host=document.getElementById('mapLegendContent');
    if(!host || host.childElementCount) return;
    const sections=[
      ['Segurança e rodovias',[
        ['Radar fixo','Fiscalização de velocidade cadastrada; confira o limite sinalizado.','speed_camera','road-asset-marker road-asset-marker--radar'],
        ['Lombada / quebra-molas','Redutor de velocidade na pista.','speed_bump','road-asset-marker road-asset-marker--speed_bump'],
        ['Base policial','Unidade policial cadastrada no mapa.','local_police','police-base-icon'],
        ['Balança fixa','Local cadastrado de pesagem de veículos; a operação pode variar.','weigh_scale','road-asset-marker road-asset-marker--weigh_station'],
        ['Pedágio','Praça de cobrança ou ponto de pedágio eletrônico.','toll','road-asset-marker road-asset-marker--toll'],
        ['Área de escape','Estrutura de emergência para veículos com perda de capacidade de frenagem.','escape_area','road-asset-marker road-asset-marker--escape'],
        ['Restrição para caminhões','Limitação de circulação, dimensões, peso ou horário.','truck_prohibited','road-asset-marker road-asset-marker--restriction'],
        ['Viaduto: verde','Dimensões cadastradas compatíveis com o perfil informado; confirme a sinalização.','alt_route','marker-viaduto safe'],
        ['Viaduto: vermelho','Dimensões ou condições cadastradas incompatíveis com o caminhão.','alt_route','marker-viaduto blocked'],
        ['Viaduto: laranja','Dados insuficientes para confirmar a passagem.','alt_route','marker-viaduto unknown'],
        ['Trecho de serra','Trecho cadastrado com característica de serra.','mountain_pass','road-asset-marker road-asset-marker--mountain'],
        ['Estrada de terra','Trecho cadastrado sem pavimentação.','dirt','road-asset-marker road-asset-marker--dirt']
      ]],
      ['Serviços e apoio ao motorista',[
        ['Posto de combustível','Local de abastecimento; confirme o acesso para caminhões.','local_gas_station','fuel-marker'],
        ['Restaurante','Estabelecimento de refeições.','restaurant','road-asset-marker road-asset-marker--restaurant'],
        ['Lanchonete','Local de lanches e alimentação rápida.','fastfood','road-asset-marker road-asset-marker--snack_bar'],
        ['Cabana','Ponto de apoio cadastrado como cabana.','cabin','road-asset-marker road-asset-marker--cabana'],
        ['Concessionária','Concessionária de veículos ou caminhões.','store','road-asset-marker road-asset-marker--dealership'],
        ['Borracharia','Serviço de pneus.','tire_repair','road-asset-marker road-asset-marker--tire_shop'],
        ['Oficina mecânica','Manutenção mecânica para caminhões.','handyman','road-asset-marker road-asset-marker--truck_workshop'],
        ['Autoelétrico','Serviço elétrico automotivo.','electrical_services','road-asset-marker road-asset-marker--auto_electrician'],
        ['Acessórios para caminhões','Comércio de acessórios.','shopping_bag','road-asset-marker road-asset-marker--truck_accessories'],
        ['Base de apoio','Local cadastrado de apoio ou descanso na rodovia.','support','road-asset-marker road-asset-marker--road_support_base'],
        ['Estacionamento','Local cadastrado para estacionar.','local_parking','road-asset-marker road-asset-marker--parking']
      ]],
      ['Rotas e linhas do mapa',[
        ['Sua localização','Ponto azul ou seta que indica sua posição e direção.',null,'gps-position'],
        ['Destino','Local pesquisado ou destino final.','location_on','route-destination-pin'],
        ['Parada intermediária','Marcador numerado de uma parada inserida na rota.',null,'map-legend-stop'],
        ['Rota selecionada','Caminho escolhido para o trajeto.',null,'map-legend-line'],
        ['Rota alternativa','Outra opção de caminho; a cor pode variar.',null,'map-legend-line alternative'],
        ['Trecho de terra','Linha tracejada indicando pavimento não asfaltado.',null,'map-legend-line dirt'],
        ['Trecho de serra','Linha tracejada roxa de serra cadastrada.',null,'map-legend-line mountain'],
        ['Trecho com restrição','Linha tracejada vermelha de restrição cadastrada.',null,'map-legend-line restriction'],
        ['Grupo de pontos','O número indica quantos pontos estão agrupados. Aproxime o mapa para consultar cada um.',null,'fixed-point-cluster']
      ]],
      ['Alertas comunitários temporários',Object.entries(reportLabels).map(([kind,label])=>{
        const [symbol,color]=reportMarkerStyles[kind]||reportMarkerStyles.outro;
        return [label,'Relato da comunidade, sujeito a expiração e confirmação no local.',symbol,'community-report-icon',color];
      })]
    ];
    for(const [heading,rows] of sections){
      const section=document.createElement('section'); section.className='map-legend-section';
      const h=document.createElement('h3');h.textContent=heading;section.append(h);
      for(const [label,description,symbol,classes,color] of rows){
        const row=document.createElement('div'); row.className='map-legend-row';
        const icon=document.createElement('div'); icon.className='map-legend-icon';icon.setAttribute('aria-hidden','true');
        const sample=document.createElement('div');sample.className=classes;
        if(symbol) sample.innerHTML=roadPointIconHtml(symbol);
        if(classes==='gps-position') sample.innerHTML='<svg viewBox="0 0 38 38" aria-hidden="true"><path class="gps-position-arrow" d="M19 4 32 30 19 24 6 30Z"/></svg>';
        if(classes==='map-legend-stop') sample.textContent='1';
        if(classes==='fixed-point-cluster'){const count=document.createElement('span');count.textContent='5';sample.append(count);}
        if(color){sample.style.backgroundColor=color;sample.style.outline='2px solid '+color;sample.style.outlineOffset='1px';}
        icon.append(sample);
        const copy=document.createElement('div');const name=document.createElement('strong');name.textContent=label;
        const desc=document.createElement('p');desc.className='small';desc.textContent=description;copy.append(name,desc);row.append(icon,copy);section.append(row);
      }
      host.append(section);
    }
  }

  