/* Catálogo consultável offline. As indicações ficam fora da busca até a revisão. */
window.empresasGPS = (() => {
  const dialog = document.createElement('dialog');
  dialog.id = 'empresasGPSDialog';
  dialog.setAttribute('aria-label','Empresas e portarias');
  document.body.append(dialog);
  const norm = normalizarTextoDeBusca;
  const admin = () => ['admin','master'].includes(currentAdminRole);
  const fila = () => db.collection('truck_gate_suggestions');
  const dentro = p => p && p.lat >= -34 && p.lat <= 6 && p.lng >= -74 && p.lng <= -28;
  let cache, mapa, pagina = 0;
  function catalogo() {
    return cache ??= fetch('./dados/empresas.json').then(r => {
      if (!r.ok) throw Error();
      return r.json();
    }).catch(() => { cache = null; return []; });
  }
  function registros(base) {
    const unidades = new Map(base.map(e => [e.id,e]));
    for (const row of roadsidePlaceRows) {
      const p = restrictionCoordinates(row);
      if (row.record_type !== 'truck_gate' || row.verification_status !== 'verified' || !p || !row.id) continue;
      const id = unidades.has(row.company_id) ? row.company_id : 'gate-'+row.id;
      unidades.set(id,{...unidades.get(id),id,nome:row.name,cidade:row.city,uf:row.state_code,
        unidade:unidades.get(id)?.unidade || row.description || 'Portaria',gate:row.id,p});
    }
    return [...unidades.values()];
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
  // A sugestão de empresa pendente não preenche o destino e não aciona geocodificação.
  async function sugerir(lista,campo,q,signal) {
    const rows=registros(await catalogo());
    if (signal.aborted || campo.value.trim()!==q || norm(q).length<2) return;
    for (const e of filtrar(rows,q).filter(e=>!e.gate).slice(0,4)) {
      const b=botao(lista,titulo(e)+(podeSugerir(e)?' • Consultar e indicar entrada':' • Consultar ficha'),()=>{
        lista.classList.remove('open'); ficha(e);
      },'suggestion-item');
      b.setAttribute('role','option');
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
        for (const e of items.slice(inicio,inicio+25)) botao(box,titulo(e)+(e.gate?' • Verificada':' • Entrada pendente'),()=>ficha(e));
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
    tela(e.nome);
    el(dialog,'p',titulo(e));
    if (e.referencia) el(dialog,'p',e.referencia);
    if (e.fonte) {
      const link=el(dialog,'a','Consultar fonte externa ↗'); link.href=e.fonte; link.target='_blank'; link.rel='noopener noreferrer';
    }
    globalThis.prePerfisGPS?.montar(dialog,e,{expandido:true});
    if (e.gate) botao(dialog,'Usar portaria verificada',()=>{
      dialog.close();
      const campo=document.getElementById('destinationInput');
      clearTimeout(suggestionTimer); suggestionController?.abort();
      selectedFixedRouteDestination=null;
      selectedRoutePointCoordinates.set(campo.id,e.p);
      campo.value=titulo(e);
      document.getElementById('destinationSuggestions').classList.remove('open');
      sincronizarBotaoLimparCampo(campo);
      void mostrarDestinoPesquisa({name:campo.value,value:campo.value,coordinates:e.p},campo);
    },'primary');
    else el(dialog,'p','Entrada de caminhões ainda não confirmada. A referência não serve para traçar rota.','notice');
    if(podeSugerir(e)) botao(dialog,e.gate?'Corrigir entrada de caminhões':'Indicar entrada de caminhões',()=>editar(e));
    else el(dialog,'p','Envio de sugestão de portaria ainda pendente de habilitação para esta unidade.','notice');
    botao(dialog,'Voltar à lista',abrir);
  }
  // O mapa só é criado ao abrir uma indicação. O GPS só é pedido por toque.
  function editar(e,doc=null) {
    if(!doc && !podeSugerir(e)) return ficha(e);
    const v=tela(doc?'Conferir indicação':'Indicar portaria');
    el(dialog,'p',titulo(e));
    if (!doc && !currentUser) {
      el(dialog,'p','Entre na sua conta para indicar uma portaria.','notice');
      botao(dialog,'Entrar',()=>{dialog.close();abrirPainel('accountPanel');}); return;
    }
    const original=doc?.data().location;
    let ponto=original ? {lat:original.latitude,lng:original.longitude} : null;
    const box=el(dialog,'div','','gateMap');
    const status=el(dialog,'p','','notice'); status.setAttribute('role','status');
    const msg=el(dialog,'p');
    let marker;
    function marcar(p) {
      if (pagina!==v || !dentro(p)) return;
      ponto={lat:p.lat,lng:p.lng};
      marker?.remove();
      marker=L.circleMarker(ponto,{color:'#922217',fillOpacity:.85,radius:9}).addTo(mapa);
      status.textContent='Entrada indicada em '+p.lat.toFixed(6)+', '+p.lng.toFixed(6);
    }
    if (typeof L!=='undefined') {
      mapa=L.map(box).setView(ponto||e.p||[-20.65,-49.85],ponto||e.p?17:7);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(mapa);
      if (e.p) L.circleMarker(e.p,{color:'#164ac0',radius:12}).addTo(mapa);
      if (doc) marcar(ponto);
      else mapa.on('click',ev=>marcar(ev.latlng));
    } else { box.remove(); el(dialog,'p','Mapa indisponível. Reconecte para conferir o ponto.'); }
    if (e.p) el(dialog,'p','Azul indica a portaria atual. Vermelho indica a sugestão.');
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
    const enviar=botao(dialog,'Enviar para revisão',async()=>{
      if(!ponto) return msg.textContent='Marque a portaria primeiro.';
      if(!db||!currentUser||!navigator.onLine) return msg.textContent='Conecte-se e entre na conta para enviar.';
      const uid=currentUser.uid;
      enviar.disabled=true;
      try {
        const ref=fila().doc(e.id+'_'+uid);
        await ref.set({author:uid,target:e.id,location:new firebase.firestore.GeoPoint(ponto.lat,ponto.lng),created_at:firebase.firestore.FieldValue.serverTimestamp()});
        msg.textContent='Enviada para análise. A rota permanece igual.';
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
  return {abrir,sugerir};
})();
