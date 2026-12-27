/* Catálogo offline, referências de navegação e indicações moderadas. */
window.empresasGPS = (() => {
  const dialog = document.createElement('dialog');
  dialog.id = 'empresasGPSDialog';
  dialog.setAttribute('aria-label','Empresas e portarias');
  document.body.append(dialog);
  const norm = normalizarTextoDeBusca;
  const admin = () => ['admin','master'].includes(currentAdminRole);
  const fila = () => db.collection('truck_gate_suggestions');
  const dentro = p => p && p.lat >= -34 && p.lat <= 6 && p.lng >= -74 && p.lng <= -28;
  let cache, mapa, pagina = 0, destinoEmpresa=null, chegadaAtiva=null, avisoChegada=null;
  const rota=globalThis.PortariaRotaGPS;
  const portariasConferidas=new Map();
  function catalogo() {
    return cache ??= fetch('./dados/empresas.json?v=102').then(r => {
      if (!r.ok) throw Error();
      return r.json();
    }).catch(() => { cache = null; return []; });
  }
  function registros(base) {
    const unidades = new Map(base.map(e => [e.id,e]));
    for (const row of [...roadsidePlaceRows,...portariasConferidas.values()]) {
      const p = restrictionCoordinates(row);
      if (row.record_type !== 'truck_gate' || row.verification_status !== 'verified' || !p || !row.id) continue;
      const id = unidades.has(row.company_id) ? row.company_id : 'gate-'+row.id;
      unidades.set(id,{...unidades.get(id),id,nome:row.name,cidade:row.city,uf:row.state_code,
        unidade:unidades.get(id)?.unidade || row.description || 'Portaria',gate:row.id,p});
    }
    return [...unidades.values()];
  }
  // Só a publicação verificada de uma portaria, vinculada ao ID exato da unidade,
  // encerra os convites coletivos. Nunca decide por nome parecido ou proximidade.
  function linhaVerificada(row,id) {
    return row?.company_id===id && row.record_type==='truck_gate' &&
      row.verification_status==='verified' && row.id && rota.ponto(restrictionCoordinates(row));
  }
  function comPortaria(e,row) {
    return {...e,nome:row.name||e.nome,cidade:row.city||e.cidade,uf:row.state_code||e.uf,
      gate:row.id,p:rota.ponto(restrictionCoordinates(row))};
  }
  function portariaLocal(e) {
    if(e.gate&&rota.ponto(e.p)) return e;
    const row=portariasConferidas.get(e.id)||roadsidePlaceRows.find(r=>linhaVerificada(r,e.id));
    return row&&linhaVerificada(row,e.id)?comPortaria(e,row):null;
  }
  // Consulta apenas o catálogo público da empresa, sem enviar localização do motorista
  // nem acessar a fila privada. Offline, erro ou resposta incompleta => não convidar.
  async function statusPortaria(e) {
    const local=portariaLocal(e);
    if(local) return {conhecido:true,portaria:local};
    if(!navigator.onLine||!db||!/^gps-\d{3}$/.test(e.id)) return {conhecido:false};
    let timer;
    try {
      const snap=await Promise.race([
        db.collection('road_restrictions').where('company_id','==',e.id).limit(30).get({source:'server'}),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timeout')),8000);})
      ]);
      if(snap.metadata?.fromCache||!Array.isArray(snap.docs)) return {conhecido:false};
      const rows=snap.docs.map(doc=>({...doc.data(),id:doc.id}));
      const row=rows.find(r=>linhaVerificada(r,e.id));
      if(row) {portariasConferidas.set(e.id,row);return {conhecido:true,portaria:comPortaria(e,row)};}
      return {conhecido:rows.length<30,portaria:null};
    } catch {return {conhecido:false};}
    finally {clearTimeout(timer);}
  }
  function titulo(e) { return [e.nome,e.cidade,e.uf,e.unidade].filter(Boolean).join(' · '); }
  // A lista de novos locais é consultável, mas sugestões aguardam autorização da regra ativa.
  function podeSugerir(e) { return /^gps-0(0[1-9]|[1-4][0-9]|5[01])$/.test(e.id) || /^gate-[A-Za-z0-9_-]{1,128}$/.test(e.id); }
  function filtrar(rows,q) {
    // Siglas de estado devem corresponder à UF inteira. Aceita plurais e nomes por extenso.
    const termos=norm(q).replace(/\bmato grosso do sul\b/g,'ms').replace(/\bmato grosso\b/g,'mt')
      .replace(/\bgoias\b/g,'go').replace(/\bsao paulo\b/g,'sp')
      .replace(/\barmazens\b/g,'armazem').replace(/\b(fazenda|silo|usina|transportadora)s\b/g,'$1')
      .split(/[^a-z0-9]+/).filter(Boolean);
    return rows.filter(e => {
      const texto=norm(titulo(e)+' '+(e.referencia||''));
      return termos.every(t => ['sp','ms','mt','go'].includes(t) ? norm(e.uf)===t : texto.includes(t));
    });
  }
  function el(parent,tag,label='',cls='') {
    const x=document.createElement(tag);
    x.textContent=label; x.className=cls; parent.append(x); return x;
  }
  function botao(parent,label,acao,cls) {
    const b=el(parent,'button',label,cls); b.type='button'; b.onclick=acao; return b;
  }
  function limpar() { pagina++; mapa?.remove(); mapa=null; dialog.replaceChildren(); }
  dialog.onclose=limpar;
  function tela(label) {
    limpar();
    const h=el(dialog,'header');
    el(h,'strong',label);
    botao(h,'Fechar',()=>dialog.close());
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    return pagina;
  }
  // A ficha permite escolher a referência; nunca geocodifica ou calcula rota automaticamente.
  async function sugerir(lista,campo,q,signal) {
    const rows=registros(await catalogo());
    if (signal.aborted || campo.value.trim()!==q || norm(q).length<2) return;
    const prioridade=e=>{
      const base=prioridadeDaSugestao(q,{name:e.nome,detail:titulo(e),regiaoBusca:e.cidade+' '+e.uf});
      // Nome + cidade: um termo identificável no nome não deve perder para um
      // ponto que só corresponde a termos vagos da descrição.
      const tokens=norm(q).split(/[^a-z0-9]+/).filter(Boolean);
      const nome=norm(e.nome).split(/[^a-z0-9]+/);
      const regiao=norm(e.cidade+' '+e.uf).split(/[^a-z0-9]+/);
      if(tokens.some(t=>t.length>=4&&nome.includes(t))&&tokens.every(t=>nome.includes(t)||regiao.includes(t))) return Math.min(base,2);
      return base;
    };
    for (const e of filtrar(rows,q).filter(e=>!e.gate).sort((a,b)=>prioridade(a)-prioridade(b)).slice(0,4)) {
      const b=botao(lista,titulo(e)+(rota.cadastrado(e)?' • Navegar por referência':' • Consultar ficha'),()=>{
        lista.classList.remove('open'); ficha(e);
      },'suggestion-item');
      b.setAttribute('role','option');
      inserirSugestaoOrdenada(lista,b,prioridade(e));
      lista.classList.add('open');
    }
  }
  async function abrir() {
    dismissMainMenu();
    if (document.body.classList.contains('navigation-mode')) return aviso('Estacione e encerre a navegação primeiro.','warn');
    const v=tela('Empresas e portarias');
    const input=el(dialog,'input'); input.type='search'; input.placeholder='Empresa, cidade, UF ou atividade';
    input.setAttribute('aria-label',input.placeholder);
    if (admin()) botao(dialog,'Revisar indicações',revisar);
    const box=el(dialog,'div'), base=await catalogo();
    if (v!==pagina) return;
    if (!base.length) el(dialog,'p','Catálogo indisponível. Reconecte e abra novamente.','notice');
    const rows=registros(base);
    input.oninput=()=>{
      box.replaceChildren();
      const items=filtrar(rows,input.value);
      el(box,'p',items.length+' unidades encontradas');
      // Renderização em lotes para que o catálogo possa crescer sem travar a tela.
      function lote(inicio) {
        for (const e of items.slice(inicio,inicio+25)) botao(box,titulo(e)+(e.gate?' • Portaria verificada':rota.cadastrado(e)?' • Localização disponível':' • Entrada pendente'),()=>ficha(e));
        if (items.length>inicio+25) {
          const mais=botao(box,'Mostrar mais unidades',()=>{mais.remove(); lote(inicio+25);});
        }
      }
      lote(0);
    };
    input.oninput();
  }
  function ficha(e) {
    if (document.body.classList.contains('navigation-mode')) return aviso('Encerre a navegação primeiro.','warn');
    e=portariaLocal(e)||e;
    tela(e.nome);
    el(dialog,'p',titulo(e));
    if (e.referencia) el(dialog,'p',e.referencia);
    if (e.fonte) {
      const link=el(dialog,'a','Consultar fonte externa ↗'); link.href=e.fonte; link.target='_blank'; link.rel='noopener noreferrer';
    }
    if(e.acesso_viario?.aviso && /^https:\/\//.test(e.acesso_viario.fonte||'')) {
      el(dialog,'p',e.acesso_viario.aviso,'notice');
      const link=el(dialog,'a','Comunicado da concessionária ↗');link.href=e.acesso_viario.fonte;link.target='_blank';link.rel='noopener noreferrer';
    }
    globalThis.prePerfisGPS?.montar(dialog,e,{expandido:true});
    const p=rota.cadastrado(e);
    if(e.gate && p) {
      el(dialog,'p','Portaria de caminhões verificada. Não haverá pedido automático de confirmação.');
      botao(dialog,'Usar portaria verificada',()=>usarDestino(e,p),'primary');
    }
    else {
      el(dialog,'p','A localização da unidade pode servir de destino provisório. Não confirma a entrada de caminhões nem autoriza acesso. Confira a sinalização e a orientação da empresa.','notice');
      if(p) {
        el(dialog,'p',e.localizacao_referencia.descricao || 'Localização de referência');
        const link=el(dialog,'a','Fonte da localização ↗'); link.href=e.localizacao_referencia.fonte; link.target='_blank'; link.rel='noopener noreferrer';
        botao(dialog,'Usar localização da unidade',()=>confirmarReferencia(e,p,titulo(e)),'primary');
      }
      botao(dialog,'Pesquisar localização no mapa',()=>buscarReferencia(e));
    }
    botao(dialog,e.gate?'Corrigir entrada de caminhões':'Indicar entrada de caminhões',()=>editar(e));
    if(!podeSugerir(e)) el(dialog,'p','A indicação pode ser salva neste aparelho. Envio para revisão ainda aguardando habilitação.','notice');
    botao(dialog,'Voltar à lista',abrir);
  }
  function usarDestino(e,p) {
    if(document.body.classList.contains('navigation-mode')||!rota.ponto(p)) return;
    dialog.close();
    const campo=document.getElementById('destinationInput');
    clearTimeout(suggestionTimer); suggestionController?.abort();
    const label=titulo(e)+(e.gate?'':' · referência (entrada não confirmada)');
    selectedFixedRouteDestination=null;
    selectedRoutePointCoordinates.set(campo.id,p);
    campo.value=label;
    destinoEmpresa=e.gate?null:{e:{...e,p},label,p,anterior:currentRoute};
    document.getElementById('destinationSuggestions').classList.remove('open');
    sincronizarBotaoLimparCampo(campo);
    expandirBuscaDeRota();
    void mostrarDestinoPesquisa({name:label,value:label,coordinates:p},campo);
  }
  function confirmarReferencia(e,p,nome) {
    const v=tela('Conferir destino provisório');
    el(dialog,'p',titulo(e));
    el(dialog,'p',nome+' · '+p[0].toFixed(6)+', '+p[1].toFixed(6));
    const box=el(dialog,'div','','gateMap');
    if(typeof L!=='undefined') {
      mapa=L.map(box).setView(p,16);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(mapa);
      L.circleMarker(p,{color:'#164ac0',radius:10}).addTo(mapa);
    } else box.remove();
    el(dialog,'p','Este é um ponto de referência, não uma portaria confirmada. Só prossiga se corresponder à unidade e confirme a entrada adequada para o caminhão.','notice');
    const usar=botao(dialog,'Confirmar destino para rota',async()=>{
      if(v!==pagina) return;
      usar.disabled=true;
      const st=await statusPortaria(e);
      if(v!==pagina) return;
      if(st.portaria) {ficha(st.portaria);aviso('Esta unidade já tem portaria verificada. Confira a entrada oficial.','ok');}
      else usarDestino(e,p);
    },'primary');
    botao(dialog,'Voltar',()=>ficha(e));
  }
  async function buscarReferencia(e) {
    const v=tela('Localizar unidade');
    el(dialog,'p',titulo(e));
    el(dialog,'p','Confira a unidade no mapa antes de usar. O centro da cidade não é um destino da empresa.','notice');
    const box=el(dialog,'div','Buscando locais no OpenStreetMap…');
    const manual=el(dialog,'input'); manual.type='text'; manual.placeholder='Latitude, longitude fornecidas pela empresa'; manual.setAttribute('aria-label',manual.placeholder);
    const msg=el(dialog,'p','','notice');
    botao(dialog,'Conferir coordenadas informadas',()=>{
      const parts=manual.value.split(',').map(x=>x.trim());
      const p=parts.length===2&&parts.every(Boolean)?rota.ponto(parts.map(Number)):null;
      if(!p) return msg.textContent='Informe duas coordenadas válidas dentro do Brasil.';
      confirmarReferencia(e,p,'Coordenadas informadas por você');
    });
    botao(dialog,'Voltar',()=>ficha(e));
    if(!navigator.onLine) { box.textContent='Sem conexão. Você pode informar coordenadas recebidas da empresa.';return; }
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try {
      const nome=/^fazenda /i.test(e.unidade)?e.unidade:e.nome;
      const q=[nome,e.cidade,e.uf,'Brasil'].join(', ');
      const params=new URLSearchParams({q,lang:'pt',countrycode:'BR',limit:'10'});
      const res=await fetch('https://photon.komoot.io/api/?'+params.toString(),{signal:controller.signal});
      if(!res.ok) throw Error();
      const dados=await res.json();
      if(v!==pagina) return;
      const locais=rota.candidatos(dados.features,e);
      box.textContent=locais.length?'Selecione o estabelecimento correto:':'Nenhum estabelecimento compatível encontrado. Informe as coordenadas da unidade.';
      for(const local of locais) botao(box,local.nome+' · '+local.detalhe,()=>confirmarReferencia(e,local.p,local.nome+' · OpenStreetMap'));
    } catch { if(v===pagina) box.textContent='Busca indisponível. Confira a conexão ou informe coordenadas.'; }
    finally {clearTimeout(timer);}
  }
  function precisaRecalcular(route) {
    const d=destinoEmpresa;
    return Boolean(d && document.getElementById('destinationInput').value.trim()===d.label && route===d.anterior);
  }
  function encerrarChegada() {
    chegadaAtiva=null; avisoChegada?.remove(); avisoChegada=null;
  }
  function iniciarChegada(route) {
    encerrarChegada();
    const d=destinoEmpresa, campo=document.getElementById('destinationInput');
    const p=rota.ponto(selectedRoutePointCoordinates.get('destinationInput')),fim=rota.fimRota(route);
    if(!d||campo.value.trim()!==d.label||!p||rota.distancia(p,d.p)>2) return;
    const status=document.getElementById('navigationTitle');
    if(status) status.textContent='Destino provisório · entrada não confirmada';
    // O último trecho calculado pode terminar antes da sede; nunca identifica automaticamente uma portaria.
    if(portariaLocal(d.e)||lerRascunho(d.e)||!fim||rota.distancia(fim,d.p)>1000) return;
    chegadaAtiva={...d,fim,tracker:rota.rastrear(fim),verificando:false,validade:0,convidar:false};
  }
  function observarChegada(posicao) {
    const a=chegadaAtiva;
    if(!a) return;
    if(portariaLocal(a.e)) {encerrarChegada();return;}
    if(document.hidden||!document.body.classList.contains('navigation-mode')||
       document.getElementById('destinationInput').value.trim()!==a.label) {
      a.tracker.reset(); avisoChegada?.remove(); avisoChegada=null; return;
    }
    const fim=rota.fimRota(currentRoute);
    if(!fim||rota.distancia(fim,a.p)>1000) {encerrarChegada();return;}
    if(rota.distancia(fim,a.fim)>20){a.fim=fim;a.tracker=rota.rastrear(fim);}
    if(!a.tracker.observar(posicao)) {avisoChegada?.remove();avisoChegada=null;return;}
    if(a.validade<=Date.now()) {
      avisoChegada?.remove();avisoChegada=null;
      if(!a.verificando) {
        a.verificando=true;
        void statusPortaria(a.e).then(st=>{
          if(chegadaAtiva!==a) return;
          a.verificando=false;
          if(st.portaria) {encerrarChegada();return;}
          a.convidar=st.conhecido&&!st.portaria;
          a.validade=Date.now()+30000;
          if(a.convidar) exibirConvite(a);
        });
      }
      return;
    }
    if(a.convidar) exibirConvite(a);
  }
  function exibirConvite(a) {
    if(avisoChegada||chegadaAtiva!==a||!a.tracker.chegada()||document.hidden||
      !document.body.classList.contains('navigation-mode')||portariaLocal(a.e)||
      document.getElementById('destinationInput').value.trim()!==a.label) return;
    const hud=document.getElementById('navigationHud');
    if(!hud) return;
    avisoChegada=botao(hud,'Chegou ao destino? Confirmar portaria (estacionado)',async()=>{
      const bot=avisoChegada;
      if(chegadaAtiva!==a||!a.tracker.chegada()||document.hidden||!document.body.classList.contains('navigation-mode')) {
        avisoChegada?.remove();avisoChegada=null;return;
      }
      bot.disabled=true;
      // Reconfere imediatamente antes de apresentar o formulário: outro motorista
      // pode ter contribuído e a equipe já publicado a portaria.
      const st=await statusPortaria(a.e);
      if(chegadaAtiva!==a||avisoChegada!==bot) return;
      const local=a.tracker.chegada();
      if(st.portaria) {encerrarChegada();aviso('Portaria já confirmada no catálogo. Obrigado!','ok');return;}
      if(!st.conhecido||!local||document.hidden||!document.body.classList.contains('navigation-mode')||
        document.getElementById('destinationInput').value.trim()!==a.label) {
        avisoChegada?.remove();avisoChegada=null;a.validade=0;return;
      }
      bot.disabled=false;
      if(!window.confirm('Confirma que está estacionado? Encerre a navegação para conferir a portaria.')) return;
      encerrarViagem(true);
      perguntarChegada(a.e,local);
    },'gps-gate-arrival btn secondary');
  }
  function perguntarChegada(e,local) {
    tela('Confirmação da portaria');
    el(dialog,'p',titulo(e));
    el(dialog,'p','O ponto onde você parou é a entrada correta de caminhões?');
    botao(dialog,'Sim, usar GPS da chegada',()=>editar(e,null,local),'primary');
    botao(dialog,'Não, marcar a portaria no mapa',()=>editar(e));
    botao(dialog,'Agora não',()=>dialog.close());
  }
  // Rascunhos explícitos ficam apenas no aparelho; não são publicados nem enviados automaticamente.
  const chaveRascunho=e=>'gpsGateDraft:v1:'+e.id;
  function lerRascunho(e) {
    try {return rota.ponto(JSON.parse(localStorage.getItem(chaveRascunho(e))||'null'));} catch{return null;}
  }
  // O mapa só é criado ao abrir uma indicação. O GPS só é pedido por toque.
  function editar(e,doc=null,inicial=null) {
    if(document.body.classList.contains('navigation-mode')) return aviso('Estacione e encerre a navegação primeiro.','warn');
    if(!doc&&!e.gate&&portariaLocal(e)) return ficha(portariaLocal(e));
    const v=tela(doc?'Conferir indicação':'Indicar portaria');
    el(dialog,'p',titulo(e));
    const podeEnviar=podeSugerir(e)&&Boolean(currentUser);
    if(!doc&&!podeEnviar) el(dialog,'p',podeSugerir(e)?'Entre na conta para enviar. É possível salvar uma indicação apenas neste aparelho.':'Envio ainda não habilitado para esta unidade. Você pode salvar a indicação apenas neste aparelho.','notice');
    const original=doc?.data().location;
    const inicialValido=doc?null:rota.ponto(inicial)||lerRascunho(e);
    const baseP=rota.ponto(e.p)||rota.cadastrado(e);
    let ponto=original ? {lat:original.latitude,lng:original.longitude} : inicialValido?{lat:inicialValido[0],lng:inicialValido[1]}:null;
    const box=el(dialog,'div','','gateMap');
    const status=el(dialog,'p','','notice'); status.setAttribute('role','status');
    const msg=el(dialog,'p');
    let marker;
    function marcar(p) {
      if (pagina!==v || !dentro(p)) return;
      ponto={lat:p.lat,lng:p.lng};
      marker?.remove();
      if(mapa) marker=L.circleMarker(ponto,{color:'#922217',fillOpacity:.85,radius:9}).addTo(mapa);
      status.textContent='Entrada indicada em '+p.lat.toFixed(6)+', '+p.lng.toFixed(6);
    }
    if (typeof L!=='undefined') {
      mapa=L.map(box).setView(ponto||baseP||[-15.6,-56.1],ponto||baseP?17:7);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(mapa);
      if (baseP) L.circleMarker(baseP,{color:'#164ac0',radius:12}).addTo(mapa);
      if (ponto) marcar(ponto);
      if (!doc) mapa.on('click',ev=>marcar(ev.latlng));
    } else { box.remove(); el(dialog,'p','Mapa indisponível. Reconecte para conferir o ponto.'); }
    if (baseP) el(dialog,'p',e.gate?'Azul indica a portaria atual. Vermelho indica a sugestão.':'Azul indica a referência da unidade. Vermelho indica a portaria sugerida.');
    if (doc) {
      if (currentAdminRole==='master') {
        if (mapa) botao(dialog,'Confirmar e publicar entrada',()=>decidir(doc,e,true,msg),'primary');
        botao(dialog,'Descartar indicação',()=>decidir(doc,e,false,msg));
      } else el(dialog,'p','A publicação depende da aprovação do master.');
      botao(dialog,'Voltar à fila',revisar); return;
    }
    el(dialog,'p','Com o caminhão parado, toque na entrada no mapa ou use o GPS na portaria. Ao enviar, a equipe administrativa receberá o ponto e o identificador da sua conta.');
    botao(dialog,'Usar GPS atual',()=>{
      if(!navigator.geolocation) return status.textContent='GPS indisponível.';
      navigator.geolocation.getCurrentPosition(({coords:c})=>{
        if (pagina!==v) return;
        const p={lat:c.latitude,lng:c.longitude};
        if(!dentro(p)) return status.textContent='Escolha uma entrada no Brasil.';
        marcar(p); mapa?.setView(p,18);
        status.textContent+=' • precisão aproximada de '+Math.round(c.accuracy)+' m';
      },()=>status.textContent='Não foi possível obter o GPS. Marque no mapa.',{enableHighAccuracy:true,timeout:12000});
    });
    botao(dialog,'Salvar indicação neste aparelho',()=>{
      if(!ponto) return msg.textContent='Marque a portaria primeiro.';
      try {localStorage.setItem(chaveRascunho(e),JSON.stringify([ponto.lat,ponto.lng]));msg.textContent='Indicação salva apenas neste aparelho. Nenhum dado foi enviado.';}
      catch {msg.textContent='Não foi possível salvar neste aparelho.';}
    });
    if(lerRascunho(e)) botao(dialog,'Apagar indicação salva neste aparelho',()=>{
      try {localStorage.removeItem(chaveRascunho(e));msg.textContent='Rascunho local apagado.';} catch {msg.textContent='Não foi possível apagar o rascunho.';}
    });
    if(!podeEnviar) {
      if(podeSugerir(e)&&!currentUser) botao(dialog,'Entrar na conta',()=>{dialog.close();abrirPainel('accountPanel');});
      botao(dialog,'Voltar',()=>ficha(e));return;
    }
    const enviar=botao(dialog,'Enviar para revisão',async()=>{
      if(!podeSugerir(e)) return msg.textContent='Envio ainda não habilitado.';
      if(!ponto) return msg.textContent='Marque a portaria primeiro.';
      if(!db||!currentUser||!navigator.onLine) return msg.textContent='Conecte-se e entre na conta para enviar.';
      const uid=currentUser.uid;
      enviar.disabled=true;
      try {
        if(!e.gate) {
          const st=await statusPortaria(e);
          if(st.portaria) {msg.textContent='Esta portaria já foi confirmada. Reabra a ficha para consultar ou corrigir.';enviar.disabled=false;return;}
          if(!st.conhecido) {msg.textContent='Não foi possível confirmar o status da portaria. Salve a indicação neste aparelho.';enviar.disabled=false;return;}
        }
        if(pagina!==v||currentUser?.uid!==uid) return;
        const ref=fila().doc(e.id+'_'+uid);
        await ref.set({author:uid,target:e.id,location:new firebase.firestore.GeoPoint(ponto.lat,ponto.lng),created_at:firebase.firestore.FieldValue.serverTimestamp()});
        msg.textContent='Enviada para análise. A rota permanece igual.';
        try {localStorage.removeItem(chaveRascunho(e));} catch {}
      } catch { msg.textContent='Envio não confirmado. Pode haver uma indicação pendente ou falta de permissão.'; enviar.disabled=false; }
    },'primary');
    botao(dialog,'Voltar',()=>ficha(e));
  }
  async function revisar() {
    if(!admin()||!db) return;
    const v=tela('Indicações pendentes');
    botao(dialog,'Voltar às empresas',abrir);
    const box=el(dialog,'div','Carregando…');
    try {
      const [base,snap]=await Promise.all([catalogo(),fila().orderBy('created_at').limit(30).get({source:'server'})]);
      if(pagina!==v) return;
      const rows=registros(base);
      box.textContent=snap.empty?'Nenhuma indicação pendente.':'';
      for(const doc of snap.docs) {
        const e=rows.find(r=>r.id===doc.data().target);
        if(e) botao(box,titulo(e),()=>editar(e,doc));
        else if(currentAdminRole==='master') botao(box,'Descartar referência desconhecida • '+doc.data().target,()=>decidir(doc,null,false,box));
      }
    } catch { box.textContent='Fila indisponível. Confira a conexão e as permissões.'; }
  }
  // A transação evita publicar uma indicação já descartada ou substituir uma portaria alterada.
  async function decidir(doc,e,publicar,msg) {
    if(currentAdminRole!=='master'||!confirm(publicar?'Conferiu que esta é a entrada de caminhões? Publicar no GPS Seguro?':'Descartar esta indicação?')) return;
    try {
      const id=e?.gate || 'empresa-'+e?.id;
      const ref=db.collection('road_restrictions').doc(id);
      const row=await db.runTransaction(async tx=>{
        const atual=await tx.get(doc.ref);
        if(!atual.exists || !atual.data().created_at.isEqual(doc.data().created_at)) throw Error();
        let data;
        if(publicar) {
          const anterior=await tx.get(ref);
          const stamp=firebase.firestore.FieldValue.serverTimestamp();
          const location=atual.data().location;
          if(e.gate) {
            const a=anterior.data();
            if(a?.record_type!=='truck_gate'||a.name!==e.nome||a.verification_status!=='verified'||!a.location.isEqual(new firebase.firestore.GeoPoint(...e.p))) throw Error();
            tx.update(ref,{location,updated_at:stamp});
            data={...a,location};
          } else {
            if(anterior.exists) throw Error();
            data={company_id:e.id,record_type:'truck_gate',name:e.nome,city:e.cidade,state_code:e.uf,description:e.unidade,location,verification_status:'verified',created_by:currentUser.uid,created_at:stamp,updated_at:stamp};
            tx.set(ref,data);
          }
        }
        tx.delete(doc.ref);
        return data;
      });
      if(row) { try { localStorage.removeItem('gpsPublicRoadCatalog:v1:road_restrictions'); } catch {} }
      if(row) roadsidePlaceRows=[...roadsidePlaceRows.filter(r=>r.id!==id),{...row,id}];
      if(dialog.open) await revisar();
    } catch { msg.textContent='Revisão não concluída. Atualize os dados e confira a portaria.'; }
  }
  return {abrir,sugerir,precisaRecalcular,iniciarChegada,observarChegada,encerrarChegada};
})();
