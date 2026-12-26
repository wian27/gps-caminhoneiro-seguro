(() => {
'use strict';
/** Busca o controle do mapa pelo ID. */
const $=id=>document.getElementById(id);
const menu=$('menu'), backdrop=$('panelBackdrop');
if(!menu||!backdrop)return;
const assets=[
 ['css','https://unpkg.com/maplibre-gl@5.11.0/dist/maplibre-gl.css'],
 ['js','https://unpkg.com/maplibre-gl@5.11.0/dist/maplibre-gl.js'],
 ['js','https://unpkg.com/pmtiles@4.3.0/dist/pmtiles.js']
];
const panel=document.createElement('section');panel.className='panel';panel.id='wsOfflineMapsPanel';panel.style.display='none';
panel.innerHTML='<div class="panel-header"><h2>Mapas offline · teste</h2><button type="button" class="btn close-btn" id="wsMapClose" aria-label="Voltar">×</button></div><p class="small">Visualizador experimental de mapas por estado. Não calcula rotas nem substitui a navegação existente. Baixe um arquivo PMTiles do catálogo, de preferência via Wi-Fi, e importe abaixo. O arquivo ficará no armazenamento privado deste navegador, se houver espaço.</p><p><a href="https://github.com/Murkiriel/carcara/releases/latest" target="_blank" rel="noopener noreferrer">Catálogo externo de mapas do Brasil (Carcará)</a></p><p class="small">Dados © OpenStreetMap contributors (ODbL); cobertura terrestre © ESA WorldCover (CC BY 4.0). Selecione a UF de cada pacote. É possível manter vários estados salvos; apenas um mapa é exibido de cada vez. O arquivo deve corresponder à UF selecionada.</p><button type="button" class="btn secondary full" id="wsMapPrepare">Preparar visualizador (primeiro uso online)</button><label for="wsMapRegion">Estado / pacote</label><select id="wsMapRegion" disabled aria-label="Estado do mapa offline"></select><label for="wsMapImport">Importar pacote Protomaps v4 (.pmtiles)</label><input type="file" accept=".pmtiles,application/octet-stream" id="wsMapImport" disabled><button type="button" class="btn secondary full" id="wsMapLocate" disabled>Minha localização</button><button type="button" class="btn secondary full" id="wsMapDelete" disabled>Remover mapa salvo</button><p class="small" id="wsMapStatus" role="status" aria-live="polite">Preparação necessária.</p><div id="wsMapCanvas" style="height: min(48dvh, 390px); min-height: 180px; border-radius: 8px; overflow:hidden; position:relative;"></div>';
backdrop.append(panel);
const item=document.createElement('button');item.type='button';item.textContent='🗺 Mapas offline (teste)';item.onclick=()=>{window.abrirPainel(panel.id);if(view)requestAnimationFrame(()=>view.resize());};menu.append(item);
let view=null, marker=null, protocol=null, archiveKey=null, busy=false, prepared=false, fileName=null;
/** Atualiza a mensagem sobre o mapa offline. Operações: atualiza o conteúdo da tela. Elementos: #wsMapStatus. */
const status=s=>{$('wsMapStatus').textContent=s};
const storageKey='wsOfflineMapFileV1';
const regions=['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO','LEGACY'];
const stateKey='wsOfflineMapSelectedV2';
/** Calcula a chave do arquivo local. */
const keyFor=region=>region==='LEGACY'?storageKey:'wsOfflineMapFileV2:'+region;
let activeRegion=localStorage.getItem(stateKey)||'LEGACY';
if(!regions.includes(activeRegion))activeRegion='LEGACY';
const selector=$('wsMapRegion');
/** Atualiza as regiões disponíveis. Operações: lê dados locais, atualiza o conteúdo da tela. */
function refreshRegions(){
 selector.replaceChildren(...regions.map(r=>{
  const o=document.createElement('option');o.value=r;
  o.textContent=(r==='LEGACY'?'Pacote anterior / sem UF':r)+(localStorage.getItem(keyFor(r))?' • salvo':' • não instalado');return o;
 }));
 selector.value=activeRegion;
}
/** Bloqueia ou libera os controles durante uma operação. Elementos: #wsMapImport, #wsMapDelete, #wsMapPrepare. */
function setBusy(value){busy=value;selector.disabled=value||!prepared;$('wsMapImport').disabled=value||!prepared;$('wsMapDelete').disabled=value||!fileName;$('wsMapPrepare').disabled=value;}
refreshRegions();
selector.onchange=async()=>{
 if(busy)return;
 setBusy(true);activeRegion=selector.value;localStorage.setItem(stateKey,activeRegion);removeView();fileName=null;
 try{await restore()}catch(e){status(e.message||'Não foi possível abrir o pacote.')}
 finally{refreshRegions();setBusy(false)}
};
/** Obtém o diretório de mapas. */
const directory=async()=>{if(!navigator.storage?.getDirectory)throw Error('Armazenamento de mapas não suportado neste aparelho.');return (await navigator.storage.getDirectory()).getDirectoryHandle('ws-offline-maps',{create:true})};
/** Carrega uma dependência do visualizador. */
function loadAsset(kind,url){return new Promise((resolve,reject)=>{const el=document.createElement(kind==='js'?'script':'link');if(kind==='js'){el.src=url;el.async=true}else{el.rel='stylesheet';el.href=url}el.onload=resolve;el.onerror=()=>{el.remove();reject(Error('Não foi possível carregar o visualizador. Conecte-se à internet e tente novamente.'))};document.head.append(el)})}
/** Remove o mapa local e seu marcador. Elementos: #wsMapLocate. */
function removeView(){if(marker){marker.remove();marker=null}if(view){view.remove();view=null}if(protocol&&archiveKey){protocol.pmtiles?.delete(archiveKey);archiveKey=null}$('wsMapLocate').disabled=true}
/** Define uma camada vetorial local. */
const src=(id,sourceLayer,type,paint,layout,filter)=>({id,type,source:'local','source-layer':sourceLayer,paint,...(layout?{layout}:{}),...(filter?{filter}:{})});
/** Configura o estilo do mapa PMTiles. */
function style(key){return {version:8,sources:{local:{type:'vector',url:'pmtiles://'+key,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> · ESA WorldCover'}},layers:[
 {id:'bg',type:'background',paint:{'background-color':'#ecebe3'}},
 src('earth','earth','fill',{'fill-color':'#ecebe3'}),
 src('land','landuse','fill',{'fill-color':'#d4e4ce','fill-opacity':0.65}),
 src('water','water','fill',{'fill-color':'#9bcce3'},null,['==',['geometry-type'],'Polygon']),
 src('boundaries','boundaries','line',{'line-color':'#9a9389','line-width':1,'line-dasharray':[3,2]}),
 src('buildings','buildings','fill',{'fill-color':'#d2c8ba','fill-opacity':0.8}),
 src('road-casing','roads','line',{'line-color':'#b0a99e','line-width':['interpolate',['linear'],['zoom'],5,0.5,12,2.5,16,7]}, {'line-cap':'round','line-join':'round'}),
 src('roads','roads','line',{'line-color':['match',['get','kind'],'highway','#e8ab61','major_road','#f5cf83','#ffffff'],'line-width':['interpolate',['linear'],['zoom'],5,0.3,12,1.5,16,5]},{'line-cap':'round','line-join':'round'}),
 src('road-name','roads','symbol',{'text-color':'#48433b','text-halo-color':'#fff','text-halo-width':1},{'symbol-placement':'line','text-field':['coalesce',['get','name:pt'],['get','name'],['get','ref'],''],'text-font':['Arial','sans-serif'],'text-size':11}),
 src('places','places','symbol',{'text-color':'#26352c','text-halo-color':'#fff','text-halo-width':1.3},{'text-field':['coalesce',['get','name:pt'],['get','name'],''],'text-font':['Arial','sans-serif'],'text-size':['interpolate',['linear'],['zoom'],5,11,12,15],'text-max-width':9})
]}}
/** Lê as informações do arquivo de mapa. */
async function inspect(file){
 if(!file||file.size<127)throw Error('Arquivo vazio ou inválido.');
 const head=new Uint8Array(await file.slice(0,8).arrayBuffer());
 if(new TextDecoder().decode(head.slice(0,7))!=='PMTiles'||head[7]!==3)throw Error('Selecione um arquivo PMTiles v3 válido.');
 const p=new pmtiles.PMTiles(new pmtiles.FileSource(file)), h=await p.getHeader(), meta=await p.getMetadata();
 if(h.tileType!==1||!Array.isArray(meta.vector_layers)||!['roads','places'].every(id=>meta.vector_layers.some(l=>l.id===id)))throw Error('Formato incompatível: use um mapa vetorial Protomaps v4.');
 return {p,h};
}
/** Exibe o conteúdo selecionado. Elementos: #wsMapLocate. */
async function show(file){
 const {p,h}=await inspect(file);
 removeView();protocol.add(p);archiveKey=p.source.getKey();
 view=new maplibregl.Map({container:'wsMapCanvas',style:style(archiveKey),center:[h.centerLon,h.centerLat],zoom:Math.max(h.minZoom,Math.min(h.centerZoom,h.maxZoom)),maxZoom:19,attributionControl:{compact:true}});
 view.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');
 view.on('error',()=>status('Falha na leitura ou renderização do mapa. Confira o pacote e a memória disponível.'));
 view.once('load',()=>{status('Mapa local aberto: '+file.name+' · '+(file.size/1048576).toFixed(1)+' MB. Cálculo de rotas offline ainda indisponível.');$('wsMapLocate').disabled=false});
 requestAnimationFrame(()=>view?.resize());
}
/** Recupera o mapa salvo. Operações: lê dados locais. */
async function restore(){
 const saved=localStorage.getItem(keyFor(activeRegion));
 fileName=null;
 if(!saved){status('Nenhum mapa salvo para '+activeRegion+'. Importe o pacote correspondente.');return}
 if(!/^map-\d+(?:-[a-z0-9]+)?\.pmtiles$/.test(saved))throw Error('Referência de arquivo inválida. Importe novamente.');
 const dir=await directory();const file=await (await dir.getFileHandle(saved)).getFile();fileName=saved;await show(file);
}
/** Prepara o visualizador offline. */
async function prepare(){
 if(busy)return;setBusy(true);
 try{if(!prepared){status('Preparando bibliotecas do visualizador…');if(!window.maplibregl){await loadAsset(...assets[0]);await loadAsset(...assets[1])}if(!window.pmtiles)await loadAsset(...assets[2]);protocol=new pmtiles.Protocol();maplibregl.addProtocol('pmtiles',protocol.tile);prepared=true;}
 await directory();await restore();
 }catch(e){status(e.message||'Não foi possível preparar mapas.')}
 finally{refreshRegions();setBusy(false);}
}
$('wsMapPrepare').onclick=prepare;
$('wsMapClose').onclick=()=>window.fecharPaineis();
$('wsMapImport').onchange=async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file||busy)return;
 const importingRegion=activeRegion;
 setBusy(true);
 let dir=null,newName=null;
 try{
 await inspect(file);dir=await directory();
 const estimate=await navigator.storage.estimate?.();
 if(estimate?.quota&&estimate.quota-estimate.usage<file.size+20*1048576)throw Error('Espaço insuficiente. Libere armazenamento e tente novamente.');
 await navigator.storage.persist?.().catch(()=>false);
 newName='map-'+Date.now()+'-'+Math.random().toString(36).slice(2,10)+'.pmtiles';
 const handle=await dir.getFileHandle(newName,{create:true});
 status('Copiando '+(file.size/1048576).toFixed(1)+' MB para uso offline…');
 const stream=await handle.createWritable();
 await file.stream().pipeTo(stream);
 const saved=await handle.getFile();await inspect(saved);
 const old=localStorage.getItem(keyFor(importingRegion));localStorage.setItem(keyFor(importingRegion),newName);fileName=newName;newName=null;
 if(old&&old!==fileName&&/^map-\d+(?:-[a-z0-9]+)?\.pmtiles$/.test(old))await dir.removeEntry(old).catch(()=>{});
 await show(saved);
 }catch(e){if(dir&&newName)await dir.removeEntry(newName).catch(()=>{});status(e.message||'Não foi possível importar.')}
 finally{refreshRegions();setBusy(false)}
};
$('wsMapDelete').onclick=async()=>{if(busy||!fileName||!confirm('Remover somente o mapa '+activeRegion+' deste aparelho?'))return;setBusy(true);try{removeView();const dir=await directory();await dir.removeEntry(fileName);localStorage.removeItem(keyFor(activeRegion));fileName=null;status('Mapa removido. Os outros estados permanecem salvos.')}catch(e){status(e.message)}finally{refreshRegions();setBusy(false)}};
$('wsMapLocate').onclick=()=>{if(!view||!navigator.geolocation)return;const target=view;navigator.geolocation.getCurrentPosition(pos=>{if(target!==view)return;const point=[pos.coords.longitude,pos.coords.latitude];if(marker)marker.remove();marker=new maplibregl.Marker().setLngLat(point).addTo(view);view.jumpTo({center:point,zoom:14});status('Localização obtida. Confira se o ponto está dentro da área baixada.');},()=>status('Não foi possível obter localização. Confira as permissões.'),{enableHighAccuracy:true,maximumAge:0,timeout:20000})};
})();