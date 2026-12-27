/* RESTRICOES */
/** restricoes — restriction coordinates. */
function restrictionCoordinates(row) {
    const point = row.location || row.coordinates || {};
    const latitude = Number(point.latitude ?? point.lat ?? row.latitude ?? row.lat);
    const longitude = Number(point.longitude ?? point.lng ?? row.longitude ?? row.lng);
    return Number.isFinite(latitude) && Number.isFinite(longitude) ? [latitude, longitude] : null;
  }

  /** restricoes — criterios restricao veiculo. */
  function criteriosRestricaoVeiculo(row, truck) {
    const checks = [];
    if (row.restricted_vehicle_type === 'all') checks.push(true);
    else if (row.restricted_vehicle_type) checks.push(truck.vehicle_type ? truck.vehicle_type === row.restricted_vehicle_type : null);
    if (row.restricted_axles != null) checks.push(Number(truck.axles) > 0 ? Number(truck.axles) === Number(row.restricted_axles) : null);
    if (row.restricted_pbtc_above_t != null) checks.push(Number(truck.pbtc_t) > 0 ? Number(truck.pbtc_t) > Number(row.restricted_pbtc_above_t) : null);
    if (!checks.length) return 'unspecified';
    if (checks.includes(false)) return 'no';
    return checks.includes(null) ? 'unknown' : 'yes';
  }

  /** restricoes — descricao criterios restricao. */
  function descricaoCriteriosRestricao(row) {
    const parts = [];
    if (row.restricted_vehicle_type) parts.push(({all:'todos os caminhões',articulated:'carretas e combinações articuladas',rigid:'caminhões rígidos'})[row.restricted_vehicle_type] || row.restricted_vehicle_type);
    if (row.restricted_axles != null) parts.push(row.restricted_axles + ' eixos');
    if (row.restricted_pbtc_above_t != null) parts.push('PBTC acima de ' + row.restricted_pbtc_above_t + ' t');
    return parts.join(' + ');
  }

  /** restricoes — localizacoes restricao. */
  function localizacoesRestricao(row) {
    const locations = [];
    const start = restrictionCoordinates(row);
    if (start) locations.push(start);
    const end = row.end_location;
    if (end) locations.push([Number(end.latitude ?? end.lat), Number(end.longitude ?? end.lng)]);
    const geometry = row.geometry || row.path;
    if (Array.isArray(geometry)) locations.push(...geometry.map(value => [Number(value.latitude ?? value.lat), Number(value.longitude ?? value.lng)]));
    return locations.filter(point => point.every(Number.isFinite));
  }

  /** restricoes — estimar chegada restricao. */
  function estimarChegadaRestricao(row, route, agora = Date.now()) {
    const points = route?.geometry?.coordinates || [];
    const candidates = localizacoesRestricao(row);
    if (!points.length || !candidates.length) return null;
    const zoom = 16;
    const projected = candidates.map(p => map.project(L.latLng(p[0], p[1]), zoom));
    let best = {distance: Infinity, meters: 0};
    let total = 0;
    for (let i=1; i<points.length; i++) {
      const a = L.latLng(points[i-1][1],points[i-1][0]), b = L.latLng(points[i][1],points[i][0]);
      const pa = map.project(a,zoom), pb = map.project(b,zoom);
      const dx=pb.x-pa.x, dy=pb.y-pa.y, length=map.distance(a,b), square=dx*dx+dy*dy;
      for (let j=0;j<projected.length;j++) {
        const p=projected[j], fraction=square ? Math.max(0,Math.min(1,((p.x-pa.x)*dx+(p.y-pa.y)*dy)/square)) : 0;
        const nearest=map.unproject(L.point(pa.x+fraction*dx,pa.y+fraction*dy),zoom);
        const distance=map.distance(L.latLng(candidates[j][0],candidates[j][1]),nearest);
        if (distance<best.distance) best={distance,meters:total+length*fraction};
      }
      total+=length;
    }
    if (best.distance>350) return null;
    return new Date(agora + Math.max(0,Number(route.duration)||0)*1000*(best.meters/Math.max(1,total)));
  }

  /** restricoes — restricao vigente. */
  function restricaoVigente(row, arrival) {
    if (!arrival) return false;
    const from = row.valid_from instanceof Date ? row.valid_from.getTime() : Date.parse(row.valid_from || '');
    const until = row.valid_until instanceof Date ? row.valid_until.getTime() : Date.parse(row.valid_until || '');
    return (!Number.isFinite(from) || arrival.getTime() >= from) && (!Number.isFinite(until) || arrival.getTime() <= until);
  }

  /** restricoes — horario dentro da restricao. */
  function horarioDentroDaRestricao(row, route) {
    if (!row.blocked_hours_start || !row.blocked_hours_end) return false;
    const arrival = estimarChegadaRestricao(row, route);
    if (!restricaoVigente(row, arrival)) return false;
    /** restricoes — minutes. */
    const minutes = value => { const [h,m] = String(value).split(':').map(Number); return h*60+m; };
    const start=minutes(row.blocked_hours_start), end=minutes(row.blocked_hours_end);
    const current=arrival.getHours()*60+arrival.getMinutes();
    if (!Number.isFinite(start) || !Number.isFinite(end)) return false;
    return start<=end ? current>=start && current<=end : current>=start || current<=end;
  }

  const relogioRestricaoSP = new Intl.DateTimeFormat('en-GB', {timeZone:'America/Sao_Paulo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  /** restricoes — bloqueio horario na chegada. */
  function bloqueioHorarioNaChegada(row, instante) {
    if (!row.blocked_hours_start || !row.blocked_hours_end) return false;
    const parts=Object.fromEntries(relogioRestricaoSP.formatToParts(new Date(instante)).map(p=>[p.type,p.value]));
    /** restricoes — minutos. */
    const minutos=s=>{const [h,m]=String(s).split(':').map(Number);return h*60+m;};
    const a=minutos(row.blocked_hours_start), b=minutos(row.blocked_hours_end), t=Number(parts.hour)*60+Number(parts.minute);
    return Number.isFinite(a)&&Number.isFinite(b)&&(a===b ? false : a<b ? t>=a && t<b : t>=a || t<b);
  }
  /** restricoes — proxima liberacao cadastrada. */
  function proximaLiberacaoCadastrada(row, chegada) {
    if (!row.blocked_hours_start || !row.blocked_hours_end) return null;
    const base=Math.floor(chegada/60000)*60000;
    for(let i=1;i<=48*60;i++) {
      const t=base+i*60000;
      if (!bloqueioHorarioNaChegada(row,t)) return t;
    }
    return null;
  }
  let avaliacoesRotas = [], restricoesCarregadas = false, catalogoSPPronto = false;
  /** Preserva a margem zero e evita que um valor negativo reduza a altura do veículo. */
  function margemAltura(truck) {
    const valor = Number(truck.margin_m ?? 0.15);
    return Number.isFinite(valor) && valor >= 0 ? valor : 0.15;
  }

  /** Verifica os limites próximos da geometria com o perfil salvo neste aparelho. */
  function avaliarRestricoesOpcao(route, agora=Date.now()) {
    const truck=obterPerfilCaminhao(), bloqueios=[], incertezas=[];
    let dadosDisponiveis = restricoesCarregadas && catalogoSPPronto;
    try {
      for (const e of (globalThis.RestricoesCaminhoesSP?.analisarRota(route,undefined,agora) || [])) bloqueios.push(e);
    } catch (erro) {
      // Se uma fonte falhar, os limites físicos das demais ainda precisam ser avaliados.
      dadosDisponiveis = false;
      console.warn('Catálogo de SP indisponível', erro);
    }
    for (const row of restrictionRows) {
      if (!['official','verified','admin_verified'].includes(String(row.verification_status || '').toLowerCase()) || row.is_road_segment) continue;
      const criteria=criteriosRestricaoVeiculo(row,truck);
      const limits=[['max_height_m',Number(truck.height_m)>0 ? Number(truck.height_m)+margemAltura(truck) : 0],
        ['max_width_m',Number(truck.width_m)||0],['max_length_m',Number(truck.length_m)||0]];
      const hasLimits=limits.some(([key])=>row[key]!=null);
      const exceeds=limits.some(([key,value])=>row[key]!=null && value>0 && value>Number(row[key]));
      const missing=limits.some(([key,value])=>row[key]!=null && !(value>0));
      const scheduled=Boolean(row.blocked_hours_start && row.blocked_hours_end);
      if (criteria==='no' && !exceeds && !missing) continue;
      if (!scheduled && criteria==='unspecified' && !hasLimits) continue;
      const chegada=estimarChegadaRestricao(row,route,agora)?.getTime();
      if (!Number.isFinite(chegada) || !restricaoVigente(row,new Date(chegada))) continue;
      if (scheduled && !bloqueioHorarioNaChegada(row,chegada) && !exceeds && !missing) continue;
      const nome=row.road_name || row.name || 'Trecho cadastrado';
      const evento={nome,chegada,excedeDimensao:exceeds,liberacao:scheduled && !exceeds && !missing ? proximaLiberacaoCadastrada(row,chegada) : null};
      if (exceeds || (criteria==='yes' && !missing) || (criteria==='unspecified' && scheduled && !missing)) bloqueios.push(evento);
      else if (criteria==='unknown' || missing) incertezas.push(evento);
    }
    const perfilIncompleto = !['height_m','width_m','length_m'].every(key => Number(truck[key]) > 0);
    const curvas = globalThis.GPSSelecaoRotas?.analisarCurvas?.(route);
    const avisoMotor = situacaoDoMotor(route, truck);
    return {bloqueios,incertezas,perfilIncompleto,dadosDisponiveis,curvas,avisoMotor,duracao:route.duration,avaliadoEm:agora};
  }
  /** Impede utilizar uma alternativa com excesso de altura, largura ou comprimento detectado. */
  function impedirRotaIncompativel(avaliacao) {
    const limite = avaliacao.bloqueios.find(item => item.excedeDimensao);
    if (!limite) return false;
    aviso('Dimensões incompatíveis perto de ' + limite.nome + '. Confira o perfil e escolha outra rota.', 'error', 10000);
    return true;
  }

  /** restricoes — avaliar alternativas rotas. */
  function avaliarAlternativasRotas() {
    const agora=Date.now();
    avaliacoesRotas=routeAlternatives.map(r=>avaliarRestricoesOpcao(r,agora));
  }
  /** Destaca a conversão mais acentuada e a via de saída, quando informada. */
  function resumoCurvas(curvas) {
    if (!curvas?.destaques.length) return curvas?.incompleta ? 'Ângulos incompletos' : '';
    const maior = curvas.destaques.reduce((a,b) => (b.graus ?? 0) > (a.graus ?? 0) ? b : a);
    const total = curvas.destaques.length;
    const criticas=curvas.criticas?.length||0;
    const titulo = criticas ? criticas + (criticas===1 ? ' manobra crítica' : ' manobras críticas') : total === 1 ? '1 conversão para conferir' : total + ' conversões para conferir';
    const angulo = maior.graus == null ? '' : ' · ' + Math.round(maior.graus) + '°';
    const via = maior.via ? ' em ' + maior.via : '';
    return titulo + angulo + via + (curvas.incompleta ? ' · análise parcial' : '');
  }

  /** O aviso de dados parciais não exige resposta do motorista. */
  function avisoDaViagem(avaliacao) {
    const partes = [];
    if (avaliacao.avisoMotor || !avaliacao.dadosDisponiveis || avaliacao.perfilIncompleto || avaliacao.incertezas.length) {
      partes.push('Não foi possível verificar todas as restrições. Confira a sinalização.');
    }
    if (avaliacao.avisoMotor) partes.push(avaliacao.avisoMotor);
    if (GPSSelecaoRotas?.riscoCritico?.(avaliacao)) partes.push('Atenção: manobra crítica. Verifique o sentido da via e o espaço para o caminhão. Nunca entre na contramão.');
    else if (avaliacao.curvas?.destaques.length) partes.push('Confira o espaço nas conversões fechadas.');
    return partes.join(' ');
  }

  /** Combina os dados do veículo e as conversões sem transformar ângulo em proibição. */
  function descricaoAvaliacaoRota(indice) {
    const curvas = resumoCurvas(avaliacoesRotas[indice]?.curvas);
    return [descricaoLimitesRota(indice), curvas].filter(Boolean).join(' · ');
  }

  function descricaoLimitesRota(indice) {
    const a=avaliacoesRotas[indice];
    if (a?.bloqueios.some(item => item.excedeDimensao)) return 'Dimensões incompatíveis · navegação bloqueada';
    if (a?.bloqueios.length) return 'Restrição prevista · '+a.bloqueios.map(b=>b.nome).join(', ');
    if (!a || !a.dadosDisponiveis) return 'Verificação parcial · pode iniciar';
    if (a.perfilIncompleto) return 'Complete as dimensões do caminhão';
    if (a.incertezas.length) return 'Possível restrição · confira o perfil';
    return 'Sem bloqueio cadastrado previsto';
  }
  /** restricoes — informar liberacao rota. */
  function informarLiberacaoRota(indice) {
    const a=avaliacoesRotas[indice];
    if (!a?.bloqueios.length) return '';
    const format=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
    return a.bloqueios.map(b=>b.nome+(Number.isFinite(b.liberacao) ? ' · liberação estimada no trecho às '+format.format(new Date(b.liberacao)) : ' · sem liberação prevista')).join(' | ');
  }
  /** restricoes — verificar restricoes da rota. Elementos: #routeDetails. */
  function verificarRestricoesDaRota(route) {
    const truck = obterPerfilCaminhao();
    const neededHeight = Number(truck.height_m || 0) + margemAltura(truck);
    const truckWidth = Number(truck.width_m || 0);
    const truckLength = Number(truck.length_m || 0);
    const alerts = [...(globalThis.RestricoesCaminhoesSP?.avaliarRota(route) || [])];
    for (const row of restrictionRows) {
      if (!['official', 'verified', 'admin_verified'].includes(String(row.verification_status || '').toLowerCase())) continue;
      const arrival = estimarChegadaRestricao(row, route);
      if (!arrival || !restricaoVigente(row, arrival)) continue;
      const mismatches = [];
      if (row.max_height_m != null && neededHeight > Number(row.max_height_m)) mismatches.push(`altura ${neededHeight.toFixed(2)} m > limite ${Number(row.max_height_m).toFixed(2)} m`);
      if (row.max_width_m != null && truckWidth && truckWidth > Number(row.max_width_m)) mismatches.push(`largura ${truckWidth.toFixed(2)} m > limite ${Number(row.max_width_m).toFixed(2)} m`);
      if (row.max_length_m != null && truckLength && truckLength > Number(row.max_length_m)) mismatches.push(`comprimento ${truckLength.toFixed(2)} m > limite ${Number(row.max_length_m).toFixed(2)} m`);
      if (mismatches.length) alerts.push(`Restrição próxima (${row.road_name || row.name || 'trecho'}): ${mismatches.join(', ')}.`);
      const criteria = criteriosRestricaoVeiculo(row, truck);
      const scheduled = !!(row.blocked_hours_start && row.blocked_hours_end);
      const active = !scheduled || horarioDentroDaRestricao(row, route);
      const target = row.road_name || row.name || 'este trecho';
      const scheduleText = scheduled ? ' (' + row.blocked_hours_start + '–' + row.blocked_hours_end + ')' : '';
      const segmentNote = row.end_location ? ' Confira a sinalização e todo o trecho cadastrado.' : '';
      if (criteria === 'yes' && active) alerts.push('Circulação restrita em ' + target + ': ' + descricaoCriteriosRestricao(row) + scheduleText + '.' + segmentNote);
      else if (criteria === 'unknown' && active) alerts.push('Possível restrição em ' + target + ': ' + descricaoCriteriosRestricao(row) + scheduleText + '. Complete o perfil do veículo.' + segmentNote);
      else if (scheduled && row.end_location && ['yes','unknown'].includes(criteria)) alerts.push('Restrição por horário em ' + target + ': ' + descricaoCriteriosRestricao(row) + scheduleText + '. Confira se estará no trecho durante o bloqueio.');
      else if (criteria === 'unspecified' && scheduled && active) alerts.push('Horário restrito previsto para ' + target + scheduleText + '.');
      const surface = String(row.surface || '').toLowerCase();
      if (['unpaved', 'dirt', 'terra', 'ground'].includes(surface)) alerts.push(`Trecho sem pavimento cadastrado próximo de ${row.road_name || row.name || 'sua rota'}. Consulte a rota alternativa antes de seguir.`);
    }
    const details = document.getElementById('routeDetails');
    details.querySelector('[data-route-restrictions]')?.remove();
    const mensagens = alerts.length ? alerts.map(alert => '⚠️ ' + alert) : [
      restrictionRows.length
        ? 'Nenhuma restrição cadastrada foi detectada perto desta opção. A base pode estar incompleta.'
        : 'Não há restrições verificadas carregadas para comparar esta rota.',
      'Rota calculada por serviço rodoviário genérico. Confirme medidas e sinalização local.'
    ];
    const secao = criarSecaoResumoRota('Restrições e avisos', mensagens);
    secao.dataset.routeRestrictions = '';
    details.append(secao);
  }

  /** restricoes — montar popup restricao. Operações: atualiza o conteúdo da tela. */
  function montarPopupRestricao(row) {
    const content = document.createElement('article');
    const title = document.createElement('strong');
    title.textContent = [row.road_name, row.km && `Km ${row.km}`, row.city, row.state_code].filter(Boolean).join(' · ') || row.name || 'Restrição de rodovia';
    content.append(title);
    const detail = document.createElement('p');
    detail.textContent = row.description || row.name || 'Restrição cadastrada para este trecho.';
    content.append(detail);
    const limits = [];
    if (row.max_height_m != null) limits.push(`Altura máxima: ${row.max_height_m} m`);
    if (row.max_width_m != null) limits.push(`Largura máxima: ${row.max_width_m} m`);
    if (row.max_length_m != null) limits.push(`Comprimento máximo: ${row.max_length_m} m`);
    const criteria = descricaoCriteriosRestricao(row);
    if (criteria) limits.push('Circulação proibida: ' + criteria);
    if (row.end_km) limits.push('KM final: ' + row.end_km);
    if (row.end_city) limits.push('Fim: ' + [row.end_city,row.end_state_code].filter(Boolean).join('/'));
    if (limits.length) {
      const limitsLine = document.createElement('p');
      limitsLine.textContent = limits.join(' · ');
      content.append(limitsLine);
    }
    if (row.blocked_hours_start || row.blocked_hours_end) {
      const hours = document.createElement('p');
      hours.textContent = `Restrição de horário: ${row.blocked_hours_start || '—'}–${row.blocked_hours_end || '—'}`;
      content.append(hours);
    }
    const validity = document.createElement('p');
    const from = row.valid_from instanceof Date ? row.valid_from.toLocaleString('pt-BR') : (row.valid_from || 'início não informado');
    const until = row.valid_until instanceof Date ? row.valid_until.toLocaleString('pt-BR') : (row.valid_until || 'término não informado');
    validity.textContent = `Vigência: ${from} → ${until}`;
    content.append(validity);
    return content;
  }

  