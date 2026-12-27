const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('fontes/js/usuarios-e-cadastro.js','utf8');
const bundle=fs.readFileSync('js/modular/app-legado.js','utf8');
const normalizar=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
function setup(fetch, catalog=[{nome:'Nova Odessa',uf:'SP',busca:'nova odessa'},{nome:'Cuiabá',uf:'MT',busca:'cuiaba'}]){
 const fields=new Map();
 const document={getElementById(id){if(!fields.has(id))fields.set(id,{value:'',textContent:'',addEventListener(type,cb){this[type]=cb;}});return fields.get(id);}};
 const ctx=vm.createContext({document,URLSearchParams,AbortController,AbortSignal,fetch,console:{warn(){}},normalizarTextoDeBusca:normalizar,carregarCatalogoMunicipios:async()=>catalog,temAcessoAoPainelAdmin:()=>true});
 vm.runInContext(source,ctx);
 const el=id=>document.getElementById(id);
 return {ctx,el,set:ctx.definirCoordenadasCadastroAdmin,geo:ctx.preencherCidadeUfPorCoordenadas};
}
const response=address=>({ok:true,json:async()=>({address,features:[{properties:address}]})});
const sp={municipality:'Nova Odessa',state:'São Paulo',country_code:'br'};
test('mover ponto descarta cidade anterior e preenche par validado pelo catálogo',async()=>{
 const {set,geo,el}=setup(async()=>response(sp));
 set('road',-15,-56);el('adminCity').value='Cuiabá';el('adminState').value='MT';
 set('road',-22.78,-47.29);
 assert.equal(el('adminCity').value,'');assert.equal(el('adminState').value,'');
 assert.equal(await geo(-22.78,-47.29),true);
 assert.equal(el('adminCity').value,'Nova Odessa');assert.equal(el('adminState').value,'SP');
});
test('queda de provedor permite preencher manualmente e não reutiliza município anterior',async()=>{
 const {set,geo,el}=setup(async()=>{throw Error('offline')});
 set('fuel',-15,-56);el('adminFuelCity').value='Cuiabá';el('adminFuelState').value='MT';
 set('fuel',-22.78,-47.29);
 assert.equal(await geo(-22.78,-47.29,'fuel'),false);
 assert.equal(el('adminFuelCity').value,'');
});
test('sem catálogo IBGE não atribui município não validado',async()=>{
 let calls=0;const {set,geo,el}=setup(async()=>{calls++;return response(sp)},[]);
 set('road',-22.78,-47.29);
 assert.equal(await geo(-22.78,-47.29),false);assert.equal(calls,0);assert.equal(el('adminCity').value,'');
});
test('resposta atrasada não modifica coordenadas novas, nem consulta finalizada',async()=>{
 let resolve; const wait=new Promise(r=>resolve=r);
 const {set,geo,el}=setup(async()=>wait);
 set('road',-22.78,-47.29);const pending=geo(-22.78,-47.29);
 await Promise.resolve();await Promise.resolve();
 set('road',-15,-56);
 resolve(response(sp));
 assert.equal(await pending,null);assert.equal(el('adminCity').value,'');
});
test('correção manual concorrente fica intacta, sem misturar cidade e UF',async()=>{
 let resolve;const wait=new Promise(r=>resolve=r);
 const {set,geo,el}=setup(async()=>wait);
 set('end',-22.78,-47.29);const pending=geo(-22.78,-47.29,'end');
 await Promise.resolve();await Promise.resolve();
 el('adminEndCity').value='Município digitado';el('adminEndState').value='MT';
 resolve(response(sp));assert.equal(await pending,false);
 assert.equal(el('adminEndCity').value,'Município digitado');assert.equal(el('adminEndState').value,'MT');
});
test('campos digitados invalidam dados anteriores e consultam ao concluir',async()=>{
 const {set,el}=setup(async()=>response(sp));
 set('road',-15,-56);el('adminCity').value='Cuiabá';el('adminState').value='MT';
 el('adminLat').value='-22.78';el('adminLat').input();
 el('adminLng').value='-47.29';el('adminLng').input();
 assert.equal(el('adminCity').value,'');await el('adminLng').change();
 assert.equal(el('adminCity').value,'Nova Odessa');assert.equal(el('adminState').value,'SP');
});
test('separa localização inicial, final e posto; fonte incluída no bundle',async()=>{
 const {set,geo,el}=setup(async()=>response(sp));
 set('road',-15,-56);el('adminCity').value='Cuiabá';el('adminState').value='MT';
 set('end',-22.78,-47.29);await geo(-22.78,-47.29,'end');
 assert.equal(el('adminCity').value,'Cuiabá');assert.equal(el('adminEndCity').value,'Nova Odessa');
 for(const path of ['usuarios-e-cadastro','inicio-do-mapa','filtros-admin','cadastro-por-voz'])assert(bundle.includes(fs.readFileSync('fontes/js/'+path+'.js','utf8')));
});
