(() => {
  'use strict';
  const MAX_RADIUS_KM = 50;
  const MAX_TEXT = 280;
  const MAX_AUDIO_BYTES = 240 * 1024;
  const MAX_AUDIO_SECONDS = 20;
  const MAX_AGE_MS = 24 * 60 * 60 * 1000;
  const listeners = [];
  let user = null;
  let unsubAuth = null;
  let recorder = null;
  let recordedBlob = null;
  let previewUrl = null;
  let stream = null;
  let position = null;
  let lastCenter = null;
  let messages = new Map();
  let refreshTimer = null;
  let communityWatchId = null;
  let cleanupTimer = null;
  let cleanupInProgress = false;
  let nextCleanupAt = 0;
  const CLEANUP_INTERVAL_MS = 60*60*1000;
  const CLEANUP_CACHE_KEY = 'gpsCommunityCleanup:v2';
  /** Consulta o prazo da próxima limpeza da comunidade. Operações: lê dados locais. */
  function readCleanupDeadline(){
    try { return Number(localStorage.getItem(CLEANUP_CACHE_KEY))||0; } catch { return 0; }
  }
  /** Registra o prazo da próxima limpeza. Operações: grava dados locais. */
  function setCleanupDeadline(deadline){
    nextCleanupAt=deadline;
    try { localStorage.setItem(CLEANUP_CACHE_KEY,String(deadline)); } catch {}
  }
  /** Agenda a limpeza das mensagens antigas. */
  function startCommunityCleanup(){
    if(!user)return;
    void cleanupExpired();
    if(!cleanupTimer)cleanupTimer=window.setInterval(cleanupExpired,CLEANUP_INTERVAL_MS);
  }
  /** Interrompe o agendamento da limpeza. */
  function stopCommunityCleanup(){
    if(cleanupTimer){clearInterval(cleanupTimer);cleanupTimer=null;}
  }

  const css = `
    #mapQuickActions{position:fixed;left:14px;bottom:calc(82px + env(safe-area-inset-bottom));z-index:2100;display:flex;align-items:center;flex-wrap:wrap;gap:8px;max-width:calc(100% - 28px)}
    #mapQuickActions #homeAddPoint,#mapQuickActions #homeVoiceAssistant{position:static;min-width:0;white-space:nowrap}
    #communityButton{display:inline-flex;align-items:center;justify-content:center;min-height:48px;min-width:0;border:0;border-radius:24px;background:#124d35;color:#fff;padding:0 13px;font:700 13px Arial,sans-serif;white-space:nowrap;box-shadow:0 3px 12px #0004;cursor:pointer}
    body.panel-open #mapQuickActions,body.native-pip-mode #mapQuickActions,body.route-preview-mode #mapQuickActions,body.mobile-route-expanded #mapQuickActions{display:none!important}
    body.navigation-mode #mapQuickActions{left:auto;right:70px;bottom:calc(290px + env(safe-area-inset-bottom));z-index:4003}
    @media(max-width:600px){#mapQuickActions #homeAddPoint,#mapQuickActions #homeVoiceAssistant{font-size:12px;padding:0 10px;gap:4px}#communityButton{font-size:12px;padding:0 10px}}
    @media(min-width:900px) and (min-height:540px){#mapQuickActions{left:auto;right:22px;bottom:220px}body.navigation-mode #mapQuickActions{right:80px;bottom:92px}}
    #communityDialog{position:fixed;z-index:8000;inset:0;background:#09130f88;display:none;align-items:flex-end;justify-content:center}
    #communityDialog.open{display:flex}
    .community-sheet{width:min(100%,620px);height:min(86dvh,760px);background:#f5f7f5;border-radius:20px 20px 0 0;display:flex;flex-direction:column;box-shadow:0 -8px 35px #0003;color:#183326;font:14px Arial,sans-serif;overflow:hidden}
    .community-head{padding:14px 16px;background:#146c43;color:#fff;display:flex;align-items:center;justify-content:space-between;gap:12px}
    .community-head h2{font-size:18px;margin:0}.community-head p{font-size:12px;margin:4px 0 0;opacity:.9}
    .community-head button{border:1px solid #ffffff80;background:#0c4a2c;color:white;border-radius:8px;padding:8px 11px;font-weight:700}
    .community-filters{padding:10px 12px;display:grid;grid-template-columns:1fr 1fr;gap:8px;background:#e9f0eb}
    .community-filters label{font-size:11px;font-weight:700;color:#456052}.community-filters select,.community-filters input{width:100%;margin-top:4px;padding:8px;border:1px solid #bdccc1;border-radius:8px;background:white;color:#183326}
    .community-status{padding:7px 13px;font-size:12px;background:#fff;color:#42604f}
    .community-feed{overflow:auto;flex:1;padding:10px;display:flex;flex-direction:column;gap:8px}
    .community-card{background:#fff;border:1px solid #e0e8e2;border-radius:12px;padding:10px 12px;box-shadow:0 1px 4px #1433220c}
    .community-card header{font-weight:700;display:flex;justify-content:space-between;gap:8px;color:#244b34}.community-card time{font-size:11px;font-weight:400;color:#738178;white-space:nowrap}
    .community-card p{margin:7px 0;white-space:pre-wrap;overflow-wrap:anywhere}.community-card audio{width:100%;height:36px}.community-meta{font-size:11px;color:#6a786e}.community-card button{border:0;background:transparent;color:#6e7c72;text-decoration:underline;font-size:11px;padding:4px 0}
    .community-compose{background:#fff;padding:10px 12px calc(12px + env(safe-area-inset-bottom));border-top:1px solid #dce5de}
    .community-compose textarea{display:block;width:100%;min-height:64px;max-height:110px;resize:vertical;border:1px solid #c8d5cc;border-radius:10px;padding:10px;font:16px Arial;color:#183326;background:#fff;caret-color:#183326;color-scheme:light}
    .community-compose textarea::placeholder{color:#596b60;opacity:1}
    .community-compose textarea:focus{outline:2px solid #27855a;outline-offset:1px}
    .community-head,.community-filters,.community-status,.community-compose{flex-shrink:0}
    .community-feed{min-height:0;overscroll-behavior:contain}
    .community-card{flex-shrink:0}
    .community-card header{position:static;align-items:flex-start;flex-wrap:wrap}
    .community-card header span{min-width:0;overflow-wrap:anywhere}
    .community-card button+button{margin-inline-start:12px}
    #communityDialog{top:var(--community-viewport-top,0px);height:var(--community-viewport-height,100dvh);bottom:auto}
    .community-sheet{max-height:100%;height:min(86dvh,760px)}
    #communityDialog.keyboard-compact .community-sheet{height:100%;border-radius:0}
    #communityDialog.keyboard-compact .community-filters,#communityDialog.keyboard-compact .community-status,#communityDialog.keyboard-compact .community-note,#communityDialog.keyboard-compact .community-head p{display:none}
    #communityDialog.keyboard-compact .community-head{padding:7px 12px}
    #communityDialog.keyboard-compact .community-compose{padding:7px 12px}
    #communityDialog.keyboard-compact textarea{min-height:42px;max-height:64px}
    html[data-theme="dark"] .community-sheet{background:#101815;color:#edf4ef;color-scheme:dark}
    html[data-theme="dark"] .community-filters{background:#202d26}
    html[data-theme="dark"] .community-filters label,html[data-theme="dark"] .community-status,html[data-theme="dark"] .community-meta,html[data-theme="dark"] .community-note,html[data-theme="dark"] .community-card time{color:#b9c8bf}
    html[data-theme="dark"] .community-status,html[data-theme="dark"] .community-card,html[data-theme="dark"] .community-compose{background:#18231d;border-color:#405047}
    html[data-theme="dark"] .community-card header{color:#eaf5ee}
    html[data-theme="dark"] .community-card button{color:#b8e7ce}
    html[data-theme="dark"] .community-filters select,html[data-theme="dark"] .community-filters input,html[data-theme="dark"] .community-compose textarea{background:#26372e;color:#f4faf6;caret-color:#f4faf6;border-color:#60746a;color-scheme:dark;-webkit-text-fill-color:#f4faf6}
    html[data-theme="dark"] .community-compose textarea::placeholder,html[data-theme="dark"] .community-filters input::placeholder{-webkit-text-fill-color:#b9c8bf;color:#b9c8bf;opacity:1}
    html[data-theme="dark"] .community-compose-row button.secondary{background:#30483a;color:#eaf5ee}
    .community-compose-row{display:flex;align-items:center;gap:8px;margin-top:8px}.community-compose-row button{border:0;border-radius:9px;background:#146c43;color:white;padding:10px 12px;font-weight:700}.community-compose-row button.secondary{background:#edf2ee;color:#234332}.community-compose-row button:disabled{opacity:.5}.community-compose-row .spacer{flex:1}.community-note{font-size:10px;color:#78857d;margin:7px 2px 0}
    @media(min-width:700px){#communityDialog{align-items:center}.community-sheet{height:min(82dvh,760px);border-radius:18px}.community-compose{padding-bottom:12px}}
  `;

  /** Localiza um elemento da interface. Operações: atualiza o conteúdo da tela, registra eventos. */
  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (value !== undefined && value !== null) node.setAttribute(key, value);
    }
    for (const child of children) if (child) node.append(child);
    return node;
  }

  /** Configura os controles da comunidade. Operações: registra eventos, atualiza o conteúdo da tela. Elementos: #homeVoiceAssistant, #communityDialog. */
  function setup() {
    if (!window.firebase?.firestore || !window.firebase?.auth || !window['geofire-common']) return false;
    const adminButton = document.getElementById('homeVoiceAssistant');
    if (!adminButton) return false;
    const corner = el('div', {id:'mapQuickActions'});
    adminButton.before(corner);
    const addPoint = document.getElementById('homeAddPoint');
    if (addPoint) corner.append(addPoint);
    corner.append(adminButton);
    const style = el('style', {text: css});
    const button = el('button', {id:'communityButton', type:'button', text:'💬 Comunidade', 'aria-label':'Abrir comunidade da estrada'});
    const dialog = el('div', {id:'communityDialog', role:'dialog', 'aria-modal':'true', 'aria-label':'Comunidade da estrada'});
    const sheet = el('section', {class:'community-sheet'});
    const close = el('button', {type:'button', text:'Fechar', onclick: closeDialog});
    const head = el('div', {class:'community-head'}, [el('div', {}, [el('h2',{text:'Comunidade da estrada'}),el('p',{text:'Alertas e mensagens de quem está por perto'})]), close]);
    const scope = el('select', {id:'communityScope', 'aria-label':'Filtro de localização'});
    scope.append(el('option',{value:'radius',text:'Por proximidade'}),el('option',{value:'route',text:'Minha rota — até 30 km à frente'}));
    const radius = el('select', {id:'communityRadius','aria-label':'Raio da comunidade'});
    for (const n of [5,15,30,50]) radius.append(el('option',{value:String(n),text:`Raio de ${n} km`})); radius.value='15';
    const road = el('input',{id:'communityRoad',type:'text',maxlength:'60',placeholder:'Ex.: BR-163','aria-label':'Filtrar por rodovia'});
    const direction = el('select',{id:'communityDirection','aria-label':'Filtrar por sentido'});
    direction.append(el('option',{value:'',text:'Todos os sentidos'}),el('option',{value:'ida',text:'Sentido da minha rota'}),el('option',{value:'volta',text:'Sentido contrário'}));
    const filters = el('div',{class:'community-filters'},[
      el('label',{text:'Área'},[scope]),el('label',{text:'Alcance'},[radius]),
      el('label',{text:'Rodovia (opcional)'},[road]),el('label',{text:'Sentido do aviso'},[direction])
    ]);
    const status = el('div',{id:'communityStatus',class:'community-status',text:'Entre na sua conta e permita a localização para participar.'});
    const feed = el('div',{id:'communityFeed',class:'community-feed','aria-live':'polite'});
    const textarea = el('textarea',{id:'communityText',maxlength:String(MAX_TEXT),placeholder:'Compartilhe um alerta útil para quem está nessa região…','aria-label':'Mensagem da comunidade'});
    const recordButton = el('button',{id:'communityRecord',type:'button',class:'secondary',text:'🎙️ Gravar áudio'});
    const audioPreview = el('audio',{id:'communityAudioPreview',controls:'',hidden:''});
    const send = el('button',{id:'communitySend',type:'button',text:'Enviar',disabled:''});
    const count = el('span',{id:'communityCount',text:`0/${MAX_TEXT}`});
    const composer = el('div',{class:'community-compose'},[
      textarea,el('div',{class:'community-compose-row'},[recordButton,el('span',{class:'spacer'}),count,send]),audioPreview,
      el('p',{class:'community-note',text:'Somente para usuários conectados. A localização publicada é aproximada (cerca de 100 m). Mensagens e áudios expiram em 24 horas; áudio até 20 segundos.'})
    ]);
    sheet.append(head,filters,status,feed,composer);dialog.append(sheet);document.body.append(style,dialog);
    corner.append(button);
    /** Ajusta o painel à área visível da tela. */
    const syncViewport = () => {
      const viewport = window.visualViewport;
      if (!viewport) return;
      dialog.style.setProperty('--community-viewport-height', viewport.height + 'px');
      dialog.style.setProperty('--community-viewport-top', viewport.offsetTop + 'px');
      dialog.classList.toggle('keyboard-compact', viewport.height < 500 && dialog.contains(document.activeElement) && document.activeElement.matches('textarea,input'));
    };
    window.visualViewport?.addEventListener('resize',syncViewport);
    window.visualViewport?.addEventListener('scroll',syncViewport);
    dialog.addEventListener('focusin',syncViewport);
    dialog.addEventListener('focusout',()=>window.requestAnimationFrame(syncViewport));
    syncViewport();
    button.addEventListener('click', openDialog);
    dialog.addEventListener('click', e=>{if(e.target===dialog)closeDialog();});
    scope.addEventListener('change',()=>{radius.disabled=scope.value==='route'; refreshSubscription(true);});
    radius.addEventListener('change',()=>refreshSubscription(true));
    road.addEventListener('input',render);
    direction.addEventListener('change',render);
    textarea.addEventListener('input',()=>{count.textContent=`${textarea.value.length}/${MAX_TEXT}`;send.disabled=!user||(!textarea.value.trim()&&!recordedBlob);});
    recordButton.addEventListener('click',toggleRecording);
    send.addEventListener('click',sendMessage);
    if (window.firebase.auth().currentUser) user=window.firebase.auth().currentUser;
    unsubAuth=window.firebase.auth().onAuthStateChanged(next=>{
      user=next||null;
      if(!user){clearListeners();messages.clear();feed.replaceChildren();status.textContent='Entre na sua conta para acessar a comunidade.';send.disabled=true;stopCommunityCleanup();}
      else{status.textContent='Buscando mensagens próximas…';send.disabled=!textarea.value.trim()&&!recordedBlob;refreshSubscription(true);if(document.getElementById('communityDialog')?.classList.contains('open'))startCommunityCleanup();}
    });
    refreshTimer=window.setInterval(()=>refreshSubscription(false),15000);
    return true;
  }

  /** Remove itens vencidos. Elementos: #communityDialog. */
  async function cleanupExpired(){
    const uid=window.firebase.auth().currentUser?.uid;
    if(!uid||!navigator.onLine||!document.getElementById('communityDialog')?.classList.contains('open')||cleanupInProgress||Date.now()<Math.max(nextCleanupAt,readCleanupDeadline()))return;
    cleanupInProgress=true;
    setCleanupDeadline(Date.now()+CLEANUP_INTERVAL_MS);
    const db=window.firebase.firestore();
    try{
      const expired=await db.collection('road_community_messages').where('expires_at','<=',window.firebase.firestore.Timestamp.now()).orderBy('expires_at').limit(100).get({source:'server'});
      for(const doc of expired.docs){
        if(window.firebase.auth().currentUser?.uid!==uid)break;
        const audioId=doc.get('audio_id');
        if(audioId)await db.collection('road_community_audio').doc(audioId).delete().catch(()=>{});
        await doc.ref.delete().catch(()=>{});
      }
    }catch(error){
      console.warn('Limpeza de mensagens vencidas indisponível:',error.code||error.message);
    }finally{cleanupInProgress=false;}
  }

  /** Abre a conversa da comunidade. Operações: atualiza o conteúdo da tela. Elementos: #communityDialog, #communityStatus. */
  function openDialog(){
    document.getElementById('communityDialog').classList.add('open');
    // Keep the keyboard closed until the driver taps the message field.
    if(user&&navigator.geolocation&&communityWatchId===null)communityWatchId=navigator.geolocation.watchPosition(p=>{position={lat:p.coords.latitude,lng:p.coords.longitude};refreshSubscription(false);},()=>{document.getElementById('communityStatus').textContent='Permita a localização para filtrar as mensagens da sua região.';},{enableHighAccuracy:false,maximumAge:15000,timeout:10000});
    if(!user) document.getElementById('communityStatus').textContent='Entre na sua conta para acessar a comunidade.';
    else {refreshSubscription(true);startCommunityCleanup();}
  }
  /** Fecha a conversa. Elementos: #communityDialog. */
  function closeDialog(){stopCommunityCleanup();const dialog=document.getElementById('communityDialog');if(dialog.contains(document.activeElement))document.activeElement.blur();dialog.classList.remove('open');clearListeners();lastCenter=null;messages.clear();if(communityWatchId!==null){navigator.geolocation.clearWatch(communityWatchId);communityWatchId=null;}}
  /** Cancela as escutas registradas. */
  function clearListeners(){while(listeners.length)listeners.pop()();lastCenter=null;}
  /** Obtém a posição usada para filtrar mensagens. */
  function currentPosition(){
    if(position)return position;
    try { if(ultimaPosicaoGps?.coords)return {lat:ultimaPosicaoGps.coords.latitude,lng:ultimaPosicaoGps.coords.longitude}; } catch {}
    return null;
  }
  /** Recupera a rota em uso. */
  function activeRoute(){try{return currentRoute||routeAlternatives?.[selectedRouteIndex]||null;}catch{return null;}}
  /** Extrai os pontos do percurso. */
  function routePoints(route){
    const coords=route?.geometry?.coordinates;if(!Array.isArray(coords))return [];
    const flat=coords.length&&Array.isArray(coords[0]?.[0])?coords.flat():coords;
    return flat.filter(p=>Array.isArray(p)&&Number.isFinite(+p[0])&&Number.isFinite(+p[1])).map(p=>({lat:+p[1],lng:+p[0]}));
  }
  /** Calcula a distância entre posições. */
  const distance=(a,b)=>window['geofire-common'].distanceBetween([a.lat,a.lng],[b.lat,b.lng])*1000;
  /** Mede a distância até o segmento em metros. */
  function pointToSegmentMeters(p,a,b){
    const scaleX=Math.cos(p.lat*Math.PI/180)*111320,scaleY=110574;
    const ax=(a.lng-p.lng)*scaleX,ay=(a.lat-p.lat)*scaleY,bx=(b.lng-p.lng)*scaleX,by=(b.lat-p.lat)*scaleY;
    const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));
    return Math.hypot(ax+t*dx,ay+t*dy);
  }
  /** Localiza o avanço mais próximo no trajeto. */
  function nearestRouteProgress(point,points){
    let traveled=0,best=Infinity,progress=0;
    for(let i=1;i<points.length;i++){
      const seg=distance(points[i-1],points[i]),d=pointToSegmentMeters(point,points[i-1],points[i]);
      if(d<best){best=d;progress=traveled+Math.max(0,seg/2);}
      traveled+=seg;
    }
    return {distance:best,progress};
  }
  /** Verifica se a mensagem pertence ao trajeto. */
  function routeAccepts(message,point){
    const points=routePoints(activeRoute());if(points.length<2)return false;
    const start=nearestRouteProgress(point,points),target=nearestRouteProgress({lat:message.latitude,lng:message.longitude},points);
    return target.distance<=5000&&target.progress>=start.progress-2000&&target.progress<=start.progress+30000;
  }
  /** Atualiza a assinatura de mensagens. Operações: atualiza o conteúdo da tela. Elementos: #communityDialog, #communityStatus, #communityScope. */
  function refreshSubscription(force){
    if(!user||!document.getElementById('communityDialog')?.classList.contains('open'))return;
    const center=currentPosition();if(!center){document.getElementById('communityStatus').textContent='Aguardando a localização do aparelho…';return;}
    const mode=document.getElementById('communityScope').value;
    const radiusKm=mode==='route'?30:Math.min(MAX_RADIUS_KM,Number(document.getElementById('communityRadius').value)||15);
    const old=lastCenter;
    if(!force&&old&&distance(old,center)<700)return;
    clearListeners();lastCenter={...center};messages.clear();
    const bounds=window['geofire-common'].geohashQueryBounds([center.lat,center.lng],radiusKm*1000);
    const dbRef=window.firebase.firestore();
    for(const [start,end] of bounds){
      const query=dbRef.collection('road_community_messages').orderBy('geohash').startAt(start).endAt(end).limit(100);
      listeners.push(query.onSnapshot(snapshot=>{
        const now=Date.now();
        snapshot.docChanges().forEach(change=>{
          const row={id:change.doc.id,...change.doc.data()};
          if(change.type==='removed'||row.expires_at?.toMillis?.()<=now){messages.delete(row.id);}
          else messages.set(row.id,row);
        });
        render();
      },error=>{document.getElementById('communityStatus').textContent=error.code==='permission-denied'?'A comunidade aguarda a publicação das regras de segurança do Firebase.':'Não foi possível atualizar a comunidade. Confira sua conexão.';}));
    }
    document.getElementById('communityStatus').textContent=mode==='route'?'Mensagens em tempo real: corredor de 5 km, até 30 km à frente.':'Mensagens em tempo real dentro do raio escolhido.';
  }
  /** Verifica se a mensagem passa pelos filtros. Elementos: #communityScope, #communityRadius, #communityRoad. */
  function matches(row,center){
    if(!Number.isFinite(row.latitude)||!Number.isFinite(row.longitude))return false;
    if(distance(center,{lat:row.latitude,lng:row.longitude})>(document.getElementById('communityScope').value==='route'?35000:Number(document.getElementById('communityRadius').value||15)*1000))return false;
    if(document.getElementById('communityScope').value==='route'&&!routeAccepts(row,center))return false;
    const road=document.getElementById('communityRoad').value.trim().toUpperCase();
    const selectedDirection=document.getElementById('communityDirection').value;
    if(selectedDirection&&row.direction!==selectedDirection)return false;
    if(road&&String(row.road||'').toUpperCase().replace(/\s/g,'')!==road.replace(/\s/g,''))return false;
    return true;
  }
  /** Atualiza a lista exibida. Elementos: #communityFeed. */
  function render(){
    const feed=document.getElementById('communityFeed');if(!feed)return;
    const center=currentPosition();if(!center)return;
    const selected=[...messages.values()].filter(m=>m.expires_at?.toMillis?.()>Date.now()&&matches(m,center)).sort((a,b)=>(b.created_at?.toMillis?.()||0)-(a.created_at?.toMillis?.()||0)).slice(0,100);
    feed.replaceChildren();
    if(!selected.length){feed.append(el('p',{class:'community-meta',text:'Ainda não há mensagens nesta área. Seja o primeiro a compartilhar um alerta útil.'}));return;}
    for(const item of selected){
      const card=el('article',{class:'community-card'});
      const created=item.created_at?.toDate?.()||new Date();
      const title=item.display_name||'Motorista';
      card.append(el('header',{},[el('span',{text:title}),el('time',{text:created.toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})})]));
      if(item.road||item.direction)card.append(el('div',{class:'community-meta',text:[item.road,item.direction==='ida'?'sentido da rota':item.direction==='volta'?'sentido contrário':''].filter(Boolean).join(' · ')}));
      if(item.text)card.append(el('p',{text:item.text}));
      if(item.audio_id&&item.audio_mime){const play=el('button',{type:'button',text:'▶ Ouvir áudio',onclick:()=>playAudio(item,play)});card.append(play);}
      const report=el('button',{type:'button',text:'Denunciar mensagem',onclick:()=>reportMessage(item)});card.append(report);
      feed.append(card);
    }
  }
  /** Converte o áudio para texto Base64. */
  function blobToBase64(blob){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});}
  /** Reproduz o áudio da mensagem. Operações: atualiza o conteúdo da tela. */
  async function playAudio(message,button){
    button.disabled=true;button.textContent='Carregando áudio…';
    try{const snapshot=await window.firebase.firestore().collection('road_community_audio').doc(message.audio_id).get();if(!snapshot.exists||snapshot.data().expires_at?.toMillis?.()<=Date.now())throw new Error('Áudio expirado');const data=snapshot.data();const raw=atob(data.audio_data);const bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);const blob=new Blob([bytes],{type:data.audio_mime});const audio=new Audio(URL.createObjectURL(blob));audio.onended=()=>{URL.revokeObjectURL(audio.src);button.disabled=false;button.textContent='▶ Ouvir áudio';};audio.onerror=()=>{URL.revokeObjectURL(audio.src);button.disabled=false;button.textContent='▶ Ouvir áudio';};await audio.play();button.textContent='⏹ Áudio tocando';}
    catch{button.disabled=false;button.textContent='▶ Ouvir áudio';alert('Não foi possível carregar este áudio.');}
  }
  /** Envia uma mensagem à comunidade. Operações: atualiza o conteúdo da tela. Elementos: #communityText, #communitySend, #communityRoad. */
  async function sendMessage(){
    if(!user)return;
    const point=currentPosition();if(!point){alert('Ative a localização do aparelho para enviar mensagens na área correta.');return;}
    const text=document.getElementById('communityText').value.trim();if(!text&&!recordedBlob)return;
    const button=document.getElementById('communitySend');button.disabled=true;
    try{
      let audioId='',audioMime='';
      const db=window.firebase.firestore();
      const ref=db.collection('road_community_messages').doc();
      if(recordedBlob){if(recordedBlob.size>MAX_AUDIO_BYTES)throw new Error('O áudio passou do limite de tamanho. Grave um trecho mais curto.');audioMime=recordedBlob.type||'audio/webm';audioId=ref.id;const encoded=await blobToBase64(recordedBlob);await db.collection('road_community_audio').doc(audioId).set({user_id:user.uid,audio_data:encoded,audio_mime:audioMime,expires_at:window.firebase.firestore.Timestamp.fromDate(new Date(Date.now()+MAX_AGE_MS))});}
      const lat=Math.round(point.lat*1000)/1000,lng=Math.round(point.lng*1000)/1000;
      const geohash=window['geofire-common'].geohashForLocation([lat,lng]);
      const route=activeRoute();
      const message={user_id:user.uid,display_name:String(user.displayName||'Motorista').slice(0,60),text:text.slice(0,MAX_TEXT),audio_id:audioId,audio_mime:audioMime,latitude:lat,longitude:lng,geohash,road:document.getElementById('communityRoad').value.trim().slice(0,60),direction:document.getElementById('communityDirection').value,scope:document.getElementById('communityScope').value,route_active:!!route,created_at:window.firebase.firestore.FieldValue.serverTimestamp(),expires_at:window.firebase.firestore.Timestamp.fromDate(new Date(Date.now()+MAX_AGE_MS))};
      try{await ref.set(message);}catch(error){if(audioId)await db.collection('road_community_audio').doc(audioId).delete().catch(()=>{});throw error;}
      document.getElementById('communityText').value='';document.getElementById('communityCount').textContent=`0/${MAX_TEXT}`;recordedBlob=null;document.getElementById('communityAudioPreview').hidden=true;document.getElementById('communityAudioPreview').removeAttribute('src');if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;
      button.disabled=true;
    }catch(error){alert(error.message||'Não foi possível enviar. Confira sua conexão e tente novamente.');button.disabled=false;}
  }
  /** Inicia ou encerra a gravação. Operações: registra eventos, atualiza o conteúdo da tela. Elementos: #communityRecord, #communityAudioPreview, #communitySend. */
  async function toggleRecording(){
    const button=document.getElementById('communityRecord');
    if(recorder?.state==='recording'){recorder.stop();return;}
    if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){alert('A gravação de áudio não está disponível neste aparelho.');return;}
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
      recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);const parts=[];
      recorder.addEventListener('dataavailable',e=>{if(e.data?.size)parts.push(e.data);});
      recorder.addEventListener('stop',()=>{
        const blob=new Blob(parts,{type:recorder.mimeType||'audio/webm'});stream?.getTracks().forEach(t=>t.stop());stream=null;
        if(blob.size>MAX_AUDIO_BYTES){alert('O áudio ultrapassou 240 KB. Grave um trecho mais curto.');recordedBlob=null;}
        else{recordedBlob=blob;const audio=document.getElementById('communityAudioPreview');if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=URL.createObjectURL(blob);audio.src=previewUrl;audio.hidden=false;}
        button.textContent='🎙️ Gravar áudio';const send=document.getElementById('communitySend');send.disabled=!(user&&(recordedBlob||document.getElementById('communityText').value.trim()));
      });
      recorder.start();button.textContent='⏹️ Parar gravação';
      window.setTimeout(()=>{if(recorder?.state==='recording')recorder.stop();},MAX_AUDIO_SECONDS*1000);
    }catch{alert('Permita o acesso ao microfone para gravar o áudio.');}
  }
  /** Registra a denúncia de mensagem. */
  async function reportMessage(item){
    if(!user)return;
    try{await window.firebase.firestore().collection('road_community_reports').add({message_id:item.id,reported_by:user.uid,message_user_id:item.user_id,created_at:window.firebase.firestore.FieldValue.serverTimestamp(),reason:'user_report'});alert('Denúncia enviada para análise.');}
    catch{alert('Não foi possível enviar a denúncia agora.');}
  }

  // IDs usados pelos handlers sem inline JavaScript.
  const originalSetup=setup;
  /** Inicia os recursos da comunidade. */
  const boot=()=>{
    if(!originalSetup())return false;
    return true;
  };
  let attempts=0;const wait=setInterval(()=>{attempts++;if(boot()||attempts>60)clearInterval(wait);},250);
})();
