const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const ufs = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const report = read('dados/revisao/importacao-nacional-2026-12-29.json');
const other = ['mg','mt','sp','pr','sul','ms'].flatMap(s=>read(`dados/postos-anp-${s}.json`));
const extra = read('dados/postos-anp-br-adicionais.json');
const withinBrazil = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && lat>=-34 && lat<=6 && lon>=-74 && lon<=-28;
test('ampliação de postos cobre todas as UFs sem repetir IDs e é carregada pelo mapa',()=>{
  assert.equal(extra.length,report.fuel.new);
  const all=[...other,...extra];
  assert.equal(new Set(all.map(x=>x.id)).size,all.length);
  assert.deepEqual([...new Set(all.map(x=>x.state_code))].sort(),ufs.sort());
  const code=fs.readFileSync(path.join(root,'fontes/js/postos.js'),'utf8');
  const start=code.indexOf('function enderecoPostoRodoviario(');
  const end=code.indexOf('/** postos — carregar postos anp.',start);
  const rodoviario=vm.runInNewContext(code.slice(start,end)+'\nenderecoPostoRodoviario;');
  for(const x of extra){
    assert.ok(x.id.startsWith(`anp-${x.state_code.toLowerCase()}-`));
    assert.equal(x.source,'ANP');
    assert.ok(x.name && x.city && x.source_url && x.truck_service_note);
    assert.ok(withinBrazil(x.location.latitude,x.location.longitude));
    assert.ok(rodoviario(x.address,x.city),x.id+' '+x.address);
    assert.ok(x.diesel.some(p=>/diesel/i.test(p)));
  }
  assert.ok(code.includes('./dados/postos-anp-br-adicionais.json'));
  assert.ok(fs.readFileSync(path.join(root,'service-worker.js'),'utf8').includes('./dados/postos-anp-br-adicionais.json'));
});
test('radares preservam IDs exclusivos, coordenadas e contagem da ampliação',()=>{
  const rows=read('dados/radares-prf.json');
  assert.ok(rows.length>=report.radar.previous+report.radar.new);
  assert.equal(new Set(rows.map(x=>`${x.uf}:${x.rodovia}:${x.codigo}`)).size,rows.length);
  assert.ok(rows.every(x=>withinBrazil(x.latitude,x.longitude)));
  assert.equal(read('dados/revisao/radares-prf-divergencias-2026-12-29.json').length,report.radar.review);
});
test('novos Free Flow de MG têm fonte oficial, vigência e tarifa não automatizada',()=>{
  const rows=read('dados/pedagios-antt.json').filter(x=>x.concessionaria==='ECOVIAS DAS GERAIS');
  assert.equal(rows.length,report.toll.new);
  for(const x of rows){
    assert.ok(withinBrazil(x.latitude,x.longitude));
    assert.equal(x.toll_mode,'free_flow');assert.equal(x.uf,'MG');
    assert.equal(x.tariff_effective_at,'2026-12-14');
    assert.ok(x.fonte_url.includes('gov.br/antt') && x.tariff_source_url.includes('anttlegis.antt.gov.br'));
    assert.equal(x.toll_price_by_axle,undefined);
    assert.equal(Object.keys(x.tariff_pending_by_axle).length,8);
  }
});
