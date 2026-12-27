'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const files=["dados/bases-pmrv-mg-osm.json","dados/bases-pmrv-sp-atlas.json","dados/bases-pmrv-sp-osm.json","dados/bases-policiais-mg.json","dados/bases-policiais-mt.json","dados/bases-policiais-pr.json","dados/bases-policiais-sp.json","dados/bases-policiais-sul.json","dados/bases-policiais-br.json","dados/bases-pmrv-ce-osm.json","dados/bases-pmrv-es.json"];
const novas=files.filter(f=>/bases-policiais-br|bases-pmrv-ce|bases-pmrv-es/.test(f));
const novasRows=novas.flatMap(f=>JSON.parse(read(f)));
const todas=files.flatMap(f=>JSON.parse(read(f)));
const catalogos=read('fontes/js/catalogos.js');
const inicio=catalogos.indexOf('  let catalogoBasesPoliciaisPublicas;');
const fim=catalogos.indexOf('  let locaisDescansoSp',inicio);
const ctx=(fetch)=>{const context={fetch,AbortSignal,console:{warn(){}},restrictionCoordinates:r=>r.location?[r.location.latitude,r.location.longitude]:null,distanciaBasesPoliciaisMetros:(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))*111000};vm.createContext(context);vm.runInContext(catalogos.slice(inicio,fim),context);return context;};
test('novas bases têm fonte, revisão, coordenadas válidas e identidade sem duplicações',()=>{
  assert.equal(novasRows.length,24);
  const ids=new Set();
  for(const r of novasRows){
    assert.equal(r.record_type,'police_base');
    assert.ok(r.city&&r.state_code&&r.name&&r.road_name);
    assert.ok(Number.isFinite(r.km));
    assert.ok(r.location.latitude>=-34&&r.location.latitude<=6);
    assert.ok(r.location.longitude>=-74&&r.location.longitude<=-28);
    assert.equal(r.source_checked_at,'2026-12-27');
    assert.equal(new URL(r.source_url).protocol,'https:');
    assert.equal(new URL(r.reference_url).protocol,'https:');
    assert.equal(todas.filter(x=>x.id===r.id).length,1);
    assert.ok(!ids.has(r.id));ids.add(r.id);
  }
  assert.equal(novasRows.filter(r=>r.police_agency==='PRF'&&r.verification_status==='official').length,22);
  assert.equal(novasRows.filter(r=>r.police_agency==='PMRV'&&r.verification_status==='mapped').length,2);
  assert.equal(new Set(novasRows.map(r=>r.state_code)).size,6);
  assert.equal(new Set(todas.map(r=>r.state_code)).size,12);
});
test('loader aceita todas as UFs, não importa pendências, invalida coordenadas fora do Brasil',async()=>{
  const obj=uf=>({...novasRows[0],id:'test-'+uf,state_code:uf});
  const extra=[obj('AC'),obj('RR'),{...obj('ZZ')},{...obj('AL'),verification_status:'pending_review'},{...obj('AM'),location:{latitude:40,longitude:20}}];
  const context=ctx(async url=>({ok:true,json:async()=>url.includes('bases-policiais-br')?[...novasRows,...extra]:[]}));
  const result=await context.carregarCatalogoBasesPoliciaisPublicas();
  assert.equal(result.length,26);
  assert.ok(result.some(r=>r.state_code==='AC'));
  assert.ok(!result.some(r=>['ZZ','AL','AM'].includes(r.state_code)));
});
test('falha parcial permite nova tentativa e preserva último lote válido',async()=>{
  let tentativas=0;const context=ctx(async url=>{
    if(url.includes('bases-policiais-br')){tentativas++;if(tentativas===2)throw Error('offline');return{ok:true,json:async()=>[novasRows[0]]};}
    if(url.includes('bases-pmrv-es'))throw Error('offline');
    return{ok:true,json:async()=>[]};
  });
  assert.equal((await context.carregarCatalogoBasesPoliciaisPublicas()).length,1);
  assert.equal((await context.carregarCatalogoBasesPoliciaisPublicas()).length,1);
  assert.equal((await context.carregarCatalogoBasesPoliciaisPublicas()).length,1);
  assert.equal(tentativas,3);
});
test('reconcilia duplicatas, mas não mistura órgãos distintos em mesma posição',()=>{
  const context=ctx(async()=>({ok:true,json:async()=>[]}));
  const p=novasRows[0], q={...p,id:'duplicada'}, m={...p,id:'pm-proxima',police_agency:'PMRV'};
  assert.equal(context.combinarBasesPoliciais([p],[q,m]).length,2);
});
test('bundle, arquivos offline, e bloqueio da fila de revisão',()=>{
  const bundle=read('js/modular/app-legado.js'), sw=read('service-worker.js'), index=read('index.html');
  assert.ok(bundle.includes(catalogos.trim()));
  for(const file of novas){assert.ok(bundle.includes('./'+file));assert.ok(sw.includes('./'+file));}
  assert.ok(!bundle.includes('bases-policiais-2026-12-27.json'));assert.ok(!sw.includes('bases-policiais-2026-12-27.json'));
  assert.ok(index.includes('app-legado.js?v=107')&&sw.includes('app-legado.js?v=107'));
  for(const p of JSON.parse(read('dados/revisao/bases-policiais-2026-12-27.json')).items){assert.equal(p.status,'pending_review');assert.equal(p.location,null);}
});
