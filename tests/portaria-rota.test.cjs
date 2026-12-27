const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const api=require('../js/portaria-rota.js');
const ler=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
const dados=JSON.parse(ler('dados/empresas.json'));
const unidade=dados.find(e=>e.id==='gps-073');
const ref=api.cadastrado(unidade);
const fixture=(override={})=>({geometry:{type:'Point',coordinates:[ref[1],ref[0]]},properties:{name:'Conab',city:'Rondonópolis',state:'Mato Grosso',countrycode:'BR',osm_key:'office',osm_value:'company',type:'house',...override}});
test('referência documental é distinta de portaria verificada; sem centro de município',()=>{
  const points=dados.filter(e=>e.localizacao_referencia);
  assert.equal(points.length,3);
  for(const e of points){
    assert.equal(e.uf,'MT');assert(api.cadastrado(e));assert.equal(e.localizacao_referencia.status,'referencia');
    assert.match(e.localizacao_referencia.fonte,/^https:\/\//);assert(!e.gate);
  }
  assert.equal(ref[0],-16.5007);assert(Math.abs(ref[1]+54.6323111)<1e-6);
  assert.equal(api.cadastrado(dados.find(e=>e.id==='gps-052')),null);
  assert.deepEqual(api.cadastrado({...unidade,gate:'verificada',p:[-16.501,-54.633]}),[-16.501,-54.633]);
  assert.equal(api.ponto([null,-54]),null);
  assert.equal(api.ponto(['-15',-54]),null);
  assert.equal(api.ponto([-2,-90]),null);
});
test('busca de mapa oferece somente candidatos identificáveis no município e UF',()=>{
  assert.equal(api.candidatos([fixture()],unidade).length,1);
  const errados=[fixture({city:'Cuiabá'}),fixture({countrycode:'AR'}),fixture({state:'Mato Grosso do Sul'}),
    fixture({name:'Rondonópolis',osm_key:'place',osm_value:'city',type:'city'}),fixture({name:'Outra empresa'}),
    fixture({osm_key:'highway',type:'street'}),fixture({name:'Conab',osm_key:'boundary',osm_value:'administrative'})];
  assert.deepEqual(api.candidatos(errados,unidade),[]);
  assert.equal(api.candidatos([fixture(),fixture()],unidade).length,1);
});
const ponto=[-16.5007,-54.6323111];
const amostra=(t,speed=0,p=ponto,accuracy=8)=>({timestamp:t,coords:{latitude:p[0],longitude:p[1],speed,accuracy}});
test('chegada exige GPS recente, precisão e permanência parada; movimento e perda do sinal invalidam',()=>{
  const t=Date.now(),r=api.rastrear(ponto);
  assert.equal(r.observar(amostra(t-9000),t),false);
  assert.equal(r.observar(amostra(t),t),true);
  assert.deepEqual(r.chegada(t),ponto);
  assert.equal(r.chegada(t+31000),null);
  assert.equal(r.observar(amostra(t+1000,3),t+1000),false);
  assert.equal(r.chegada(t+1000),null);
  for(const a of [amostra(t,null),amostra(t,0,[-15,-54]),amostra(t,0,ponto,100),amostra(t-40000)]){
    assert.equal(r.observar(a,t),false);
    assert.equal(r.chegada(t),null);
  }
  assert.equal(r.observar(amostra(t-9000),t),false);
  assert.equal(r.observar(amostra(t,0,[ponto[0]+.0005,ponto[1]]),t),false);
});
test('endpoint e hooks de navegação são consistentes entre fonte e bundle',()=>{
  assert.deepEqual(api.fimRota({geometry:{type:'LineString',coordinates:[[0,0],[ponto[1],ponto[0]]]}}),ponto);
  assert.equal(api.fimRota({geometry:{coordinates:[]}}),null);
  const src=ler('fontes/js/viagem-e-historico.js'),bundle=ler('js/modular/app-legado.js');
  assert(bundle.includes(src));
  assert(src.indexOf('empresasGPS?.observarChegada(posicao)')<src.indexOf('aceitarPosicaoGpsNavegacao(posicao)'));
  assert(src.includes('empresasGPS?.encerrarChegada()'));
  assert(ler('index.html').indexOf('src="./js/portaria-rota.js"')<ler('index.html').indexOf('src="./js/empresas.js?v=102"'));
  assert(ler('service-worker.js').includes("'./js/portaria-rota.js'"));
});
test('fluxo real da ficha: destino provisório, chegada, indicação local sem acesso ao Firestore',async()=>{
  class E {
    constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.value='';this.open=false;this.classList={contains:()=>false,remove(){},add(){}};}
    append(...a){for(const x of a){x.parent=this;this.children.push(x);}}
    replaceChildren(){this.children=[];}
    setAttribute(){}
    showModal(){this.open=true;}
    close(){this.open=false;this.onclose?.();}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(e=>e!==this);}
  }
  const nodes={},body=new E('body'),flags=new Set(),storage=new Map();
  body.classList={contains:x=>flags.has(x),add:x=>flags.add(x),remove:x=>flags.delete(x)};
  const doc={createElement:t=>new E(t),body,hidden:false,getElementById:id=>nodes[id]??=Object.assign(new E('div'),{id})};
  const fakeMap={setView(){return this;},remove(){},on(event,cb){this[event]=cb;}};
  const L={map:()=>fakeMap,tileLayer:()=>({addTo(){}}),circleMarker:()=>({addTo(){return this;},remove(){}})};
  let accesses=0,preview=null,publicReads=0,publicRows=[],publicOk=true;
  const previous={geometry:{coordinates:[[-55,-15]]}};
  const context={document:doc,PortariaRotaGPS:api,normalizarTextoDeBusca:v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(),
    currentAdminRole:'',currentUser:{uid:'teste'},roadsidePlaceRows:[],currentRoute:previous,
    selectedFixedRouteDestination:null,selectedRoutePointCoordinates:new Map(),suggestionTimer:null,suggestionController:null,
    fetch:async()=>({ok:true,json:async()=>dados}),dismissMainMenu(){},sincronizarBotaoLimparCampo(){},expandirBuscaDeRota(){},
    mostrarDestinoPesquisa:item=>{preview=item;},L,clearTimeout,setTimeout,confirm:()=>true,navigator:{onLine:true},
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    restrictionCoordinates:r=>[r.location?.latitude,r.location?.longitude],
    db:{collection(name){
      if(name!=='road_restrictions'){accesses++;throw Error('Não deve acessar fila privada para ID novo');}
      return {where(field,op,id){assert.equal(field,'company_id');assert.equal(op,'==');assert.equal(id,'gps-073');return this;},
        limit(n){assert.equal(n,30);return this;},async get(opts){assert.equal(opts.source,'server');publicReads++;if(!publicOk)throw Error('offline');
          return {metadata:{fromCache:false},docs:publicRows.map(r=>({id:r.id,data:()=>r}))};}};
    }},
    aviso(){},abrirPainel(){},encerrarViagem(){flags.delete('navigation-mode');context.empresasGPS.encerrarChegada();}};
  context.window=context;
  vm.runInNewContext(ler('js/empresas.js'),context);
  const find=(e,fn)=>fn(e)?e:e.children.map(c=>find(c,fn)).find(Boolean);
  const dialog=body.children[0],button=(e,label)=>find(e,x=>x.tag==='button'&&x.textContent.includes(label));
  await context.empresasGPS.abrir();
  const input=find(dialog,x=>x.tag==='input');input.value='Conab Rondonópolis';input.oninput();
  button(dialog,'Conab').onclick();
  button(dialog,'Usar localização da unidade').onclick();
  await button(dialog,'Confirmar destino para rota').onclick();
  assert.deepEqual(preview.coordinates,ref);
  assert.match(doc.getElementById('destinationInput').value,/entrada não confirmada/);
  assert.equal(context.empresasGPS.precisaRecalcular(previous),true);
  context.currentRoute={geometry:{type:'LineString',coordinates:[[ref[1],ref[0]]]}};
  assert.equal(context.empresasGPS.precisaRecalcular(context.currentRoute),false);
  flags.add('navigation-mode');
  context.empresasGPS.iniciarChegada(context.currentRoute);
  const t=Date.now();
  context.empresasGPS.observarChegada(amostra(t-9000,0,ref));
  assert(!button(doc.getElementById('navigationHud'),'Confirmar portaria'));
  context.empresasGPS.observarChegada(amostra(t,0,ref));
  await new Promise(setImmediate);
  await button(doc.getElementById('navigationHud'),'Confirmar portaria').onclick();
  assert(!flags.has('navigation-mode'));
  button(dialog,'Sim, usar GPS da chegada').onclick();
  assert(!button(dialog,'Enviar para revisão'));
  button(dialog,'Salvar indicação neste aparelho').onclick();
  assert.equal(accesses,0);
  assert.deepEqual(JSON.parse(storage.get('gpsGateDraft:v1:gps-073')),ref);
  assert.match(find(dialog,x=>x.textContent.includes('Nenhum dado foi enviado.')).textContent,/Nenhum dado foi enviado/);
  assert(publicReads>=3);
  // Rascunho já guardado: não repetir o convite no mesmo aparelho.
  flags.add('navigation-mode');context.empresasGPS.iniciarChegada(context.currentRoute);
  const tDraft=Date.now();context.empresasGPS.observarChegada(amostra(tDraft-9000,0,ref));
  context.empresasGPS.observarChegada(amostra(tDraft,0,ref));await new Promise(setImmediate);
  assert(!button(doc.getElementById('navigationHud'),'Confirmar portaria'));
  storage.delete('gpsGateDraft:v1:gps-073');
  // A alternativa "não" permite apontar outra posição sem promover a referência a portaria.
  flags.add('navigation-mode'); context.empresasGPS.iniciarChegada(context.currentRoute);
  const t2=Date.now(); context.empresasGPS.observarChegada(amostra(t2-9000,0,ref));
  context.empresasGPS.observarChegada(amostra(t2,0,ref));
  await new Promise(setImmediate);
  await button(doc.getElementById('navigationHud'),'Confirmar portaria').onclick();
  button(dialog,'Não, marcar a portaria no mapa').onclick();
  const alternativa=[ref[0]+.0001,ref[1]+.0001];
  fakeMap.click({latlng:{lat:alternativa[0],lng:alternativa[1]}});
  button(dialog,'Salvar indicação neste aparelho').onclick();
  assert.deepEqual(JSON.parse(storage.get('gpsGateDraft:v1:gps-073')),alternativa);
  assert.equal(accesses,0);
  storage.delete('gpsGateDraft:v1:gps-073');
  // Sem resposta atual do servidor, não presumir que a portaria ainda está pendente.
  publicOk=false; flags.add('navigation-mode'); context.empresasGPS.iniciarChegada(context.currentRoute);
  const t3=Date.now();context.empresasGPS.observarChegada(amostra(t3-9000,0,ref));
  context.empresasGPS.observarChegada(amostra(t3,0,ref));await new Promise(setImmediate);
  assert(!button(doc.getElementById('navigationHud'),'Confirmar portaria'));
  context.empresasGPS.encerrarChegada();
  // Outro usuário pode ter contribuído após o convite, antes de abrir o formulário.
  publicOk=true;context.empresasGPS.iniciarChegada(context.currentRoute);
  const t4=Date.now();context.empresasGPS.observarChegada(amostra(t4-9000,0,ref));
  context.empresasGPS.observarChegada(amostra(t4,0,ref));await new Promise(setImmediate);
  const convite=button(doc.getElementById('navigationHud'),'Confirmar portaria');assert(convite);
  publicRows=[{id:'empresa-gps-073',company_id:'gps-073',record_type:'truck_gate',verification_status:'verified',name:'Conab',city:'Rondonópolis',state_code:'MT',location:{latitude:alternativa[0],longitude:alternativa[1]}}];
  await convite.onclick();
  assert(flags.has('navigation-mode'),'Não encerrar navegação para formulário já desnecessário');
  assert(!button(doc.getElementById('navigationHud'),'Confirmar portaria'));
  assert(!button(dialog,'Sim, usar GPS da chegada'));
  context.encerrarViagem();
  await context.empresasGPS.abrir();
  const filtro=find(dialog,x=>x.tag==='input');filtro.value='Conab Rondonópolis';filtro.oninput();
  button(dialog,'Portaria verificada').onclick();
  button(dialog,'Usar portaria verificada').onclick();
  assert.deepEqual(preview.coordinates,alternativa);
  assert(!doc.getElementById('destinationInput').value.includes('entrada não confirmada'));
  flags.add('navigation-mode');context.currentRoute={geometry:{type:'LineString',coordinates:[[alternativa[1],alternativa[0]]]}};
  context.empresasGPS.iniciarChegada(context.currentRoute);
  const t5=Date.now();context.empresasGPS.observarChegada(amostra(t5-9000,0,alternativa));
  context.empresasGPS.observarChegada(amostra(t5,0,alternativa));await new Promise(setImmediate);
  assert(!button(doc.getElementById('navigationHud'),'Confirmar portaria'));
  assert.equal(accesses,0);


});
