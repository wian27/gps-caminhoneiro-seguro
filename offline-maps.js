(() => {
'use strict';
const $=id=>document.getElementById(id);
const menu=$('menu'), backdrop=$('panelBackdrop');
if(!menu||!backdrop)return;
const assets=[
 ['css','https://unpkg.com/maplibre-gl@5.11.0/dist/maplibre-gl.css'],
 ['js','https://unpkg.com/maplibre-gl@5.11.0/dist/maplibre-gl.js'],
 ['js','https://unpkg.com/pmtiles@4.3.0/dist/pmtiles.js']
];
const panel=document.createElement('section');panel.className='panel';panel.id='wsOfflineMapsPanel';panel.style.display='none';
panel.innerHTML='<div class="panel-header"><h2>Mapas offline · teste</h2><button type="button" class="btn close-btn" id="wsMapClose" aria-label="Voltar">×</button></div><p class="small">Visualizador experimental de mapas por estado. Não calcula rotas nem substitui a navegação existente. Baixe um arquivo PMTiles do catálogo, de preferência via Wi-Fi, e importe abaixo. O arquivo ficará no armazenamento privado deste navegador, se houver espaço.</p><p><a href="https://github.com/Murkiriel/carcara/releases/latest" target="_blank" rel="noopener noreferrer">Catálogo externo de mapas do Brasil (Carcará)</a></p><p class="small">Dados © OpenStreetMap contributors (ODbL); cobertura terrestre © ESA WorldCover (CC BY 4.0). Um estado por vez nesta versão.</p><button type="button" class="btn secondary full" id="wsMapPrepare">Preparar visualizador (primeiro uso online)</button><label for="wsMapImport">Importar pacote Protomaps v4 (.pmtiles)</label><input type="file" accept=".pmtiles,application/octet-stream" id="wsMapImport" disabled><button type="button" class="btn secondary full" id="wsMapLocate" disabled>Minha localização</button><button type="button" class="btn secondary full" id="wsMapDelete" disabled>Remover mapa salvo</button><p class="small" id="wsMapStatus" role="status" aria-live="polite">Preparação necessária.</p><div id="wsMapCanvas" style="height: min(48dvh, 390px); min-height: 180px; border-radius: 8px; overflow:hidden; position:relative;"></div>';
backdrop.append(panel);
const item=document.createElement('button');item.type='button';item.textContent='🗺 Mapas offline (teste)';item.onclick=()=>{window.abrirPainel(panel.id);if(view)requestAnimationFrame(()=>view.resize());};menu.append(item);
let view=null, marker=null, protocol=null, archiveKey=null, busy=false, prepared=false, fileName=null;
const status=s=>{$('wsMapStatus').textContent=s};
const storageKey='wsOfflineMapFileV1';
const directory=async()=>{if(!navigator.storage?.getDirectory)throw Error('Armazenamento de mapas não suportado neste aparelho.');return (await navigator.storage.getDirectory()).getDirectoryHandle('ws-offline-maps',{create:true})};
function loadAsset(kind,url){return new Promise((resolve,reject)=>{const el=document.createElement(kind==='js'?'script':'link');if(kind==='js'){el.src=url;el.async=true}else{el.rel='stylesheet';el.href=url}el.onload=resolve;el.onerror=()=>{el.remove();reject(Error('Não foi possível carregar o visualizador. Conecte-se à internet e tente novamente.'))};document.head.append(el)})}
function removeView(){if(marker){marker.remove();marker=null}if(view){view.remove();view=null}if(protocol&&archiveKey){protocol.pmtiles?.delete(archiveKey);archiveKey=null}$('wsMapLocate').disabled=true}
const src=(id,sourceLayer,type,paint,layout,filter)=>({id,type,source:'local','source-layer':sourceLayer,paint,...(layout?{layout}:{}),...(filter?{filter}:{})});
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
async function inspect(file){
 if(!file||file.size<127)throw Error('Arquivo vazio ou inválido.');
 const head=new Uint8Array(await file.slice(0,8).arrayBuffer());
 if(new TextDecoder().decode(head.slice(0,7))!=='PMTiles'||head[7]!==3)throw Error('Selecione um arquivo PMTiles v3 válido.');
 const p=new pmtiles.PMTiles(new pmtiles.FileSource(file)), h=await p.getHeader(), meta=await p.getMetadata();
 if(h.tileType!==1||!Array.isArray(meta.vector_layers)||!['roads','places'].every(id=>meta.vector_layers.some(l=>l.id===id)))throw Error('Formato incompatível: use um mapa vetorial Protomaps v4.');
 return {p,h};
}
async function show(file){
 const {p,h}=await inspect(file);
 removeView();protocol.add(p);archiveKey=p.source.getKey();
 view=new maplibregl.Map({container:'wsMapCanvas',style:style(archiveKey),center:[h.centerLon,h.centerLat],zoom:Math.max(h.minZoom,Math.min(h.centerZoom,h.maxZoom)),maxZoom:19,attributionControl:{compact:true}});
 view.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');
 view.on('error',()=>status('Falha na leitura ou renderização do mapa. Confira o pacote e a memória disponível.'));
 view.once('load',()=>{status('Mapa local aberto: '+file.name+' · '+(file.size/1048576).toFixed(1)+' MB. Cálculo de rotas offline ainda indisponível.');$('wsMapLocate').disabled=false});
 requestAnimationFrame(()=>view?.resize());
}
async function restore(){
 const saved=localStorage.getItem(storageKey);
 if(!saved){status('Importe um pacote para ver o mapa offline.');return}
 const dir=await directory();const file=await (await dir.getFileHandle(saved)).getFile();fileName=saved;$('wsMapDelete').disabled=false;await show(file);
}
async function prepare(){
 if(busy)return;busy=true;$('wsMapPrepare').disabled=true;
 try{if(!prepared){status('Preparando bibliotecas do visualizador…');if(!window.maplibregl){await loadAsset(...assets[0]);await loadAsset(...assets[1])}if(!window.pmtiles)await loadAsset(...assets[2]);protocol=new pmtiles.Protocol();maplibregl.addProtocol('pmtiles',protocol.tile);prepared=true;}
 await directory();$('wsMapImport').disabled=false;await restore();
 }catch(e){status(e.message||'Não foi possível preparar mapas.')}
 finally{busy=false;$('wsMapPrepare').disabled=false;}
}
$('wsMapPrepare').onclick=prepare;
$('wsMapClose').onclick=()=>window.fecharPaineis();
$('wsMapImport').onchange=async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file||busy)return;
 busy=true;$('wsMapImport').disabled=true;$('wsMapDelete').disabled=true;
 let dir=null,newName=null;
 try{
 await inspect(file);dir=await directory();
 const estimate=await navigator.storage.estimate?.();
 if(estimate?.quota&&estimate.quota-estimate.usage<file.size+20*1048576)throw Error('Espaço insuficiente. Libere armazenamento e tente novamente.');
 await navigator.storage.persist?.().catch(()=>false);
 newName='map-'+Date.now()+'.pmtiles';
 const handle=await dir.getFileHandle(newName,{create:true});
 status('Copiando '+(file.size/1048576).toFixed(1)+' MB para uso offline…');
 const stream=await handle.createWritable();
 await file.stream().pipeTo(stream);
 const saved=await handle.getFile();await inspect(saved);
 const old=fileName;localStorage.setItem(storageKey,newName);fileName=newName;newName=null;
 if(old&&old!==fileName)await dir.removeEntry(old).catch(()=>{});
 await show(saved);
 }catch(e){if(dir&&newName)await dir.removeEntry(newName).catch(()=>{});status(e.message||'Não foi possível importar.')}
 finally{busy=false;$('wsMapImport').disabled=false;$('wsMapDelete').disabled=!fileName}
};
$('wsMapDelete').onclick=async()=>{if(busy||!fileName||!confirm('Remover o pacote offline deste aparelho?'))return;busy=true;try{removeView();const dir=await directory();await dir.removeEntry(fileName);localStorage.removeItem(storageKey);fileName=null;status('Mapa removido.')}catch(e){status(e.message)}finally{busy=false;$('wsMapDelete').disabled=!fileName}};
$('wsMapLocate').onclick=()=>{if(!view||!navigator.geolocation)return;const target=view;navigator.geolocation.getCurrentPosition(pos=>{if(target!==view)return;const point=[pos.coords.longitude,pos.coords.latitude];if(marker)marker.remove();marker=new maplibregl.Marker().setLngLat(point).addTo(view);view.jumpTo({center:point,zoom:14});status('Localização obtida. Confira se o ponto está dentro da área baixada.');},()=>status('Não foi possível obter localização. Confira as permissões.'),{enableHighAccuracy:true,maximumAge:0,timeout:20000})};
})();