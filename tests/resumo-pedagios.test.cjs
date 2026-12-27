const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('fontes/js/detalhes-e-pedagios.js','utf8');
const bundle=fs.readFileSync('js/modular/app-legado.js','utf8');
const ctx=vm.createContext({});
vm.runInContext(source.slice(source.indexOf('  /** Valor cadastrado'),source.indexOf('  let officialRoadRows')),ctx);
const {tarifaPedagioPorEixo:tarifa,descreverPedagioNaRota:descrever,resumirTarifasPedagios:resumo}=ctx;
test('exibe município, UF, rodovia, km, modalidade, distância e tarifa',()=>{
 const texto=descrever({name:'Praça teste',city:'Cidade teste',state_code:'SP',road_name:'SP-000',km:0,toll_mode:'free_flow',progresso_rota_m:12300,toll_price_by_axle:{9:81}},9);
 for(const item of ['Cidade teste – SP','SP-000','km 0','Free Flow','12,3 km','81,00'])assert(texto.includes(item),texto);
});
test('não inventa localização, modalidade ou tarifa ausente',()=>{
 let texto=descrever({state_code:'MT',toll_price_by_axle:{9:''}},9);
 assert(texto.includes('Município não informado – MT'));
 assert(texto.includes('Tarifa não cadastrada'));
 assert(!texto.includes('Free Flow'));
 assert(!texto.includes('0,00'));
});
test('tarifa zero válida; inválidos e perfil inexistente retornam nulo',()=>{
 assert.equal(tarifa({toll_price_by_axle:{9:0}},9),0);
 for(const valor of [null,'',false,-1,NaN,Infinity])assert.equal(tarifa({toll_price_by_axle:{9:valor}},9),null);
 assert.equal(tarifa({toll_price_by_axle:{9:80}},0),null);
});
test('total parcial e ausência total de tarifas são explícitos',()=>{
 assert.match(resumo([{toll_price_by_axle:{9:81}},{name:'Sem preço'}],9).texto,/Total parcial.*81,00/);
 assert.match(resumo([{name:'Sem preço'}],9).texto,/Nenhuma tarifa/);
 assert.match(resumo([{toll_price_by_axle:{9:0}}],9).texto,/Estimativa.*0,00/);
});
test('ordem da rota e lista de todos os pedágios no bundle sincronizado',()=>{
 assert(bundle.includes(source));
 assert(source.includes('.sort((a,b) => a.progresso - b.progresso)'));
 assert(source.includes('for (const praca of pedagiosNaRota)'));
 assert(source.includes('item.textContent = descreverPedagioNaRota'));
});
