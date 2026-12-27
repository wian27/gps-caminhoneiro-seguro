'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chavePraca,indexar,aplicar,hojeBrasil,preservarMetadados}=require('../js/tarifas-pedagios.js');
const manifesto=require('../dados/tarifas-pedagios-br.json');
const federais=require('../dados/pedagios-antt.json');
const estaduais=require('../dados/pedagios-sp.json');
const todos=[...federais,...estaduais];
const indice=indexar(manifesto), data='2026-12-27';
const encontrar=(fn)=>{const r=manifesto.registros.find(fn);assert.ok(r,'registro de teste ausente');return todos.find(p=>chavePraca(p)===chavePraca(r.praca));};
test('identidade exata e cobertura inicial, mantendo posição de todos os pontos',()=>{
  assert.equal(manifesto.registros.length,97); assert.equal(indice.size,97);
  for(const r of manifesto.registros){
    const iguais=todos.filter(p=>chavePraca(p)===chavePraca(r.praca));
    assert.equal(iguais.length,1,r.praca.nome);
    const p=iguais[0], a=aplicar(p,indice,data);
    assert.notEqual(a,p); assert.equal(a.latitude,p.latitude); assert.equal(a.longitude,p.longitude);
    assert.equal(a.municipio,p.municipio); assert.equal(a.km,p.km);
    assert.equal(a.tariff_source_url,manifesto.fontes[r.fonte].url);
    assert.equal(a.tariff_effective_from,manifesto.fontes[r.fonte].vigente_desde);
  }
  assert.equal(todos.filter(p=>aplicar(p,indice,data)!==p).length,97);
  assert.equal(manifesto.registros.filter(r=>Object.hasOwn(r.tarifas_centavos,'9')).length,82);
});
test('tarifas integrais por eixo: Nova Odessa, Trairão e categorias não confirmadas',()=>{
  const sp=encontrar(r=>r.praca.municipio==='Nova Odessa'&&r.praca.rodovia==='SP-330');
  const a=aplicar(sp,indice,data);
  assert.equal(a.toll_price_by_axle[9],115.2);
  assert.equal(a.tariff_source_name,'ARTESP');
  const tr=encontrar(r=>r.praca.nome.includes('Trairão'));
  const b=aplicar(tr,indice,data);
  assert.equal(b.toll_price_by_axle[9],705.6);
  assert.equal(b.toll_price_by_axle[2],undefined);
  assert.equal(b.toll_price_by_axle[3],undefined);
  const nova=encontrar(r=>r.fonte==='antt-915-2026'&&r.identificacao_fonte.startsWith('P1'));
  const n=aplicar(nova,indice,data);
  assert.equal(n.toll_price_by_axle[9],undefined);
});
test('não associa por proximidade, município semelhante ou km divergente; ignora validadores',()=>{
  const p=encontrar(()=>true);
  for(const alteracao of [{nome:p.nome+' teste'},{km:p.km+.01},{municipio:p.municipio+' teste'},{uf:'BA'},{sentido:'outro'},{toll_mode:'validator'}]){
    const q={...p,...alteracao};assert.equal(aplicar(q,indice,data),q);
  }
});
test('vigência escolhe a revisão mais recente, sem preencher categorias antigas',()=>{
  const man=structuredClone(manifesto);
  const r=structuredClone(man.registros[0]);
  const p=encontrar(()=>true);
  man.fontes.futuro={...man.fontes[r.fonte],vigente_desde:'2027-01-01'};
  r.fonte='futuro';r.tarifas_centavos={'2':100};man.registros.push(r);
  const idx=indexar(man);
  assert.equal(aplicar(p,idx,'2026-01-01'),p);
  assert.equal(aplicar(p,idx,data).toll_price_by_axle[9],97.2);
  assert.deepEqual(aplicar(p,idx,'2027-01-01').toll_price_by_axle,{'2':1});
  assert.equal(hojeBrasil(new Date('2026-12-28T01:00:00Z')),'2026-12-27');
});
test('rejeita registros duplicados, preços inválidos e fontes não oficiais',()=>{
  const m=structuredClone(manifesto);m.registros.push(m.registros[0]);assert.throws(()=>indexar(m),/duplicada/);
  const n=structuredClone(manifesto);n.registros[0].tarifas_centavos[2]=-1;assert.throws(()=>indexar(n),/inválido/);
  const o=structuredClone(manifesto);o.fontes[o.registros[0].fonte].url='https://invalid.example/';assert.throws(()=>indexar(o),/inválido/);
});
test('sincronização não perde tarifas nem validadores já cadastrados',()=>{
  const anteriores=[{...federais[0],toll_price_by_axle:{2:10},toll_mode:'free_flow'}];
  const novas=[{...federais[0],latitude:-21.5}];
  assert.equal(preservarMetadados(anteriores,novas)[0].toll_price_by_axle[2],10);
  assert.equal(preservarMetadados(anteriores,novas)[0].latitude,-21.5);
  assert.throws(()=>preservarMetadados(anteriores,[]),/Revisão manual/);
  assert.throws(()=>preservarMetadados(anteriores,[novas[0],novas[0]]),/Revisão manual/);
  assert.equal(preservarMetadados(federais,federais,manifesto).length,federais.length);
});
test('integração web e arquivos offline incluem manifesto e módulo',()=>{
  const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
  const bundle=read('js/modular/app-legado.js');
  for(const file of ['fontes/js/detalhes-e-pedagios.js','fontes/js/edicao-e-marcadores.js'])assert.ok(bundle.includes(read(file).trim()));
  for(const name of ['js/tarifas-pedagios.js','dados/tarifas-pedagios-br.json'])assert.ok(read('service-worker.js').includes(name));
  assert.ok(read('index.html').indexOf('js/tarifas-pedagios.js')<read('index.html').indexOf('js/modular/app-legado.js'));
});
