'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const files=["dados/bases-pmrv-mg-osm.json","dados/bases-pmrv-sp-atlas.json","dados/bases-pmrv-sp-osm.json","dados/bases-policiais-mg.json","dados/bases-policiais-mt.json","dados/bases-policiais-pr.json","dados/bases-policiais-sp.json","dados/bases-policiais-sul.json","dados/bases-policiais-br.json","dados/bases-policiais-br-lote2.json","dados/bases-policiais-br-lote3.json","dados/bases-pmrv-br-lote4.json","dados/bases-pmrv-br-lote5.json","dados/bases-pmrv-ce-osm.json","dados/bases-pmrv-es.json"];
const lote2='dados/bases-policiais-br-lote2.json';
const lote2Rows=JSON.parse(read(lote2));
const lote3='dados/bases-policiais-br-lote3.json';
const lote3Rows=JSON.parse(read(lote3));
const lote4='dados/bases-pmrv-br-lote4.json';
const lote4Rows=JSON.parse(read(lote4));
const lote5='dados/bases-pmrv-br-lote5.json';
const lote5Rows=JSON.parse(read(lote5));
const novas=files.filter(f=>f!==lote2&&f!==lote3&&/bases-policiais-br|bases-pmrv-ce|bases-pmrv-es/.test(f));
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
  assert.equal(new Set(todas.filter(r=>!lote3Rows.some(x=>x.id===r.id)&&!lote4Rows.some(x=>x.id===r.id)&&!lote5Rows.some(x=>x.id===r.id)).map(r=>r.state_code)).size,24);
});
test('loader aceita todas as UFs, não importa pendências, invalida coordenadas fora do Brasil',async()=>{
  const obj=uf=>({...novasRows[0],id:'test-'+uf,state_code:uf});
  const extra=[obj('AC'),obj('RR'),{...obj('ZZ')},{...obj('AL'),verification_status:'pending_review'},{...obj('AM'),location:{latitude:40,longitude:20}}];
  const context=ctx(async url=>({ok:true,json:async()=>url.endsWith('/bases-policiais-br.json')?[...novasRows,...extra]:[]}));
  const result=await context.carregarCatalogoBasesPoliciaisPublicas();
  assert.equal(result.length,26);
  assert.ok(result.some(r=>r.state_code==='AC'));
  assert.ok(!result.some(r=>['ZZ','AL','AM'].includes(r.state_code)));
});
test('falha parcial permite nova tentativa e preserva último lote válido',async()=>{
  let tentativas=0;const context=ctx(async url=>{
    if(url.endsWith('/bases-policiais-br.json')){tentativas++;if(tentativas===2)throw Error('offline');return{ok:true,json:async()=>[novasRows[0]]};}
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
  for(const file of [...novas,lote2,lote3,lote4,lote5]){assert.ok(bundle.includes('./'+file));assert.ok(sw.includes('./'+file));}
  assert.ok(!bundle.includes('bases-policiais-2026-12-27.json'));assert.ok(!sw.includes('bases-policiais-2026-12-27.json'));
  assert.ok(index.includes('app-legado.js?v=111')&&sw.includes('app-legado.js?v=111'));
  for(const p of JSON.parse(read('dados/revisao/bases-policiais-2026-12-27.json')).items){assert.equal(p.status,'pending_review');assert.equal(p.location,null);}
});

test('lote 2 tem 35 registros de 12 UFs novas com origem e qualidade explícitas',()=>{
  assert.equal(lote2Rows.length,35);
  assert.deepEqual([...new Set(lote2Rows.map(r=>r.state_code))].sort(),['AC','AL','AM','MA','PA','PI','RJ','RN','RO','RR','SE','TO']);
  assert.equal(lote2Rows.filter(r=>r.police_agency==='PRF'&&r.verification_status==='official').length,33);
  assert.equal(lote2Rows.filter(r=>r.police_agency==='PMRV'&&r.verification_status==='mapped').length,2);
  assert.equal(todas.length-lote3Rows.length-lote4Rows.length-lote5Rows.length,221);
  for(const r of lote2Rows){
    assert.equal(r.record_type,'police_base');
    assert.ok(r.city&&r.state_code&&r.name&&r.road_name);
    assert.ok(r.km===null||Number.isFinite(r.km)&&r.km>=0);
    assert.ok(r.location.latitude>=-34&&r.location.latitude<=6);
    assert.ok(r.location.longitude>=-74&&r.location.longitude<=-28);
    assert.equal(r.source_checked_at,'2026-12-27');
    assert.ok(r.source&&r.description);
    assert.equal(new URL(r.source_url).protocol,'https:');
    assert.equal(new URL(r.reference_url).protocol,'https:');
    assert.equal(todas.filter(x=>x.id===r.id).length,1);
    if(r.verification_status==='official'){
      assert.ok(['official_facility','unit_yard'].includes(r.coordinate_basis));
      const host=new URL(r.source_url).hostname;
      assert.ok(host==='gov.br'||host.endsWith('.gov.br'));
    }else{
      assert.equal(r.coordinate_basis,'secondary_map');
      assert.match(r.description,/não é coordenada oficial/);
    }
    if(r.coordinate_basis==='unit_yard')assert.match(r.description,/não do portão/);
  }
  const caico=lote2Rows.find(r=>r.name.includes('Caicó'));assert.equal(caico.city,'São Fernando');
  const aguaboa=lote2Rows.find(r=>r.state_code==='RR');assert.ok(aguaboa.location.latitude>0);
  assert.match(aguaboa.description,/pátio público aparece desativado/);
  const pendencias=JSON.parse(read('dados/revisao/bases-policiais-2026-12-27.json')).items;
  assert.equal(pendencias.length,44);
  for(const r of pendencias)assert.equal(r.location,null);
});
test('carregamento de todos os catálogos reais inclui lote 2 e não inclui fila documental',async()=>{
  const chamados=[];
  const context=ctx(async url=>{
    chamados.push(url);
    return {ok:true,json:async()=>JSON.parse(read(url.slice(2)))};
  });
  const rows=await context.carregarCatalogoBasesPoliciaisPublicas();
  assert.ok(chamados.includes('./'+lote2));
  assert.ok(!chamados.some(x=>x.includes('/revisao/')));
  const ids=new Set(rows.map(r=>r.id));
  for(const r of lote2Rows)assert.ok(ids.has(r.id),r.id);
  assert.equal(rows.filter(r=>lote2Rows.some(x=>x.id===r.id)).length,35);
});

test('lote 3 completa cobertura inicial nas 27 UFs e amplia PM Rodoviária',()=>{
  assert.equal(lote3Rows.length,20);
  assert.equal(todas.length-lote4Rows.length-lote5Rows.length,241);
  assert.equal(new Set(todas.map(r=>r.state_code)).size,27);
  const novosPorUF=Object.fromEntries(['AP','PB','PE','SC'].map(uf=>[uf,lote3Rows.filter(r=>r.state_code===uf).length]));
  assert.deepEqual(novosPorUF,{AP:1,PB:6,PE:7,SC:6});
  assert.equal(lote3Rows.filter(r=>r.police_agency==='PRF'&&r.verification_status==='official').length,14);
  assert.equal(lote3Rows.filter(r=>r.police_agency==='PMRV'&&r.verification_status==='mapped').length,6);
  for(const r of lote3Rows){
    assert.equal(r.record_type,'police_base');
    assert.equal(r.source_checked_at,'2026-12-27');
    assert.ok(r.city&&r.state_code&&r.road_name&&r.name&&r.source&&r.description);
    assert.ok(Number.isFinite(r.km)&&r.km>=0);
    assert.ok(r.location.latitude>=-34&&r.location.latitude<=6);
    assert.ok(r.location.longitude>=-74&&r.location.longitude<=-28);
    assert.equal(todas.filter(x=>x.id===r.id).length,1);
    assert.equal(new URL(r.source_url).protocol,'https:');
    assert.equal(new URL(r.reference_url).protocol,'https:');
    if(r.police_agency==='PRF'){
      assert.equal(r.coordinate_basis,'official_facility');
      assert.equal(r.coordinate_reference_year,2020);
      assert.match(r.description,/2020/);
      assert.match(r.description,/não indica presença de agentes/);
    }else{
      assert.equal(r.coordinate_basis,'secondary_map');
      assert.match(r.description,/não é coordenada oficial/);
      assert.match(r.attribution,/OpenStreetMap/);
    }
  }
  assert.ok(lote3Rows.find(r=>r.state_code==='AP').location.latitude>0);
  const q=JSON.parse(read('dados/revisao/bases-policiais-2026-12-27.json'));
  assert.equal(q.resolved_items.filter(p=>lote3Rows.some(r=>r.id===p.record_id)).length,4);
  for(const p of q.resolved_items){assert.equal(p.status,'resolved_documentally');assert.ok([...lote3Rows,...lote4Rows,...lote5Rows].some(r=>r.id===p.record_id));}
  assert.ok(!q.items.some(p=>q.resolved_items.some(x=>p.city===x.city&&p.state_code===x.state_code&&p.police_agency===x.police_agency&&p.road_name===x.road_name)));
});
test('lote 3 carregado e preservado na deduplicação, sem candidatos em revisão',async()=>{
  const chamados=[];
  const context=ctx(async url=>{chamados.push(url);return{ok:true,json:async()=>JSON.parse(read(url.slice(2)))}});
  const rows=await context.carregarCatalogoBasesPoliciaisPublicas();
  const merged=context.combinarBasesPoliciais([],rows);
  assert.ok(chamados.includes('./'+lote3));
  const ids=new Set(merged.map(r=>r.id));
  for(const r of lote3Rows)assert.ok(ids.has(r.id),r.id);
  assert.ok(!chamados.some(x=>x.includes('/revisao/')));
});

test('lote 4 expande PM Rodoviária em seis UFs, com qualidade da referência explícita',()=>{
  assert.equal(lote4Rows.length,7);
  assert.equal(todas.length-lote5Rows.length,248);
  assert.deepEqual([...new Set(lote4Rows.map(r=>r.state_code))].sort(),['AL','ES','GO','MT','PE','SC']);
  for(const r of lote4Rows){
    assert.equal(r.record_type,'police_base');
    assert.equal(r.police_agency,'PMRV');
    assert.equal(r.verification_status,'mapped');
    assert.equal(r.coordinate_basis,'secondary_map');
    assert.ok(r.city&&r.state_code&&r.road_name&&r.name&&r.source);
    assert.ok(r.km===null||Number.isFinite(r.km)&&r.km>=0);
    assert.ok(r.location.latitude>=-34&&r.location.latitude<=6);
    assert.ok(r.location.longitude>=-74&&r.location.longitude<=-28);
    assert.equal(r.source_checked_at,'2026-12-27');
    assert.equal(new URL(r.source_url).protocol,'https:');
    assert.equal(new URL(r.reference_url).protocol,'https:');
    assert.match(r.description,/não é coordenada oficial/);
    assert.equal(todas.filter(x=>x.id===r.id).length,1);
    if(r.reference_url.includes('mapcarta.com'))assert.match(r.attribution,/OpenStreetMap/);
  }
  const q=JSON.parse(read('dados/revisao/bases-policiais-2026-12-27.json'));
  assert.equal(q.resolved_items.filter(p=>lote4Rows.some(r=>r.id===p.record_id)).length,3);
  for(const city of ['Angélica','Paranaíba']){
    const p=q.items.find(x=>x.police_agency==='PMRV'&&x.state_code==='MS'&&x.city===city);
    assert.ok(p,city);assert.equal(p.location,null);
    assert.ok(!lote4Rows.some(r=>r.state_code==='MS'&&r.city===city));
  }
});
test('lote 4 disponível no carregador e preservado após deduplicação',async()=>{
  const chamados=[];
  const context=ctx(async url=>{chamados.push(url);return{ok:true,json:async()=>JSON.parse(read(url.slice(2)))}})
  const rows=await context.carregarCatalogoBasesPoliciaisPublicas();
  assert.ok(chamados.includes('./'+lote4));
  const ids=new Set(context.combinarBasesPoliciais([],rows).map(r=>r.id));
  for(const r of lote4Rows)assert.ok(ids.has(r.id),r.id);
  assert.ok(!chamados.some(x=>x.includes('/revisao/')));
});

test('lote 5 prioriza Mato Grosso do Sul e inicia referências estaduais em BA e TO',()=>{
  assert.equal(lote5Rows.length,6);
  assert.equal(todas.length,254);
  assert.deepEqual(Object.fromEntries(['MS','BA','TO','SC'].map(uf=>[uf,lote5Rows.filter(r=>r.state_code===uf).length])),{MS:3,BA:1,TO:1,SC:1});
  for(const r of lote5Rows){
    assert.equal(r.record_type,'police_base');
    assert.equal(r.police_agency,'PMRV');
    assert.equal(r.verification_status,'mapped');
    assert.equal(r.coordinate_basis,'secondary_map');
    assert.equal(r.source_checked_at,'2026-12-27');
    assert.ok(r.city&&r.state_code&&r.road_name&&r.name&&r.source);
    assert.ok(r.km===null||Number.isFinite(r.km)&&r.km>=0);
    assert.ok(r.location.latitude>=-34&&r.location.latitude<=6);
    assert.ok(r.location.longitude>=-74&&r.location.longitude<=-28);
    assert.equal(new URL(r.source_url).protocol,'https:');
    assert.equal(new URL(r.reference_url).protocol,'https:');
    assert.match(r.description,/não é coordenada oficial/);
    assert.match(r.description,/não indica presença de agentes/);
    assert.equal(todas.filter(x=>x.id===r.id).length,1);
    if(r.reference_url.includes('mapcarta.com'))assert.match(r.attribution,/OpenStreetMap/);
  }
  const q=JSON.parse(read('dados/revisao/bases-policiais-2026-12-27.json'));
  assert.equal(q.resolved_items.filter(p=>lote5Rows.some(r=>r.id===p.record_id)).length,4);
  for(const city of ['Angélica','Paranaíba','Amambai']){
    const p=q.items.find(x=>x.police_agency==='PMRV'&&x.state_code==='MS'&&x.city===city);
    assert.ok(p,city);assert.equal(p.location,null);
    assert.ok(!lote5Rows.some(r=>r.state_code==='MS'&&r.city===city));
  }
  assert.ok(q.items.some(p=>p.state_code==='MS'&&p.district==='Vista Alegre'&&p.road_name==='MS-164'&&p.location===null));
  assert.ok(lote5Rows.some(r=>r.city==='Maracaju'&&r.road_name==='MS-162'));
  assert.ok(!lote5Rows.some(r=>r.state_code==='MS'&&r.road_name==='MS-164'));
});
test('lote 5 carregado e preservado após deduplicação; BPRv é identificado como estadual',async()=>{
  const chamados=[];
  const context=ctx(async url=>{chamados.push(url);return{ok:true,json:async()=>JSON.parse(read(url.slice(2)))}})
  const rows=await context.carregarCatalogoBasesPoliciaisPublicas();
  assert.ok(chamados.includes('./'+lote5));
  const ids=new Set(context.combinarBasesPoliciais([],rows).map(r=>r.id));
  for(const r of lote5Rows)assert.ok(ids.has(r.id),r.id);
  assert.ok(!chamados.some(x=>x.includes('/revisao/')));
  assert.equal(context.orgaoBasePolicial({name:'BPRv – Arapoti'}),'PMRV');
  assert.equal(context.orgaoBasePolicial({name:'Polícia Rodoviária Militar'}),'PMRV');
  assert.equal(context.orgaoBasePolicial({name:'Polícia Rodoviária'}),null);
  assert.equal(context.orgaoBasePolicial({name:'PRF – Maracaju'}),'PRF');
});
