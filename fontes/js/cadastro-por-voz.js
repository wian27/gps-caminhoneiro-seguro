/* CADASTRO POR VOZ */
/** cadastro por voz — iniciar assistente voz admin. Operações: atualiza o conteúdo da tela, pode exibir avisos. Elementos: #homeVoiceStatus. */
function iniciarAssistenteVozAdmin() {
    if (!['master', 'admin'].includes(currentAdminRole)) {
      const status = document.getElementById('homeVoiceStatus');
      if (status) {
        status.hidden = false;
        status.textContent = 'Entre com uma conta de administrador ou master para gravar um ponto.';
      }
      aviso('Acesso administrativo necessário para gravar um ponto.', 'error');
      return;
    }
    iniciarPreenchimentoVozAdmin('road', {fromHome: true, autoDetectTarget: true});
  }

  /** cadastro por voz — iniciar preenchimento voz admin. Operações: atualiza o conteúdo da tela, pode exibir avisos. Elementos: #adminVoiceTranscript. */
  function iniciarPreenchimentoVozAdmin(target = 'road', options = {}) {
    const fromHome = options?.fromHome === true;
    const status = document.getElementById(fromHome ? 'homeVoiceStatus' : target === 'fuel' ? 'adminFuelVoiceStatus' : 'adminVoiceStatus');
    /** cadastro por voz — feedback. Operações: atualiza o conteúdo da tela, pode exibir avisos. */
    const feedback = (message, type = 'ok') => {
      if (status) {
        status.hidden = false;
        status.textContent = message;
      }
      aviso(message, type, 7000);
    };
    if (!['master', 'admin'].includes(currentAdminRole)) {
      feedback('Acesso administrativo necessário para gravar um ponto.', 'error');
      return;
    }
    const button = document.getElementById(fromHome ? 'homeVoiceAssistant' : target === 'fuel' ? 'adminFuelVoiceButton' : 'adminVoiceButton');
    if (!button) {
      feedback('Não encontrei o botão de gravação. Atualize a tela e tente novamente.', 'error');
      return;
    }
    const recognition = criarReconhecimentoVoz();
    if (!recognition) {
      feedback('O reconhecimento de voz não está disponível neste navegador. Tente abrir o aplicativo atualizado ou digite os dados manualmente.', 'error');
      return;
    }
    recognition.lang = 'pt-BR';
    recognition.continuous = false;
    recognition.interimResults = false;
    let resultadoRecebido = false;
    let falhaCaptura = false;
    button.disabled = true;
    button.classList.add('is-recording');
    if (status) {
      status.hidden = false;
      status.textContent = 'Preparando o microfone…';
    }
    recognition.onstart = () => {
      if (status) status.textContent = 'Gravando agora. Diga o que deseja cadastrar; a localização será capturada no início da gravação.';
      aviso('Gravando: descreva o ponto. Vou usar sua localização do início da gravação.', 'ok', 7000);
    };
    const recordingStartedAt = Date.now();
    const last = ultimaPosicaoGps;
    const recent = last && Math.abs(recordingStartedAt - Number(last.timestamp)) <= 5000 && Number(last.coords?.accuracy) <= 50 ? last : null;
    const positionAtRecordingStart = new Promise(resolve => {
      if (recent) { resolve(recent); return; }
      if (!navigator.geolocation) { resolve(null); return; }
      navigator.geolocation.getCurrentPosition(position => resolve(position), () => resolve(null), {enableHighAccuracy: true, timeout: 15000, maximumAge: 3000});
    });
    recognition.onresult = async event => {
      if (resultadoRecebido) return;
      resultadoRecebido = true;
      const transcript = Array.from(event.results || [], result => result[0]?.transcript || '').join(' ').trim();
      if (!transcript) {
        feedback('Não consegui entender o áudio. Toque em “Gravar voz” para gravar novamente ou preencha manualmente.', 'error');
        return;
      }
      if (status) status.textContent = 'Áudio capturado. Preparando os campos para conferência…';
      const activeTarget = options?.autoDetectTarget && !detectarPedagioPorVoz(transcript) && !/\b(?:viaduto|passarela|ponte baixa|posto policial|posto da prf|posto de pesagem)\b/i.test(transcript) && /\bposto(?:\s+(?:de\s+)?(?:combust[ií]vel|gasolina))?\b/i.test(transcript) ? 'fuel' : target;
      const form = document.getElementById(activeTarget === 'fuel' ? 'adminFuelStationForm' : 'adminRoadForm');
      if (fromHome) {
        const hasDraft = Array.from(form.querySelectorAll('input, textarea')).some(field => !['checkbox','radio','hidden'].includes(field.type) && field.value.trim() && field.value !== field.defaultValue);
        const isEditing = activeTarget === 'road' && Boolean(adminRecordEdit);
        if ((hasDraft || isEditing) && !window.confirm('Há informações ainda não salvas no formulário. Substituí-las pelos novos dados falados?')) {
          if (status) status.textContent = 'Captura cancelada. As informações anteriores foram mantidas.';
          return;
        }
        form.reset();
        adminMapPointDraft = null;
        adminPinTarget = null;
        if (activeTarget === 'road') {
          encerrarEdicaoRegistroAdmin();
          atualizarCamposAdmin();
          document.getElementById('adminVoiceTranscript').value = transcript;
        }
      } else if (activeTarget === 'road') {
        document.getElementById('adminVoiceTranscript').value = transcript;
      }
      const parsed = preencherFormularioAdminPorTexto(transcript, activeTarget, options?.autoDetectTarget === true);
      let resultMessage;
      try {
        // Captura sempre a posição do início da fala para não depender de o usuário dizer “aqui”.
        const position = await positionAtRecordingStart;
        if (!position || !Number.isFinite(position.coords.latitude) || !Number.isFinite(position.coords.longitude) || position.coords.accuracy > 100) throw new Error('GPS preciso não disponível.');
        const prefix = activeTarget === 'fuel' ? 'adminFuel' : 'admin';
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;
        document.getElementById(prefix + 'Lat').value = latitude.toFixed(6);
        document.getElementById(prefix + 'Lng').value = longitude.toFixed(6);
        if (map) { try { map.setView([latitude, longitude], Math.max(map.getZoom(), 16), {animate: true}); } catch {} }
        if (status) status.textContent = 'Ponto localizado. Identificando a cidade e a sigla do estado…';
        const geocodeTarget = activeTarget === 'fuel' ? 'fuel' : 'road';
        const cidadeUfPreenchida = await preencherCidadeUfPorCoordenadas(latitude, longitude, geocodeTarget);
        const mensagemCidadeUf = cidadeUfPreenchida
          ? ' Cidade e sigla do estado preenchidas.'
          : ' Não consegui identificar a cidade e o estado automaticamente; confira esses campos no formulário.';
        resultMessage = parsed + ' Localização capturada no início da gravação.' + mensagemCidadeUf + ' Confira o ponto; nada foi salvo ainda.';
      } catch {
        resultMessage = parsed + ' Não consegui obter o GPS no início da gravação. Use “Usar minha localização atual” ou marque o ponto no mapa; nada foi salvo.';
      }
      if (fromHome) {
        abrirPainel('adminPanel');
        abrirSecaoAdmin(activeTarget === 'fuel' ? 'fuel' : 'road');
        const panelStatus = document.getElementById(activeTarget === 'fuel' ? 'adminFuelVoiceStatus' : 'adminVoiceStatus');
        if (panelStatus) panelStatus.textContent = resultMessage;
        form.scrollIntoView({behavior: 'smooth', block: 'start'});
      } else if (status) {
        status.textContent = resultMessage;
      }
    };
    recognition.onerror = event => {
      falhaCaptura = true;
      const mensagens = {
        'not-allowed': 'Permita o uso do microfone nas configurações do aplicativo ou do navegador.',
        'service-not-allowed': 'O serviço de reconhecimento de voz está bloqueado. Confira a permissão do microfone.',
        'audio-capture': 'Não encontrei um microfone disponível. Confira as permissões do aparelho.',
        'no-speech': 'Não detectei fala. Toque em “Gravar voz” e tente falar novamente.',
        'network': 'A transcrição precisa de internet. Verifique a conexão e tente novamente.',
        'aborted': 'A gravação foi interrompida. Toque em “Gravar voz” para tentar de novo.'
      };
      feedback(mensagens[event.error] || 'Não consegui transcrever. Verifique a permissão do microfone e tente novamente.', 'error');
    };
    recognition.onend = () => {
      button.disabled = false;
      button.classList.remove('is-recording');
      if (!resultadoRecebido && !falhaCaptura && status) {
        status.textContent = 'A gravação terminou sem captar fala. Toque em “Gravar voz” para tentar novamente.';
      }
    };
    try { recognition.start(); }
    catch (error) {
      falhaCaptura = true;
      button.disabled = false;
      button.classList.remove('is-recording');
      feedback('Não foi possível iniciar o microfone. Confira a permissão de gravação e tente novamente.', 'error');
      console.warn('Falha ao iniciar reconhecimento de voz:', error);
    }
  }

  /** cadastro por voz — extrair altura viaduto por voz. */
  function extrairAlturaViadutoPorVoz(texto) {
    const normal = normalizarTextoDeBusca(texto).replace(/\s+/g, ' ');
    const unidades = {zero:0,um:1,uma:1,dois:2,duas:2,tres:3,quatro:4,cinco:5,seis:6,sete:7,oito:8,nove:9,dez:10,onze:11,doze:12,treze:13,quatorze:14,catorze:14,quinze:15,dezesseis:16,dezessete:17,dezoito:18,dezenove:19,vinte:20,trinta:30,quarenta:40,cinquenta:50,sessenta:60,setenta:70,oitenta:80,noventa:90};
    const palavras = Object.keys(unidades).sort((a,b)=>b.length-a.length).join('|');
    const inteiro = '(?:\\d{1,2}|(?:'+palavras+')(?:\\s+e\\s+(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove))?)';
    const numero = '(?:\\d{1,2}(?:[,.]\\d{1,2})?|(?:'+palavras+'))';
    /** cadastro por voz — ler. */
    const ler = s => {
      if (/^\d/.test(s)) return Number(s.replace(',','.'));
      return s.split(/\s+e\s+/).reduce((sum,p)=>sum+(unidades[p]??NaN),0);
    };
    const medida = '(?<metros>'+numero+')(?:\\s*(?:metros?|m)\\s*(?:e\\s*)?(?<centimetros>'+inteiro+')\\s*(?:centimetros?|cm)?\\b|\\s*(?:virgula|ponto|e)\\s*(?<decimal>'+inteiro+')\\b|\\s*(?:metros?|m)\\b)?';
    const patterns = [
      '\\baltura(?:\\s+(?:livre|maxima|do viaduto))?\\s*(?:(?:de|e|tem|mede|igual a)\\s*)*'+medida,
      '\\b(?:viaduto|passarela|ponte baixa)\\s+(?:(?:com|de|tem|mede|possui)\\s+)?'+medida,
      '\\b'+medida+'\\s*(?:de\\s+)?altura\\b'
    ];
    for (const pattern of patterns) {
      const match = normal.match(new RegExp(pattern,'i'));
      if (!match?.groups) continue;
      const {metros,centimetros,decimal} = match.groups;
      let valor = ler(metros);
      if (centimetros !== undefined) valor += ler(centimetros)/100;
      if (decimal !== undefined) {
        const d = ler(decimal);
        valor += d / (decimal.startsWith('0') || d >= 10 ? 100 : 10);
      }
      if (Number.isFinite(valor) && valor >= .1 && valor <= 30) return Math.round(valor*100)/100;
    }
    return null;
  }

  /** cadastro por voz — detectar pedagio por voz. */
  function detectarPedagioPorVoz(texto) {
    const s = normalizarTextoDeBusca(texto);
    return /\b(?:pedagios?|pedajios?|pedagio[s]?|pe de agio|pra[cç]a de cobranca|free[ -]?flow|portagem)\b/.test(s);
  }

  /** cadastro por voz — calcular tarifas por eixo. */
  function calcularTarifasPorEixo(valor) {
    if (valor == null || String(valor).trim() === '') return null;
    const numero = Number(String(valor).replace(',', '.'));
    if (!Number.isFinite(numero) || numero < 0 || Math.abs(numero*100-Math.round(numero*100)) > .000001) return null;
    const centavos = Math.round(numero * 100);
    if (!Number.isSafeInteger(centavos*9)) return null;
    return Object.fromEntries(Array.from({length:8}, (_,i)=>[String(i+2), centavos*(i+2)/100]));
  }

  /** cadastro por voz — atualizar tarifas por eixo. Elementos: #adminTollPerAxle. */
  function atualizarTarifasPorEixo(preencher = true) {
    const base = document.getElementById('adminTollPerAxle');
    const tarifas = calcularTarifasPorEixo(base.value);
    base.setCustomValidity(base.value !== '' && !tarifas ? 'Informe um valor válido com até duas casas decimais.' : '');
    for (let axle=2; axle<=9; axle++) {
      const field = document.getElementById('adminTollAxle'+axle);
      field.readOnly = Boolean(tarifas);
      if (tarifas && preencher) field.value = tarifas[String(axle)].toFixed(2);
    }
    // Ao apagar a tarifa fixa, os totais permanecem editáveis para revisão manual.
  }

  /** cadastro por voz — preencher formulario admin por texto. Elementos: #adminFuelName, #adminRecordType, #adminRoadName. */
  function preencherFormularioAdminPorTexto(transcript, target = 'road', autoDetect = false) {
    if (target === 'fuel') {
      transcript = transcript.replace(/\bposto\s+de\s+(?:gasolina|diesel|combust[ií]veis)\b/i, 'posto');
      const name = transcript.match(/\bposto(?:\s+de\s+combust[ií]vel)?\s+(?:(?:com\s+)?(?:o\s+)?nome|chamado|chamada|denominado|denominada)\s+(.+?)(?=\s+(?:(?:e\s+)?[ée]\s+)?(?:aqui|neste local|nesse local|neste ponto|nesse ponto|nessa localiza[cç][aã]o|nesta localiza[cç][aã]o)\b|[,.;]|$)/i)?.[1]
        || transcript.match(/\bposto(?:\s+de\s+combust[ií]vel)?\s+(.+?)(?=\s+(?:(?:e\s+)?[ée]\s+)?(?:aqui|neste local|nesse local|neste ponto|nesse ponto|nessa localiza[cç][aã]o|nesta localiza[cç][aã]o)\b|[,.;]|$)/i)?.[1];
      if (name) {
        const cleanedName = name.replace(/^(?:com\s+)?(?:o\s+)?nome\s+/i, '').replace(/^(?:chamado|chamada|denominado|denominada)\s+/i, '').trim();
        document.getElementById('adminFuelName').value = cleanedName.slice(0, 120);
      }
      return name ? 'Nome do posto preenchido.' : 'Não identifiquei o nome do posto; confira ou digite no campo.';
    }
    const normalized = transcript.toLocaleLowerCase('pt-BR');
    const typeRules = [
      [/\b(balan[cç]a(?:s)?(?:\s+fixa)?|posto(?:s)?\s+de\s+pesagem|pesagem\s+de\s+caminh[oõ]es)\b/, "weigh_station"],
      [/\b(base policial|posto policial|pol[ií]cia rodovi[aá]ria|posto da prf|base da prf|prf)\b/, 'police_base'],
      [/\b(ped[aá]gio|ped[aá]gios|pra[cç]a de ped[aá]gio)\b/, 'toll'],
      [/\b(restaurante|restaurantes)\b/, 'restaurant'],
      [/\b(lanchonete|lanchonetes)\b/, 'snack_bar'],
      [/\b(cabana|cabanas)\b/, 'cabana'],
      [/\b(concession[aá]ria|concession[aá]rias)\b/, 'dealership'],
      [/\b(borracharia|borracharias)\b/, 'tire_shop'],
      [/\b(autoel[eé]tric[oa]s?|autoel[eé]tricas?)\b/, 'auto_electrician'],
      [/\b(acess[oó]rios(?:\s+(?:para\s+)?caminh[aã]o|\s+automotivos?)?)\b/, 'truck_accessories'],
      [/\b(oficina(?:s)?(?:\s+(?:mec[aâ]nica(?:s)?|para\s+(?:caminh[aã]o|carreta(?:s)?)))?|mec[aâ]nica(?:s)?\s+(?:de|para)\s+(?:caminh[aã]o|carreta(?:s)?))\b/, 'truck_workshop'],
      [/\b(base(?:s)?\s+de\s+apoio(?:\s+da\s+rodovia)?|apoio\s+rodovi[aá]rio)\b/, 'road_support_base'],
      [/\bfazenda\b/, 'farm'],
      [/\b(?:armaz[eé]m|silo)\b/, 'warehouse'],
      [/\busina\b/, 'mill'],
      [/\bportaria\b/, 'truck_gate'],
      [/\b(estacionamento(?:s)?|pátio(?:s)? para caminhão|parada(?:s)? para caminhão)\b/, 'parking'],
      [/\b(radar|radar fixo)\b/, 'radar'],
      [/\b(lombada|quebra[- ]molas?)\b/, 'speed_bump'],
      [/\b(viaduto|passarela|ponte baixa)\b/, 'viaduto'],
      [/\b(serra|serras|trecho de serra|in[ií]cio da serra|in[ií]cio de serra|fim da serra|fim de serra)\b/, 'mountain_pass'],
      [/\b(in[ií]cio|come[cç]o)?\s*(?:da?\s+)?estrada\s+de\s+terra\b|\b(terra|estrada de ch[aã]o|sem pavimento|sem pavimenta[cç][aã]o|n[aã]o pavimentad[oa]|trecho de ch[aã]o)\b/, 'dirt'],
      [/\b(restri[cç][aã]o|proibido|proibi[cç][aã]o|limite de altura|limite de peso)\b/, 'restriction']
    ];
    const matchedType = detectarPedagioPorVoz(transcript) ? [null,'toll'] : /\b(?:viaduto|passarela|ponte baixa)\b/.test(normalized) ? [null,'viaduto'] : typeRules.find(([pattern]) => pattern.test(normalized));
    if (matchedType || autoDetect) document.getElementById('adminRecordType').value = matchedType?.[1] || '';
    atualizarCamposAdmin();

    const road = transcript.match(/\b(BR\s*[- ]?\s*\d{1,4}|MT\s*[- ]?\s*\d{1,4}|SP\s*[- ]?\s*\d{1,4})\b/i)?.[0];
    if (road) document.getElementById('adminRoadName').value = road.toUpperCase().replace(/\s+/g, '');
    const km = transcript.match(/\b(?:km|quil[oô]metro)\s*(\d{1,4}(?:[,.]\d{1,2})?)\b/i)?.[1];
    if (km) document.getElementById('adminKm').value = 'KM ' + km.replace(',', '.');
    const state = transcript.match(/\b(MT|MS|SP|GO|PR|SC|RS|MG|RJ|ES|BA|TO|PA|RO|AC|AM|RR|AP|MA|PI|CE|RN|PB|PE|AL|SE|DF)\b/i)?.[1];
    if (state) document.getElementById('adminState').value = state.toUpperCase();
    const city = transcript.match(/\b(?:em|perto de|pr[oó]ximo a|na cidade de)\s+([A-ZÀ-Ú][A-Za-zÀ-ÿ' -]{2,40}?)(?=\s+(?:no|na|pela|pela|sentido|com|de|do|da|BR|MT|SP|KM)\b|[,.;]|$)/i)?.[1]?.trim();
    if (city) document.getElementById('adminCity').value = city;

    const typeLabel = {weigh_station:'Balança fixa',truck_gate:'Portaria de carga ou descarga',viaduto: 'Viaduto', restriction: 'Restrição', dirt: 'Trecho sem pavimento', mountain_pass: 'Trecho de serra', radar: 'Radar fixo', speed_bump: 'Lombada', toll: 'Pedágio', police_base: 'Base policial', restaurant: 'Restaurante', snack_bar: 'Lanchonete', cabana: 'Cabana', dealership: 'Concessionária', tire_shop: 'Borracharia', truck_workshop: 'Oficina mecânica para carreta', auto_electrician: 'Autoelétrico', truck_accessories: 'Acessórios', road_support_base: 'Base de apoio da rodovia', parking: 'Estacionamento'}[document.getElementById('adminRecordType').value];
    const cleanedName = transcript.replace(/^(?:adicionar|cadastrar|registrar|tem|existe)\s+/i, '').trim();
    document.getElementById('adminName').value = (typeLabel ? typeLabel + ' — ' + cleanedName : cleanedName).slice(0, 120);
    document.getElementById('adminDescription').value = transcript.slice(0, 500);

    const num = '(\\d{1,2}(?:[,.]\\d{1,2})?)';
    const height = document.getElementById('adminRecordType').value === 'viaduto' ? extrairAlturaViadutoPorVoz(transcript) : null;
    const width = transcript.match(new RegExp('largura(?: livre)?(?: de)?\\s*' + num, 'i'))?.[1];
    if (height != null) document.getElementById('adminHeight').value = height.toFixed(2);
    if (width) document.getElementById('adminWidth').value = width.replace(',', '.');
    const radarSpeedWords = {dez:10, vinte:20, trinta:30, quarenta:40, cinquenta:50, sessenta:60, setenta:70, oitenta:80, noventa:90, cem:100};
    const radarSpeedPhrase = transcript.match(/\bradar(?:\s+fixo)?\s+(?:de\s+)?(\d{1,3}|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem)\b/i)?.[1];
    const spokenSpeed = transcript.match(/(?:limite(?:\s+de\s+velocidade)?|velocidade)(?:\s+de caminh[aã]o)?(?:\s+de)?\s*(\d{1,3})\s*(?:km\/h|quil[oô]metros? por hora)?/i)?.[1];
    const type = document.getElementById('adminRecordType').value;
    if (type === 'toll') {
      const preco = transcript.match(/(?:r\$\s*)?(\d{1,5}(?:[,.]\d{1,2})?)\s*(?:reais?|real)?\s*(?:por|a cada|cada)\s+eixo\b/i)?.[1];
      if (preco != null && calcularTarifasPorEixo(preco)) {
        document.getElementById('adminTollPerAxle').value = preco.replace(',', '.');
        atualizarTarifasPorEixo();
      }
    }
    const speed = type === 'radar'
      ? (radarSpeedPhrase ? (Number(radarSpeedPhrase) || radarSpeedWords[radarSpeedPhrase.toLocaleLowerCase('pt-BR')]) : spokenSpeed)
      : type === 'speed_bump' ? spokenSpeed : null;
    if (speed) document.getElementById(type === 'radar' ? 'adminRadarSpeedLimit' : 'adminSpeedBumpSpeed').value = speed;
    const maxHeight = transcript.match(/altura m[aá]xima(?: de)?\s*(\d{1,2}(?:[,.]\d{1,2})?)/i)?.[1];
    const maxWidth = transcript.match(/largura m[aá]xima(?: de)?\s*(\d{1,2}(?:[,.]\d{1,2})?)/i)?.[1];
    const maxLength = transcript.match(/comprimento m[aá]ximo(?: de)?\s*(\d{1,2}(?:[,.]\d{1,2})?)/i)?.[1];
    if (maxHeight) document.getElementById('adminMaxHeight').value = maxHeight.replace(',', '.');
    if (maxWidth) document.getElementById('adminMaxWidth').value = maxWidth.replace(',', '.');
    if (maxLength) document.getElementById('adminMaxLength').value = maxLength.replace(',', '.');
    const surface = /\b(asfalto|pavimentad[oa])\b/i.test(transcript) ? 'paved' : /\b(terra|ch[aã]o|sem pavimento|sem pavimenta[cç][aã]o|n[aã]o pavimentad[oa])\b/i.test(transcript) ? 'unpaved' : '';
    if (surface) document.getElementById('adminSurface').value = surface;
    const inicioTrecho = /\b(?:in[ií]cio|come[cç]o|come[cç]ando)\b/i.test(transcript);
    let restrictedAxles = null;
    if (type === 'restriction') {
      const axleWords = {dois:2, duas:2, tres:3, três:3, quatro:4, cinco:5, seis:6, sete:7, oito:8, nove:9, dez:10};
      const axleMatch = normalized.match(/\b(\d{1,2}|dois|duas|tres|três|quatro|cinco|seis|sete|oito|nove|dez)\s+eixos?\b/i);
      if (axleMatch) {
        restrictedAxles = Number(axleMatch[1]) || axleWords[axleMatch[1].toLocaleLowerCase('pt-BR')] || null;
        if (restrictedAxles != null) document.getElementById('adminRestrictedAxles').value = String(restrictedAxles);
      }
      if (/\bcarretas?|cavalo mec[aâ]nico|combina[cç][aã]o articulada\b/i.test(normalized)) {
        document.getElementById('adminRestrictedVehicle').value = 'articulated';
      } else if (/\bcaminh[aã]o(?:s)? r[ií]gido(?:s)?\b/i.test(normalized)) {
        document.getElementById('adminRestrictedVehicle').value = 'rigid';
      }
    }
    if (inicioTrecho && type === 'dirt') {
      document.getElementById('adminName').value = 'Início do trecho sem pavimento';
    } else if (inicioTrecho && type === 'restriction') {
      document.getElementById('adminName').value = restrictedAxles
        ? 'Início da restrição para carreta — ' + restrictedAxles + ' eixos'
        : 'Início da restrição para carreta';
    }
    if (!type) return 'Não identifiquei o tipo de ponto. Selecione o tipo antes de salvar.';
    if (type === 'toll') return 'Pedágio identificado. Confira as tarifas antes de salvar.';
    return type === 'viaduto' ? (height != null ? 'Altura reconhecida: '+height.toFixed(2).replace('.', ',')+' m. Confira a medida na sinalização.' : 'Não identifiquei a altura. Informe a medida antes de salvar.') : 'Campos sugeridos a partir da fala. Confira tipo, medidas e descrição.';
  }

  /** cadastro por voz — atualizar campos admin. Operações: atualiza o conteúdo da tela. Elementos: #adminRecordType, #adminViaductFields, #adminTollFields. */
  function atualizarCamposAdmin() {
    const type = document.getElementById('adminRecordType').value;
    const portaria = type === 'truck_gate' || !!tiposEstabelecimento[type];
    document.getElementById('adminRoadForm').classList.toggle('gate-form',portaria);
    document.getElementById('adminRoadSectionTitle').textContent = portaria ? (tiposEstabelecimento[type] || 'Portaria de carga ou descarga') : 'Cadastro de rodovia';
    document.querySelector('#adminPointLocation > label').textContent = portaria ? 'Onde fica a entrada de caminhões?' : 'Localização no mapa';
    document.getElementById('adminViaductFields').hidden = type !== 'viaduto';
    document.getElementById('adminTollFields').hidden = type !== 'toll';
    if (type === 'toll') atualizarTarifasPorEixo(false);
    document.getElementById('adminRestrictionFields').hidden = type !== 'restriction';
    document.getElementById('adminRadarFields').hidden = type !== 'radar';
    document.getElementById('adminWeighFields').hidden = type !== 'weigh_station';
    document.getElementById('adminSpeedBumpFields').hidden = type !== 'speed_bump';
    const isSegmentType = ['dirt', 'mountain_pass'].includes(type);
    document.getElementById('adminEndPointGroup').hidden = !isSegmentType && type !== 'restriction';
    const endPointLabel = document.getElementById('adminEndPointLabel');
    if (endPointLabel) endPointLabel.textContent = type === 'restriction' ? 'Fim da restrição (opcional)' : type === 'mountain_pass' ? 'Fim da serra' : 'Fim do trecho sem pavimento';
    const nameInput = document.getElementById('adminName');
    const namePlaceholders = {farm:'Nome da fazenda',warehouse:'Nome do armazém ou silo',mill:'Nome da usina',truck_gate:'Empresa e entrada de caminhões',weigh_station:"Ex.: Balança fixa na BR-163",viaduto:'Ex.: Viaduto sobre a BR-163', restriction:'Ex.: Restrição de tráfego para carretas', dirt:'Ex.: Início de trecho sem pavimento', mountain_pass:'Ex.: Início da serra na rodovia', radar:'Ex.: Radar fixo na BR-163', speed_bump:'Ex.: Lombada na rodovia', toll:'Ex.: Praça de pedágio', police_base:'Ex.: Base da Polícia Rodoviária Federal', restaurant:'Ex.: Restaurante para caminhoneiros', snack_bar:'Ex.: Lanchonete na rodovia', cabana:'Ex.: Cabana ou hospedagem', dealership:'Ex.: Concessionária de caminhões', tire_shop:'Ex.: Borracharia para carretas', truck_workshop:'Ex.: Oficina mecânica para carreta', auto_electrician:'Ex.: Autoelétrico para caminhões', truck_accessories:'Ex.: Loja de acessórios para caminhões', road_support_base:'Ex.: Base de apoio na rodovia', parking:'Ex.: Estacionamento para caminhões'};
    if (nameInput) nameInput.placeholder = namePlaceholders[type] || 'Nome ou descrição do ponto';
    document.getElementById('adminRadarSpeedLimit').required = type === 'radar';
    document.getElementById('adminRadarPrf').hidden = true;
    document.getElementById('adminSpeedBumpSpeed').required = false;
    document.getElementById('adminMaxHeight').required = false;
    document.getElementById('adminMaxWidth').required = false;
    document.getElementById('adminMaxLength').required = false;
    document.getElementById('adminHeight').required = type === 'viaduto';
    document.getElementById('adminWidth').required = false;
    document.getElementById('adminEndLat').required = isSegmentType;
    document.getElementById('adminEndLng').required = isSegmentType;
    atualizarAcoesRascunhoTrecho();
  }

  const CAMPOS_RASCUNHO_TRECHO = [
    'adminName','adminRoadName','adminKm','adminCity','adminState','adminLat','adminLng',
    'adminEndLat','adminEndLng','adminEndCity','adminEndState','adminDescription','adminSource','adminSurface'
  ];
  const CAMPOS_RASCUNHO_RESTRICAO = [
    ...CAMPOS_RASCUNHO_TRECHO,'adminRestrictedVehicle','adminRestrictedAxles','adminRestrictedWeight',
    'adminRestrictionEndKm','adminMaxHeight','adminMaxWidth','adminMaxLength',
    'adminBlockedStart','adminBlockedEnd','adminValidFrom','adminValidUntil'
  ];
  let rascunhoTrechoCarregado = null;

  