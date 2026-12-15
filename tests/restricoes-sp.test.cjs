const test = require('node:test');
const assert = require('node:assert/strict');
const data = require('../dados/restricoes-caminhoes-sp.json');
require('../restricoes-sp.js');
const sp = globalThis.RestricoesCaminhoesSP;
const date = s => Date.parse(s);
test('horários e limites em São Paulo', () => {
  for (const [s,expected] of [
    ['2026-12-15T04:59:00-03:00',false],['2026-12-15T05:00:00-03:00',true],
    ['2026-12-15T20:59:00-03:00',true],['2026-12-15T21:00:00-03:00',false],
    ['2026-12-19T09:59:00-03:00',false],['2026-12-19T10:00:00-03:00',true],
    ['2026-12-19T14:00:00-03:00',false],['2026-12-20T10:00:00-03:00',false],
    ['2026-12-25T10:00:00-03:00',false],['2026-04-03T10:00:00-03:00',false],
    ['2026-06-04T10:00:00-03:00',false]
  ]) assert.equal(sp.horarioAtivo(date(s)),expected,s);
});
test('geometria oficial da zona', () => {
  assert.equal(sp.dentroZona([-46.6333,-23.5505],data.zone),true);
  assert.equal(sp.dentroZona([-46.7,-23.7],data.zone),false);
  assert.equal(sp.dentroZona(data.zone.coordinates[0][0],data.zone),false);
});
test('alertas de via dentro e fora da zona e no horário estimado', () => {
  const road=data.roads.find(r=>r.name==='Av. Rubem Berta');
  const line=road.lines.find(l=>l.length>=2 && Math.hypot((l.at(-1)[0]-l[0][0])*102100,(l.at(-1)[1]-l[0][1])*111320)>80);
  assert.ok(line);
  const route={geometry:{coordinates:line},duration:60};
  assert.ok(sp.avaliarRota(route,data,date('2026-12-15T10:00:00-03:00')).some(x=>x.includes(road.name)));
  assert.deepEqual(sp.avaliarRota(route,data,date('2026-12-15T22:00:00-03:00')),[]);
});
test('não atribui restrição a uma rota distante', () => {
  assert.deepEqual(sp.avaliarRota({geometry:{coordinates:[[-43,-22],[-43.1,-22.1]]},duration:600},data,date('2026-12-15T10:00:00-03:00')),[]);
});
test('via fora do perímetro da zona continua sendo avaliada', () => {
  const d={zone:{type:'Polygon',coordinates:[[[-46.64,-23.55],[-46.63,-23.55],[-46.63,-23.54],[-46.64,-23.54],[-46.64,-23.55]]]},
    roads:[{name:'Via de teste',lines:[[[-46.7,-23.7],[-46.695,-23.7]]]}]};
  const route={geometry:{coordinates:d.roads[0].lines[0]},duration:60};
  assert.ok(sp.avaliarRota(route,d,date('2026-12-15T10:00:00-03:00')).some(x=>x.includes('Via de teste')));
  const crossing={geometry:{coordinates:[[-46.6975,-23.701],[-46.6975,-23.699]]},duration:60};
  assert.deepEqual(sp.avaliarRota(crossing,d,date('2026-12-15T10:00:00-03:00')),[]);
});
test('trechos limitados de Paulista e Rebouças estão cadastrados', () => {
  for (const name of ['Av. Paulista, entre Rua da Consolação e Praça Oswaldo Cruz',
    'Av. Rebouças, entre Av. Paulista e Av. Brigadeiro Faria Lima']) {
    const road=data.roads.find(r=>r.name===name);
    assert.ok(road && road.lines.length>0);
    const line=road.lines.find(l=>Math.hypot((l[1][0]-l[0][0])*102100,(l[1][1]-l[0][1])*111320)>40);
    assert.ok(line);
    const result=sp.avaliarRota({geometry:{coordinates:line},duration:0},data,date('2026-12-15T10:00:00-03:00'));
    assert.ok(result.some(x=>x.includes(name)));
  }
});
