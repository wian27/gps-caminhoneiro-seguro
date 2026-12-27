/* MOTOR DE CAMINHÃO • Valhalla. Para produção, configure uma instância com capacidade contratada ou própria. */
const servidorRotasCaminhao = 'https://valhalla1.openstreetmap.de/route';
let proximaConsultaCaminhao = 0;

/** Envia somente parâmetros técnicos. Nome, placa, conta e textos de endereço ficam fora do pedido. */
function parametrosDoCaminhao(perfil) {
  const truck = {
    use_truck_route: 0.8, low_class_factor: 2,
    use_living_streets: 0, use_tracks: 0, hgv_no_access_penalty: 43200, ignore_oneways: false, ignore_restrictions: false
  };
  const altura = Number(perfil.height_m);
  const campos = [
    ['height', altura > 0 ? Number((altura + margemAltura(perfil)).toFixed(3)) : perfil.height_m, 10],
    ['width', perfil.width_m, 10], ['length', perfil.length_m, 50],
    ['weight', perfil.pbtc_t, 100], ['axle_count', perfil.axles, 20]
  ];
  for (const [campo, valor, maximo] of campos) {
    // O cadastro antigo usava zero em campos vazios. O motor aplica padrões quando omitidos.
    if (valor == null || valor === '' || valor === 0) continue;
    const numero = Number(valor);
    if (!(numero > 0 && numero <= maximo) ||
        (campo === 'axle_count' && (!Number.isInteger(numero) || numero < 2))) {
      throw erroDeRota('truck-profile');
    }
    truck[campo] = numero;
  }
  const velocidade = Number(perfil.speed_limit_kmh);
  if (velocidade >= 10 && velocidade <= 200) truck.top_speed = Math.floor(velocidade);
  return truck;
}

/** Usa o formato de resposta OSRM para manter a interface, com cálculo exclusivamente truck. */
function pedidoDeCaminhao(pontos, truck, desvio = false, evitar = null) {
  const locations = pontos.map(([lat,lon],i) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) {
      throw erroDeRota('no-segment');
    }
    return {lat, lon, type:desvio && i > 0 && i < pontos.length - 1 ? 'through' : 'break',
      search_filter:{exclude_restricted:true}, ...(i===pontos.length-1 ? {preferred_side:'same'} : {})};
  });
  const pedido = {
    locations, costing:'truck', costing_options:{truck},
    format:'osrm', shape_format:'geojson', language:'pt-BR', units:'kilometers',
    alternates:locations.length === 2 ? 2 : 0
  };
  if (Array.isArray(evitar) && evitar.length===2 && evitar.every(Number.isFinite) && Math.abs(evitar[0])<=90 && Math.abs(evitar[1])<=180) {
    pedido.exclude_locations=[{lat:evitar[0],lon:evitar[1]}];
  }
  return pedido;
}

/** Rejeita respostas de outro perfil e mantém a configuração junto com a rota salva. */
function validarRotasCaminhao(dados, truck) {
  if (dados?.code === 'NoRoute' || dados?.code === 'NoSegment') {
    throw erroDeRota(dados.code === 'NoRoute' ? 'no-route' : 'no-segment');
  }
  if (dados?.code !== 'Ok' || !Array.isArray(dados.routes)) throw erroDeRota('route-service');
  if (!dados.routes.length) throw erroDeRota('no-route');
  for (const rota of dados.routes) {
    if (rota?.weight_name !== 'truck' || rota.geometry?.type !== 'LineString' ||
        !Array.isArray(rota.geometry.coordinates) || rota.geometry.coordinates.length < 2 ||
        !Array.isArray(rota.legs) || !rota.legs.length ||
        !Number.isFinite(rota.distance) || !Number.isFinite(rota.duration)) {
      throw erroDeRota('route-service');
    }
    rota.perfilValhalla = {...truck};
  }
  return dados;
}

/** Respeita o intervalo entre consultas do servidor público, incluindo os desvios. */
async function consultarCaminhao(pontos, truck, desvio = false, evitar = null) {
  const pedido = pedidoDeCaminhao(pontos, truck, desvio, evitar);
  while (Date.now() < proximaConsultaCaminhao) {
    await new Promise(resolve => setTimeout(resolve, proximaConsultaCaminhao - Date.now()));
  }
  proximaConsultaCaminhao = Date.now() + 1100;
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), desvio || evitar ? 10000 : 25000);
  try {
    const resposta = await fetch(servidorRotasCaminhao, {
      method:'POST', credentials:'omit', referrerPolicy:'no-referrer',
      headers:{'Content-Type':'application/json','X-Client-Id':'wian27.github.io/gps-caminhoneiro-seguro'},
      body:JSON.stringify(pedido), signal:controle.signal
    });
    if (resposta.status === 429) throw erroDeRota('truck-limit');
    const dados = await resposta.json();
    if (!resposta.ok && !['NoRoute','NoSegment'].includes(dados?.code)) throw erroDeRota('route-service');
    return validarRotasCaminhao(dados, truck);
  } catch (erro) {
    if (erro.routeErrorCode) throw erro;
    if (controle.signal.aborted) throw erroDeRota('timeout');
    if (!navigator.onLine) throw erroDeRota('offline');
    throw erroDeRota(erro instanceof SyntaxError ? 'route-service' : 'route-network');
  } finally {
    clearTimeout(timer);
  }
}

/** Identifica os campos que usaram padrões e não confunde pacotes de carro com os novos. */
function situacaoDoMotor(rota, perfil) {
  if (rota?.weight_name !== 'truck' || !rota.perfilValhalla) return 'Rota antiga sem perfil de caminhão. Recalcule antes de seguir.';
  const salvo = rota.perfilValhalla;
  try {
    const atual = parametrosDoCaminhao(perfil);
    if (JSON.stringify(salvo) !== JSON.stringify(atual)) return 'O perfil mudou. Recalcule para usar as medidas atuais.';
  } catch {
    return 'Confira as medidas em Meu caminhão e recalcule.';
  }
  const campos = {height:'altura',width:'largura',length:'comprimento',weight:'peso',axle_count:'eixos'};
  const faltam = Object.keys(campos).filter(chave => salvo[chave] == null);
  return faltam.length ? 'Valores padrão para ' + faltam.map(chave => campos[chave]).join(', ') + '.' : '';
}
