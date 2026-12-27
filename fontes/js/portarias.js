/* PORTARIAS E CADASTRO PELO MAPA */

// Tipos de estabelecimento compartilham o registro de entrada já usado nos dois aplicativos.
const tiposEstabelecimento = Object.freeze({farm:'Fazenda',warehouse:'Armazém / Silo',mill:'Usina'});

const iconesEntrada = {farm:'🚜',warehouse:'🏭',mill:'⚙️',truck_gate:'🚛'};
document.addEventListener('DOMContentLoaded', () => {
  for (const option of document.querySelectorAll('#adminRecordType option')) {
    const icon = iconesEntrada[option.value];
    if (icon) option.textContent = icon + ' ' + option.textContent;
  }
});

/** Cada toque guarda uma cópia da posição até a escolha da categoria. */
function menuDePontos(local = null, selecionado = null) {
  if (!temAcessoAoPainelAdmin()) return;
  const uid = currentUser?.uid;
  const menu = document.getElementById('pointActions');
  const lista = menu.querySelector('.point-actions');
  lista.replaceChildren();
  menu.querySelector('h2').textContent = local ? 'Adicionar neste local' : 'Adicionar ponto';
  function opcao(icone, texto, acao) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'btn secondary full';
    botao.textContent = icone + ' ' + texto;
    botao.setAttribute('aria-label', texto);
    botao.onclick = () => {
      menu.close();
      if (uid && currentUser?.uid === uid && temAcessoAoPainelAdmin()) acao();
    };
    lista.append(botao);
  }
  opcao('⛽', 'Cadastrar posto de combustível', () => abrirCadastroDireto('fuel', local));
  opcao('🚛', 'Cadastrar portaria de carga ou descarga', () => abrirCadastroDireto('truck_gate', local));
  for (const [tipo,nome] of Object.entries(tiposEstabelecimento)) {
    opcao(iconesEntrada[tipo], 'Cadastrar ' + nome, () => abrirCadastroDireto(tipo,local));
  }
  if (!local) opcao('🎙️', 'Gravar voz', iniciarAssistenteVozAdmin);
  opcao('🛣️', 'Outros pontos da rodovia', () => abrirCadastroDireto('road', local));
  if (selecionado && masterPodeEditarMapa()) opcao('✏️', 'Editar ponto existente', () => abrirEdicaoPontoMapa(selecionado));
  if (!menu.open) menu.showModal();
}

/** Reutiliza as permissões, o GPS, a marcação no mapa e a auditoria dos formulários. */
function abrirCadastroDireto(tipo, local = null) {
  if (!temAcessoAoPainelAdmin()) return;
  if (adminRecordEdit) {
    if (!confirm('Descartar a edição anterior para iniciar um novo cadastro?')) return;
    cancelarEdicaoRegistroAdmin();
  }
  const pagina = tipo === 'fuel' ? 'fuel' : 'road';
  const form = document.getElementById(pagina === 'fuel' ? 'adminFuelStationForm' : 'adminRoadForm');
  if (Array.from(form.querySelectorAll('input, textarea')).some(el => el.value && el.value !== el.defaultValue && !['checkbox','radio','hidden'].includes(el.type))
      && !confirm('Substituir o rascunho anterior por este novo cadastro?')) return;
  form.reset();
  adminPinTarget = null;
  adminMapPointDraft = local ? {lat:local.lat, lng:local.lng} : null;
  if (pagina === 'road') {
    document.getElementById('adminRecordType').value = (tipo === 'truck_gate' || tiposEstabelecimento[tipo]) ? tipo : '';
    atualizarCamposAdmin();
  }
  abrirPainel('adminPanel');
  abrirSecaoAdmin(pagina);
  if (!local) document.getElementById(pagina === 'road' ? 'adminFormStatus' : 'adminFuelStatus').textContent =
    'Use sua localização atual ou marque a entrada no mapa.';
}

/** Seleciona a coordenada verificada da portaria como destino, preservando origem e paradas. */
function escolherPortaria() {
  const menu = document.getElementById('gateOptions');
  const lista = menu.querySelector('.point-actions');
  const filtro = menu.querySelector('input');
  const entradas = roadsidePlaceRows.filter(row => row.record_type === 'truck_gate' &&
    row.verification_status === 'verified' && restrictionCoordinates(row)?.every(Number.isFinite));
  function exibir() {
    lista.replaceChildren();
    const termos = normalizarTextoDeBusca(filtro.value).split(/\s+/);
    for (const row of entradas) {
      const titulo = [row.name, row.city, row.state_code, row.description].filter(Boolean).join(' · ');
      if (!termos.every(t => normalizarTextoDeBusca(titulo).includes(t))) continue;
      const botao = document.createElement('button');
      botao.className = 'btn secondary full';
      botao.type = 'button';
      botao.textContent = titulo;
      botao.onclick = () => {
        menu.close();
        const campo = document.getElementById('destinationInput');
        clearTimeout(suggestionTimer);
        suggestionController?.abort();
        campo.value = [row.name, row.city, row.state_code].filter(Boolean).join(' · ');
        const coordinates = restrictionCoordinates(row);
        selectedFixedRouteDestination = null;
        selectedRoutePointCoordinates.set(campo.id, coordinates);
        document.getElementById('destinationSuggestions').classList.remove('open');
        sincronizarBotaoLimparCampo(campo);
        void mostrarDestinoPesquisa({name:campo.value, value:campo.value, coordinates}, campo);
      };
      lista.append(botao);
    }
    if (!lista.childElementCount) lista.textContent = 'Nenhuma portaria encontrada nos dados carregados.';
  }
  filtro.value = '';
  filtro.oninput = exibir;
  exibir();
  menu.showModal();
}

/** Extrai apenas o destino explícito. O foco da câmera (@) não identifica uma entrada. */
function coordenadaCompartilhada(texto) {
  if (!texto || texto.length>8192) return null;
  const par = valor => {
    const m = valor.trim().match(/^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)(?:\s*\([^()]*\))?$/);
    if (!m) return null;
    const lat=Number(m[1]), lng=Number(m[2]);
    return lat>=-34 && lat<=6 && lng>=-74 && lng<=-28 ? [lat,lng] : null;
  };
  const links=texto.match(/(?:https:\/\/|geo:)[^\s<>"]+/g);
  if (!links) return par(texto);
  if (links.length!==1) return null;
  try {
    const url=new URL(links[0]);
    if (url.protocol==='geo:') return par(url.searchParams.get('q')??url.pathname.split(';')[0]);
    const path=decodeURIComponent(url.pathname);
    if (url.protocol!=='https:' || url.username || url.password || url.port) return null;
    if (!['maps.google.com','maps.google.com.br'].includes(url.hostname) &&
        !(['www.google.com','google.com','google.com.br','www.google.com.br'].includes(url.hostname) && /^\/maps(?:\/|$)/.test(path))) return null;
    for (const key of ['destination','daddr','query','q']) {
      const valores=url.searchParams.getAll(key);
      if (valores.length) return valores.length===1 ? par(valores[0]) : null;
    }
    if (path.startsWith('/maps/dir/')) {
      const partes=path.slice(10).split(/\/(?:@|data=)/)[0].split('/');
      return partes.length>=2 ? par(partes.at(-1)) : null;
    }
    const pins=[...path.matchAll(/!3d(-?[\d.]+)!4d(-?[\d.]+)(?=!|\/|$)/g)];
    if (pins.length) return pins.length===1 ? par(pins[0][1]+','+pins[0][2]) : null;
    return par(path.match(/^\/maps\/(?:place|search)\/([^/]+)/)?.[1].replaceAll('+',' ')||'');
  } catch { return null; }
}

/** Não inicia viagem nem publica portaria. Preserva origem e paradas. */
function importarLocalMapa() {
  dismissMainMenu();
  if (document.body.classList.contains('navigation-mode')) return aviso('Estacione e encerre a navegação primeiro.','warn');
  const texto=prompt('Cole as coordenadas ou o link completo do Google Maps. Para link curto, abra no navegador e copie o endereço expandido.');
  if (!texto) return;
  const coordinates=coordenadaCompartilhada(texto);
  if (!coordinates) return aviso('Ponto não identificado. Copie as coordenadas do alfinete no Google Maps.','warn');
  const nome=coordinates.join(', ');
  if (!confirm('Usar '+nome+' como destino? Confira a entrada do caminhão antes de seguir.')) return;
  const campo=document.getElementById('destinationInput');
  clearTimeout(suggestionTimer);
  suggestionController?.abort();
  selectedFixedRouteDestination=null;
  selectedRoutePointCoordinates.set(campo.id,coordinates);
  campo.value=nome;
  document.getElementById('destinationSuggestions').classList.remove('open');
  sincronizarBotaoLimparCampo(campo);
  expandirBuscaDeRota();
  void mostrarDestinoPesquisa({name:nome,value:nome,coordinates},campo);
}
