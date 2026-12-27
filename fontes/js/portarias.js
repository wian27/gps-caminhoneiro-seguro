/* PORTARIAS E CADASTRO PELO MAPA */

/** Cada toque guarda uma cópia da posição até a escolha da categoria. */
function menuDePontos(local = null, selecionado = null) {
  if (!temAcessoAoPainelAdmin()) return;
  const uid = currentUser?.uid;
  const menu = document.getElementById('pointActions');
  const lista = menu.querySelector('.point-actions');
  lista.replaceChildren();
  menu.querySelector('h2').textContent = local ? 'Adicionar neste local' : 'Adicionar ponto';
  function opcao(texto, acao) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'btn secondary full';
    botao.textContent = texto;
    botao.onclick = () => {
      menu.close();
      if (uid && currentUser?.uid === uid && temAcessoAoPainelAdmin()) acao();
    };
    lista.append(botao);
  }
  opcao('Cadastrar posto de combustível', () => abrirCadastroDireto('fuel', local));
  opcao('Cadastrar portaria de carga ou descarga', () => abrirCadastroDireto('truck_gate', local));
  if (!local) opcao('Gravar voz', iniciarAssistenteVozAdmin);
  opcao('Outros pontos da rodovia', () => abrirCadastroDireto('road', local));
  if (selecionado && masterPodeEditarMapa()) opcao('Editar ponto existente', () => abrirEdicaoPontoMapa(selecionado));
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
    document.getElementById('adminRecordType').value = tipo === 'truck_gate' ? tipo : '';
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
